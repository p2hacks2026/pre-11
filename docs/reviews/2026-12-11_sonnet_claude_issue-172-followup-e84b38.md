<!-- sonnet review（high。Codex は、利用者の指示で動かしていない） 対象: git diff origin/main...a7a03ab を取り込んだ後（docs/reviews を除く）。背景は渡していない -->
# 点検結果

致命 0、要修正 0、提案 2

差分が入れた不具合や、今ある動きを壊す所は見つかりませんでした。

## 提案1（差分の前からある挙動で、同じ直しの漏れ） `src/api/github.ts` の `fetchGithubBlob`
- 起きる事: ログインしている人が、道具を入れていない公開リポジトリの Kotlin フォルダを選んだ場合。一覧は端末から直に読めて、その後の `raw` の中身読みが 429 になると、理由が `rate_limited` のまま出る。ログイン済みなのに「ログインすると読めます」と表示され、解決の画面ではログインのボタンも出る。一覧と1ファイルの読みは `orPublic` で `github_busy` に直るが、ここだけ通らない。
- 直し方の案: 直に読んだ一覧の `at` に「Worker は not_found だった（ログイン済み）」の印を持たせ、`rate_limited` を `github_busy` に直す。

## 提案2（コメントだけ） `src/pages/github-places.ts` の `createGithubPlaces`
- 起きる事: 条件に `github_busy` を足したが、コメントは「ログインと知らせ先は」のまま。動きへの影響は無い。
- 直し方の案: 「ログイン、GitHub の混雑、知らせ先は」にする。

## 問題が無いと判断した所
- `worker/github-files.ts` の `checkSource`: トークンが 401 なら `rate_limited`、404 なら `github_busy` で、端末側の `orPublic` の分け方と画面の文がそろう。
- `src/pages/github-places.ts`: `github_busy` はファイル名を付けずに投げ直され、「しばらくしてから」の文が出る。2つ目以降の作成で失敗した時の `PartialError` は変わらない。
- 追加テストは、確かめたい分岐を通っている。
- `AGENTS.md` の1行は実装と合っている。
