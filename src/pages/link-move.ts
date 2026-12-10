import { FRAME_MESSAGE, FRAME_MOVE_BASE_PATH, FRAME_MOVE_PATH } from './html-frame.ts'

// 決まり「リンクで移る」: HTML が別のファイルへ移ろうとした時に、どのタブに替えるか（替えない時は、出す文）を決める。
// 枠から届く知らせは、2つの形がある。
//   - リンクを押した時・フォームの送るボタン・window.open: { move: 行き先（解決した URL）, raw: 書いてあった行き先 }。枠の中で止めてある
//   - スクリプトが行き先を変えた時: 枠はこのサイトへ移り、移った先（/api/frame-move/ の下の小さなページか、index.html）が
//     { moved: 移った先の URL } を知らせる。別のサイトへ移った時は知らせが来ないので、URL が空の知らせにする（VersionHtml.tsx）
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
 * スクリプトが、同じ画面の中へ移った時（`location.href = '#x'` や `'?x'`）の、`#` から後ろ（無い時は ''）。ほかの時は null。
 * 足した <base> のせいで、枠は移ってしまうので、読み直して、そこまで飛ぶ
 */
export function samePageHash(report: MoveReport, origin: string): string | null {
  if (report.raw !== null) return null
  const url = parse(report.url)
  return url && url.origin === origin && url.pathname === FRAME_MOVE_BASE_PATH ? url.hash : null
}

function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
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
  // `?x` だけ・空のリンクは、同じ画面
  if (report.raw !== null && /^\s*([?#]|$)/.test(report.raw)) return { do: 'stay' }
  const url = parse(report.url)
  // 解決した先が、足した <base> の下なら、相対の行き先（HTML が a.href を読んで、書き直した時も）
  const underBase = url !== null && url.origin === origin && url.pathname.startsWith(FRAME_MOVE_PATH)
  let path: string
  if (report.raw !== null && !underBase) {
    // リンクなどに書いてあった行き先。相対の物だけが、つながった場の画面へ移れる
    if (isAbsolute(report.raw)) return { do: 'show', message: messages.outside }
    path = report.raw.trim()
  } else {
    // スクリプトで移った時。このサイトでない時は、別のサイト
    if (!url || url.origin !== origin) return { do: 'show', message: messages.outside }
    // このサイトの「/」は、index.html（/index.html へ移ると、置き場所が「/」に直すため）
    path = underBase ? url.pathname.slice(FRAME_MOVE_PATH.length).replace(/^(_\/)+/, '') : url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  }
  const name = lastName(path).normalize('NFC')
  const tab = tabs.find((one) => one.fileName.normalize('NFC') === name)
  if (!tab) return { do: 'show', message: messages.missing(name || path) }
  if (tab.placeId === currentPlaceId) return { do: 'stay' }
  return { do: 'switch', placeId: tab.placeId }
}
