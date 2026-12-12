// 画面（src/）と Worker（worker/）の両方で使う、気づきの決まり（決まり「気づきの置き方」「一言」）。

/** 点。版の画面の左上からの、幅と高さの割合（%）。どの端末でも、画面の中身の同じ所に重なる */
export type Point = [x: number, y: number]

/** 線1本。色と太さは、描いた時の物を持つ（後から色や太さを変えても、前の線は変わらない） */
export type Line = {
  /** ミニメモの挿入画像。points は左上と右下 */
  image?: string
  color: string
  /** 太さ（画面の上での px） */
  width: number
  points: Point[]
}

/** 一言は、100文字まで。無くてもよい */
export const WORD_MAX_LENGTH = 100

/** 気づき1つを置く時に送る物の大きさの上限（線の点が、とても多い時に断るため） */
export const MAX_NOTICE_BYTES = 1_000_000

/** 線の太さの上限（ペンの太さより、十分に大きい値） */
const MAX_LINE_WIDTH = 50

/** 置く気づき。置く前の線の全部と、一言と、ミニスペースの絵（決まり「ミニスペース」。点は、ミニスペースの左上からの割合。無い時は []） */
export type NoticeInput = { lines: Line[]; word: string; sketch: Line[] }

/** ミニメモの線の数の上限（決まり「ミニメモ」）。1つのミニメモに、200本まで */
export const MEMO_MAX_LINES = 200

/** ミニメモに描き足せる、気づき1行の大きさの上限（線・一言・絵の合計。線の点が、とても多い時に、表の1行に入りきらなくならないように） */
export const MEMO_MAX_BYTES = 1_500_000

/**
 * ミニメモに足す線を確かめる（決まり「ミニメモ」）。本文は { lines }。点は、ミニメモの左上からの、幅と高さの割合（%）。
 * 消しゴムも、紙の色の太い線として、同じ形で送る。断る時の語: bad_memo（形が違う）、no_lines（線が1本も無い）
 */
export function checkMemo(value: unknown): { ok: true; lines: Line[] } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null) return { ok: false, error: 'bad_memo' }
  const checked = checkLines((value as { lines?: unknown }).lines, true)
  if (!checked) return { ok: false, error: 'bad_memo' }
  if (checked.length === 0) return { ok: false, error: 'no_lines' }
  return { ok: true, lines: checked }
}

/** 置く返信（決まり「返信」）。一言だけ（絵は付けられない） */
export type AnswerInput = { word: string }

/**
 * 置く気づきを確かめる。通る時は、余分な物を除いた形を返す。
 * 断る時の語: bad_notice（形が違う）、no_lines（線が1本も無い）、word_too_long（一言が長すぎる）
 */
export function checkNotice(value: unknown): { ok: true; notice: NoticeInput } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null) return { ok: false, error: 'bad_notice' }
  const { lines, word = '', sketch = [] } = value as { lines?: unknown; word?: unknown; sketch?: unknown }
  const checked = checkLines(lines)
  // ミニスペースの絵は、無くてもよい。ある時は、線と同じ形
  const sketchChecked = checkLines(sketch)
  if (!checked || !sketchChecked || typeof word !== 'string') return { ok: false, error: 'bad_notice' }
  if (checked.length === 0) return { ok: false, error: 'no_lines' }
  const trimmed = word.trim()
  if (!wordFits(trimmed)) return { ok: false, error: 'word_too_long' }
  return { ok: true, notice: { lines: checked, word: trimmed, sketch: sketchChecked } }
}

/**
 * 置く返信を確かめる（決まり「返信」）。通る時は、余分な物を除いた形を返す。
 * 断る時の語: bad_answer（形が違う。線を付けた物も）、empty_answer（一言が空）、word_too_long（一言が長すぎる）
 */
export function checkAnswer(value: unknown): { ok: true; answer: AnswerInput } | { ok: false; error: string } {
  if (typeof value !== 'object' || value === null) return { ok: false, error: 'bad_answer' }
  const { lines = [], word = '' } = value as { lines?: unknown; word?: unknown }
  if (!Array.isArray(lines) || lines.length > 0 || typeof word !== 'string') return { ok: false, error: 'bad_answer' }
  const trimmed = word.trim()
  if (trimmed === '') return { ok: false, error: 'empty_answer' }
  if (!wordFits(trimmed)) return { ok: false, error: 'word_too_long' }
  return { ok: true, answer: { word: trimmed } }
}

/** 一言が、長さの上限に収まるか。文字の数は、見た目の1文字に近い数え方（絵文字を2と数えない）。一言の欄で入れられる一言は、必ず通る */
const wordFits = (word: string) => [...word].length <= WORD_MAX_LENGTH

/** 線の全部を確かめる。形が違う線が1本でもあれば null */
function checkLines(value: unknown, memo = false): Line[] | null {
  if (!Array.isArray(value)) return null
  const checked: Line[] = []
  for (const line of value) {
    const one = checkLine(line)
    if (!one) return null
    if (line.image !== undefined) {
      const src = line.image
      if (!memo || typeof src !== 'string' || src.length > 450000 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(src)) return null
      const [a, b] = one.points
      if (one.points.length !== 2 || a[0] >= b[0] || a[1] >= b[1]) return null
      one.image = src
    }
    checked.push(one)
  }
  return checked
}

const isPercent = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100

function checkLine(value: unknown): Line | null {
  if (typeof value !== 'object' || value === null) return null
  const { color, width, points } = value as { color?: unknown; width?: unknown; points?: unknown }
  if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) return null
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0 || width > MAX_LINE_WIDTH) return null
  // なぞらずに、押しただけの物（点が1つ）は、線にしない（決まり「線の描き方」と同じ）
  if (!Array.isArray(points) || points.length < 2) return null
  const checked: Point[] = []
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 2 || !isPercent(point[0]) || !isPercent(point[1])) return null
    checked.push([point[0], point[1]])
  }
  return { color, width, points: checked }
}

/** 電球を出す所。線の全部を囲む四角の真ん中。線が無い時は、左上 */
export function bulbPoint(lines: Line[]): Point {
  const points = lines.flatMap((line) => line.points)
  if (points.length === 0) return [0, 0]
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** 割合を、画面の中（0〜100）に収める（動かした先が、画面の外に出た時も、電球は画面の端に出す） */
export const clampPoint = ([x, y]: Point): Point => [Math.min(100, Math.max(0, x)), Math.min(100, Math.max(0, y))]
