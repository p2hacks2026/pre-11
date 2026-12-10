<!-- claude review（sonnet、背景なしの第三者）2026-12-10。Codex の点検と並べて動かした（Codex の結果は 2026-12-10_codex_issue-35.md） -->

# 点検の結果（Issue #35 決まり「残る」）

対象: `git diff origin/main...HEAD`（`src/pages/remain.test.tsx`、`worker/remain.test.ts`）

## 点検の答え

P1・P2 の指摘は無い。P3 が 3 件。`npx vitest run src/pages/remain.test.tsx worker/remain.test.ts` は 19 件とも通った。

- [P3] `worker/remain.test.ts`「書き換えるのは lit だけ」の確かめが甘い。正規表現 `/UPDATE\s+(\w+)\s+SET\s+(\w+)/` は SET の最初の列しか拾わない。`UPDATE notices SET lit = ?, word = ?` と書かれても `notices.lit` と読んで通るので、気づきの一言を書き換える変更を見逃しうる。SET から WHERE の手前までの列を全部比べる形が良い
- [P3] `worker/remain.test.ts`「D1 の表に消える期限が無い」は CREATE TABLE だけを見ていて、`ALTER TABLE ... ADD COLUMN expires_at` で後から足した期限の列に気づけない（DELETE と TRIGGER は SQL 全体を見ているので、穴は期限の列だけ）。Worker の SQL の検査も `worker/` の直下だけで、下のフォルダは見ていない
- [P3] `worker/remain.test.ts`「日が変わっても残る」は、置き場所の D1 や R2 の期限切れは確かめていない。偽物の D1・R2 は時計を見ないので、確かめられるのは「Worker に時刻で消す処理が無い事」だけ。試験の名前の「1年後にも」は少し言い過ぎ

何も見ずに通る形にはなっていない。画面の試験は押せる物の数が 0 より大きい事を確かめていて、Worker の試験は 404 と `not_found` の中身、前後の場・履歴・ファイルの一致まで見ている。AGENTS.md との食い違いは無い。

## 対応

| 指摘 | 対応 |
|---|---|
| UPDATE の列を最初の1つしか見ない | 直した。SET から WHERE の手前までの列を全部拾って比べる（その後、Codex の指摘で、置いた物の表だけを見る形にした） |
| ALTER TABLE で足した期限の列と、`worker/` の下のフォルダを見ない | 直した。マイグレーションを文ごとに分けて、期限の語がある文の表（CREATE TABLE・ALTER TABLE・INDEX の ON）を比べる。Worker は下のフォルダまで読む（試験と `testing/` は除く） |
| 時計を進める試験の範囲と名前 | 名前を直し、確かめるのは「Worker に時刻で消す・隠す処理が無い事」だと、注で書いた。置き場所の R2 の決まり（ライフサイクルのルール）は見ていない事を、PR に書いた |
