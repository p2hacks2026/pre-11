// 決まり「案内役」。「明かりを点ける」を押して、明かりが点いた時に、案内役のキャラクターが画面に出る。
// 仕様書の「まだ決めていないこと」の仮の答え: 画面の端に出て、3秒で消える。
// 明かりを消した時は、出さない（設計の担当が決めた。12/8）。

/** 案内役が出ている時間（ミリ秒） */
export const guideShowMs = 3000

/** 明かりを変えた後に、案内役を出すか。消えていた明かりが、点いた時だけ出す */
export function showsGuide(before: boolean, after: boolean): boolean {
  return !before && after
}
