// 決まり「取り組む」: 読んだ気づきに、この画面で付けた・外した札を重ねる計算。
// 札は付いたり外れたりするので、多い方を取る事はできない。この画面で変えた札は、次に場を読み直すまでだけ重ねる。

export const workMessages = {
  // 仕様書に文が無いので、仮の文
  failed: '「取り組む」の札を変えられませんでした',
}

/**
 * この画面で変えた札。source は、変えた時に読んであった、その気づき（読み直すと別の物になる。置いたばかりで、まだ読んでいない時は undefined）。
 * 一覧ではなく気づき1つを目印にするので、新しい版を並べる・並べないで一覧が作り直されても、札は残る
 */
export type WorkChange = { source: unknown; workingBy: string | null }

export function withWorking<T extends { number: number; workingBy?: string | null }>(
  notices: T[],
  changes: ReadonlyMap<number, WorkChange>,
  read: readonly { number: number }[],
): T[] {
  if (changes.size === 0) return notices
  return notices.map((notice) => {
    const change = changes.get(notice.number)
    return change && change.source === read.find((one) => one.number === notice.number) ? { ...notice, workingBy: change.workingBy } : notice
  })
}
