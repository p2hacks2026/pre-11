// 気づきの詳細で、「直す!」を付ける・外す時の判断（決まり「「直す!」」）。
// 判断は、画面の部品（DetailPage.tsx）の外に置く。計算だけなので、テストで確かめられる。
// 道具は、解決したかどうかを確かめない（答えが無くても、確かめの問いを出さずに付ける）。明かりは変わらない。

export const fixMessages = {
  failed: '「直す!」を変えられませんでした',
}

/** 「直す!」か「「直す!」を外す」を押した時に、次にする事 */
export type FixStep =
  /** 何もしない（気づきが無い時、変えている途中の時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 「直す!」を変えて送る。fixed は、変えた後 */
  | { do: 'send'; fixed: boolean; name: string }

/**
 * 押した時。fixed は今「直す!」が付いているか、name は端末が覚えている名前、hasNotice は気づきを読めたか、sending は変えている途中か。
 * 誰でも付けられる・外せる（気づきを置いた人でなくてよい）ので、名前と、置いた人は比べない
 */
export function beforeFix(input: { fixed: boolean; name: string; hasNotice: boolean; sending: boolean }): FixStep {
  const { fixed, name, hasNotice, sending } = input
  if (!hasNotice || sending) return { do: 'none' }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', fixed: !fixed, name: name.trim() }
}
