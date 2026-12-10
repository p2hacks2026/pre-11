// 決まり「取り組む」: 読んだ気づきに、この画面で付けた・外した札を重ねる計算。
// 札は付いたり外れたりするので、多い方を取る事はできない。この画面で変えた札は、次に場を読み直すまでだけ重ねる。

export const workMessages = {
  // 仕様書に文が無いので、仮の文
  failed: '「取り組む」の札を変えられませんでした',
}

/** この画面で変えた札。source は、変えた時に読んであった気づきの一覧（読み直すと別の物になる） */
export type WorkChange = { source: unknown; workingBy: string | null }

export function withWorking<T extends { number: number; workingBy?: string | null }>(
  notices: T[],
  changes: ReadonlyMap<number, WorkChange>,
  source: unknown,
): T[] {
  if (changes.size === 0) return notices
  return notices.map((notice) => {
    const change = changes.get(notice.number)
    return change && change.source === source ? { ...notice, workingBy: change.workingBy } : notice
  })
}
