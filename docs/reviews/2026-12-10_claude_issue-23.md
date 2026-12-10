<!-- claude review（sonnet、背景なしの第三者）2026-12-10。Codex が使用量の上限で使えなかったため -->
# Claude Review

Target: branch diff against origin/main（Issue #23 決まり「答え」）

全体のまとめ: 答えを置く受け口（検証、番号の付け方、404 の扱い）は丁寧に作られていて、致命（P1）・要修正（P2）の指摘はありません。軽い点だけです。コマンドは動かさず、差分とコードを読んで確認しました。

- [P3] 答えの数に上限が無い — `worker/notices.ts` の placeAnswer、`migrations/0005-answers.sql`
  名前を付けて、1 回あたり MAX_NOTICE_BYTES までの答えを繰り返し POST すると、答えがいくらでも増えます（認証が無い作りです）。readNotice と listNotices は答えを全部読んで返すので、場を読む GET のたびに全部が返り、場の読み込みが重くなります。気づき 1 つあたりの上限があると安心です。仕様で認めているなら、そのままでも構いません。

- [P3] 名前が無い端末で「答えとして置く」を押すと、描いた線が消える — `src/pages/DetailPage.tsx` の putAnswer（step.do === 'go' の分岐）
  名前を入れていない端末で線を描いて押すと /name へ移ります。戻った時には、useRef と useState にしか無かった線と一言が消えています。気づきの置き方で同じ作りなら、そろえた動きかもしれません。

- [P3] 描いている途中で「答えを描く」を切ると、線の途中の状態が残る可能性 — `src/pages/DetailPage.tsx` の drawHandlers と setDrawingAnswer
  なぞっている間にボタンを押して drawingAnswer を false にすると、ハンドラが外れて up や cancel が届きません。drawing.current.stroke が残り、次に描く時に混ざる可能性があります。review-lines.ts の draw の実装は読んでいないので、確かではありません。

- [P3] テストが見ていない所 — `src/pages/detail-answer.test.tsx`
  見ていない動き:
  - 描く → 置く → afterPlaced で線が除かれる、という流れ
  - placing の ref による二重押しの防止
  - 失敗した時にメッセージが出て、線と一言が残ること
  - changed の優先。current = changed の分岐は、同じ気づきの changed が残る間、場を読み直しても changed を使い続けます。そのため、他の人が後から置いた答えが画面に出ません（明かりや「!」の後も同じ）。

  見ているのは beforeAnswer などの純粋な判断だけで、renderToString のテストでは画面の動きは確かめられません。
