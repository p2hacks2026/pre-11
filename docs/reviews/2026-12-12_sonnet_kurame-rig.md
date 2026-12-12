# 点検: 動く立ち絵（決まり「案内役」）

- 点検した側: 別の Agent（sonnet。背景は渡さず、差分だけ）
- 対象: 動く立ち絵の部品（`src/KurameRig.tsx`、`src/kurame-rig/`）と、`kurame.js` に足したオプション
- 致命: なし

## 要修正（4件。すべて直した）
1. 動く立ち絵が出ると、止まった絵（`<img>`）が `visibility: hidden` で、読み上げの木から消える → `opacity: 0` にして、alt を残した
2. 描けた後に WebGL の絵が失われると、止まった絵が隠れたまま、何も描かれない → `webglcontextlost` で止まった絵に戻し、戻ったら次のフレームで動く立ち絵に戻す（`start-rig.ts`。試験あり）
3. `mount` の最初の描画で例外が出ると、listener と Observer が残る → `kurame.js` の `resize()` を try で囲み、後始末してから投げ直す
4. 古い Safari には `MediaQueryList.addEventListener` が無く、effect が落ちうる → 有無を見て、無ければ聞かない

## 提案
- 直した: `touch-action: pan-y pinch-zoom`、canvas の意味の無い `touch-action` を削除、片づけで `cursor` を戻す、`kurame.d.ts` の `input` を `HTMLElement` に、AGENTS.md の書き方を実態に合わせた、常に通っていた試験（`destroyed === 1 || 0`）を直した、canvas を付けた事の確かめを足した
- 直さない: `overflow-x: clip` の古い Safari の扱い（`.sky` の横の余白で足りる。実際に横スクロールが出ない事は手元で確かめた）／mount を idle まで遅らせる（先に止まった絵が出ていて、体感は変わらない。重さが問題になったら）／2D の描画に落ちた端末で止まった絵にする（`handle.mode` を見る案。今は動かす）／jsdom の描画試験（新しい道具を足さない決まり）／WebGL の `loseContext` を destroy で呼ぶ（Chrome の 16 個の上限は、画面を何度も往復した時だけ。必要になったら）
