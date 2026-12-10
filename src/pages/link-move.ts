import { FRAME_MESSAGE, FRAME_MOVE_PATH } from './html-frame.ts'

// 決まり「リンクで移る」: HTML が別のファイルへ移ろうとした時に、どのタブに替えるか（替えない時は、出す文）を決める。
// 枠の中のスクリプト（html-frame.ts）から届く知らせは、2つの形がある。
//   - リンクを押した時・フォームを送った時・window.open: { move: 行き先（解決した URL）, raw: 書いてあった行き先 }。枠の中で止めてある
//   - スクリプトが行き先を変えた時: 枠は /api/frame-move/ の下へ移り、そこの小さなページが { moved: 移った先の URL } を知らせる
// 枠の中は、ほかの人が作った HTML なので、届いた値は、形を確かめてから使う。

export const messages = {
  missing: (name: string) => `この画面は、まだ取り込まれていません（${name}）`,
  outside: '外のサイトへは、移りません',
}

/** 枠から届いた、移ろうとした知らせ。raw は、リンクなどに書いてあった行き先（スクリプトで移った時は null） */
export type MoveReport = { url: string; raw: string | null }

/** 移ろうとした時に、すること */
export type MoveTarget =
  /** そのタブ（場）に替える */
  | { do: 'switch'; placeId: string }
  /** 替えずに、文を出す */
  | { do: 'show'; message: string }
  /** 何もしない（今のタブと同じ名前の時） */
  | { do: 'stay' }

/** 長すぎる行き先は、読まない（枠の中から、とても長い文字を送られても、重くならないように） */
const MAX_URL_LENGTH = 4096

/** 枠から届いた知らせを、移ろうとした知らせとして読む。そうでない物は null */
export function readMoveReport(data: unknown): MoveReport | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, move, raw, moved } = data as { kind?: unknown; move?: unknown; raw?: unknown; moved?: unknown }
  if (kind !== FRAME_MESSAGE) return null
  if (typeof move === 'string' && typeof raw === 'string' && move.length <= MAX_URL_LENGTH && raw.length <= MAX_URL_LENGTH) return { url: move, raw }
  if (typeof moved === 'string' && moved.length <= MAX_URL_LENGTH) return { url: moved, raw: null }
  return null
}

/** 書いてあった行き先が、別のサイト（http: などの頭が付いた物と、// で始まる物）か */
function isAbsolute(raw: string): boolean {
  return /^\s*([a-z][a-z0-9+.-]*:|\/\/|\\\\)/i.test(raw)
}

/**
 * 行き先の、最後の名前（決まり「リンクで移る」: フォルダと、`?` と `#` から後ろを除く。`pages/cart.html?id=1` は `cart.html`）。
 * 名前の中の %20 などは、元の文字に戻す
 */
export function lastName(path: string): string {
  const name = path.split(/[?#]/)[0].split(/[/\\]/).pop() ?? ''
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

/**
 * 移ろうとした時に、すること。tabs は、つながった場のタブ（作った順）。currentPlaceId は、今見ている場。origin は、このサイトの場所。
 * 同じ名前のタブが2つある時は、作った順で、先の方（仕様書「まだ決めていないこと」の仮の答え）
 */
export function moveTarget(
  report: MoveReport,
  tabs: readonly { placeId: string; fileName: string }[],
  currentPlaceId: string,
  origin: string,
): MoveTarget {
  let name: string
  if (report.raw !== null) {
    // リンクなどに書いてあった行き先。相対の物だけが、つながった場の画面へ移れる
    if (isAbsolute(report.raw)) return { do: 'show', message: messages.outside }
    name = lastName(report.raw.trim())
  } else {
    // スクリプトで移った時。このサイトの /api/frame-move/ の下でない時は、別のサイト
    let url: URL
    try {
      url = new URL(report.url)
    } catch {
      return { do: 'show', message: messages.outside }
    }
    if (url.origin !== origin || !url.pathname.startsWith(FRAME_MOVE_PATH)) return { do: 'show', message: messages.outside }
    name = lastName(url.pathname)
  }
  const tab = tabs.find((one) => one.fileName === name)
  if (!tab) return { do: 'show', message: messages.missing(name || report.raw || '') }
  if (tab.placeId === currentPlaceId) return { do: 'stay' }
  return { do: 'switch', placeId: tab.placeId }
}
