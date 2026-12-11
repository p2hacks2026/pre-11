import { type Layout, MAX_PART_TEXT, type Part } from './layout.ts'

// 気づきに結び付いた部品を、画面（src/）へ返す形（決まり「AI に渡す」）。

/** 部品1つ。位置と大きさは、画面の中身の全体の左上からの、幅と高さの割合（%）。気づきの位置と同じ数え方 */
export type PartRatio = { tag: string; text: string; x: number; y: number; width: number; height: number }

/**
 * GET /api/places/:placeId/parts の返事。versionNumber は、いちばん新しい版。parts は、解決していない気づきごと（番号の順）。
 * enclosingPart は、結び付いた部品を囲む、押せる部品（ある時だけ付く）
 */
export type PartsData = { versionNumber: number; parts: { number: number; part: PartRatio | null; enclosingPart?: PartRatio }[] }

/** 押せる部品の種類（ボタン・リンク・入力の欄など） */
const PRESSABLE = new Set(['a', 'button', 'input', 'select', 'textarea', 'summary'])

/** 四角が収まっているかを見る時の、はみ出しを許す幅（px。測った値の丸めと、1px 以下のはみ出しのため） */
const SLACK = 1

const same = (a: Part, b: Part) => a.tag === b.tag && a.text === b.text && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

const contains = (outer: Part, inner: Part) =>
  outer.x <= inner.x + SLACK && outer.y <= inner.y + SLACK && outer.x + outer.w >= inner.x + inner.w - SLACK && outer.y + outer.h >= inner.y + inner.h - SLACK

/** 中の文字が、要素の中身の文字でない種類（画像は代わりの文、入力の欄は入れた値か下書きの文を測る） */
const OWN_WORDS = new Set(['img', 'input', 'select', 'textarea'])

/**
 * outer の中の文字が、inner の中の文字を順に含むか（親の中身の文字は、子の文字を順に含む）。上に重なっただけの、別の物を除くため。
 * どちらかの文字が中身の文字でない時と、outer の文字が上限で切れている時は、確かめられないので true
 */
function holdsText(outer: Part, inner: Part): boolean {
  if (OWN_WORDS.has(outer.tag) || OWN_WORDS.has(inner.tag) || outer.text.length >= MAX_PART_TEXT) return true
  const wanted = [...inner.text.replaceAll(' ', '')]
  let found = 0
  for (const letter of outer.text) if (letter === wanted[found]) found += 1
  return found === wanted.length
}

/**
 * 部品 part（絵や文字）を囲む、押せる部品のうち、いちばん小さい物（決まり「AI に渡す」。ボタンの中の絵だけでは、どのボタンか伝わらないため）。
 * 地図に親子の印は無いので、「地図で先に出ていて（文書の順では、親が子より先）、四角が part を含み、中の文字も含む」物を、囲む物とする。
 * 画像などを包むふつうのリンク（四角が1行の高さしか無い物）は、四角が含まないので、囲む物にならない
 * part そのものが押せる部品の時と、囲む物が無い時は null。気づきの結び付け（follow.ts の anchorPart）は変えない
 */
export function enclosingPart(layout: Layout, part: Part): Part | null {
  if (PRESSABLE.has(part.tag)) return null
  const at = layout.parts.findIndex((one) => same(one, part))
  let best: Part | null = null
  for (const one of layout.parts.slice(0, Math.max(at, 0))) {
    // 同じ大きさの時は、後の物（内側）
    if (PRESSABLE.has(one.tag) && contains(one, part) && holdsText(one, part) && (!best || one.w * one.h <= best.w * best.h)) best = one
  }
  return best
}

/** 割合（%）を、小数第2位までにする */
export const roundRatio = (value: number) => Math.round(value * 100) / 100

/** 部品の地図の px の部品を、割合にする */
export function partRatio({ tag, text, x, y, w, h }: Part, { width, height }: Layout): PartRatio {
  const across = (value: number) => roundRatio((value / width) * 100)
  const down = (value: number) => roundRatio((value / height) * 100)
  return { tag, text, x: across(x), y: down(y), width: across(w), height: down(h) }
}
