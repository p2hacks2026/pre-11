// 決まり「数」。レビューの場に、その場の全部の版を合わせた、気づきの数と、明かりが点いた数を出す。
// 気づきを置いた時、明かりを点けた時、消した時に、その場で数が変わる（数は、今の気づきから、毎回数え直す）。
// 版ごとの数は決まり「直した画面」、いくつもの版に付いてきた気づきを1つと数えるのは決まり「気づきが付いてくる」でやる。

/** 数えるのに要る所だけ（番号と明かり） */
type Countable = { number: number; lit: boolean }

export type Counts = {
  /** 気づきの数 */
  notices: number
  /** そのうち、明かりが点いた数 */
  lit: number
}

/** その場の全部の気づきを数える。同じ番号の気づきは、1つと数える */
export function countNotices(notices: readonly Countable[]): Counts {
  const byNumber = new Map<number, boolean>()
  for (const notice of notices) byNumber.set(notice.number, notice.lit)
  let lit = 0
  for (const isLit of byNumber.values()) if (isLit) lit += 1
  return { notices: byNumber.size, lit }
}
