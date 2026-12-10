// 気づきの詳細で、「!」を足す時の判断（決まり「「!」を足す」）。
// 判断は、画面の部品（DetailPage.tsx）の外に置く。計算だけなので、テストで確かめられる。
// 同じ名前の人が足せるのは1つ。2回目かどうかは、置き場所（D1）が名前で見分けるので、画面では比べない。
// 気づきを置いた人も足せるので、置いた人とも比べない。

export const bangMessages = {
  failed: '「!」を足せませんでした',
}

/** 「!」を足すボタンを押した時に、次にする事 */
export type BangStep =
  /** 何もしない（気づきが無い時、送っている途中の時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 足して送る */
  | { do: 'send'; name: string }

/** 押した時。name は端末が覚えている名前、hasNotice は気づきを読めたか、sending は送っている途中か */
export function beforeBang(input: { name: string; hasNotice: boolean; sending: boolean }): BangStep {
  const { name, hasNotice, sending } = input
  if (!hasNotice || sending) return { do: 'none' }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', name: name.trim() }
}
