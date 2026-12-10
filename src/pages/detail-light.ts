// 気づきの詳細で、明かりを点ける・消す時の判断（決まり「明かり」）。
// 判断は、画面の部品（DetailPage.tsx）の外に置く。計算だけなので、テストで確かめられる。
// 道具は、解決したかどうかを確かめない（答えが無くても、確かめの問いを出さずに点ける）。

export const lightMessages = {
  failed: '明かりを変えられませんでした',
}

/** 「明かりを点ける」か「明かりを消す」を押した時に、次にする事 */
export type LightStep =
  /** 何もしない（気づきが無い時、変えている途中の時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 明かりを変えて送る。lit は、変えた後の明かり */
  | { do: 'send'; lit: boolean; name: string }

/**
 * 押した時。lit は今の明かり、name は端末が覚えている名前、hasNotice は気づきを読めたか、sending は変えている途中か。
 * 誰でも点けられる・消せる（気づきを置いた人でなくてよい）ので、名前と、置いた人は比べない
 */
export function beforeLight(input: { lit: boolean; name: string; hasNotice: boolean; sending: boolean }): LightStep {
  const { lit, name, hasNotice, sending } = input
  if (!hasNotice || sending) return { do: 'none' }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', lit: !lit, name: name.trim() }
}
