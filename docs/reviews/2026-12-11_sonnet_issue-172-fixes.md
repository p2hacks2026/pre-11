<!-- sonnet review（Codex が利用の上限の間の代わり） 対象: fbc545c..50b5a7d（点検の後に直した分） -->
# 点検結果（fbc545c..50b5a7d、docs/reviews 除く）

致命: 0 / 要修正: 0 / 提案: 3

読んだ範囲: 差分と、周りの `src/api/github.ts`・`github-public.ts`、`src/pages/github-places.ts`、`src/kotlin/from-github.ts`、`shared/github-tree.ts`、`worker/github-files.ts`・`github-public.ts`・`places.ts`・`requests.ts`。テストと型は動かしていない（読むだけ）。

## 確かめて、問題が無かった所

- 「最新を取り込む」の順番の入れ替え（`worker/places.ts` の `checkLatestSource`）: 場の出どころと違う物は、GitHub へ取りに行く前に 400 `bad_source` で断る。順番は正しい。`namedSource` は元の `checkSource` の頭と同じ読み方（`readHeader` は不正な符号化でも例外を出さず空文字を返す）。ヘッダーが全部無い時は `null` で端末のファイルの道のまま。ログインして取り込む・Kotlin・「最新を取り込む」の今ある道は壊れていない。外へ届く先も GitHub（`github.com`・`raw.githubusercontent.com`）のままで変わらない。
- 1回の取り込みの中のキャッシュ（`src/api/github.ts` の `once`・`GithubReads`）: `reads` は `readGithubScreens` が1回ごとに作るので、次に押した時は読み直す。「最新を取り込む」（`SolveFlow.tsx`）は `reads` を渡さないので影響なし。取り込み中の失敗（rate_limited など）は、取り込み全体が止まる道（1つでも失敗したら場を1つも作らない）なので、失敗した Promise が覚えられていても、後の画面が余計に失敗する事は無い。signal は全部同じ物。
- `publicTree` の引数変更: 呼び出し元は `github.ts` の2か所だけで、どちらも直してある。型 `TreeEntry` を共有に寄せた点も、`treeEntries` は元の整形と同じ。
- `orPublic` の `not_found` かつ `rate_limited` → `github_busy`: Worker は、ログインしていない時は `not_logged_in`（401）を返し、`not_found` を返すのはログインしている時だけなので、判定は正しい。

## 指摘

### 1. 提案: トークンが使えなくなった人（GitHub が 401）への語が、端末の側と食い違う
`worker/github-files.ts` 250行目付近（`checkSource` の catch）。
`GithubNotFound` と `GithubUnauthorized` の両方に `github_busy` を渡している。`GithubUnauthorized` は、トークンが取り消された・期限切れの人で、端末の側（`orPublic`）では、同じ状態の Worker の返事 `not_logged_in` は「ログインしていない人」として `rate_limited`（「ログインすると読めます」）になる。Worker の側だけ `github_busy`（「混んでいます」）になるので、この状態の人には、再ログインで直る事が伝わらない。起きる条件は、トークンが取り消されている人が公開のリポジトリを取り込み、かつ GitHub がその時に Worker の読み取りを断る時で、まれ。
直し方の案: `GithubUnauthorized` の時は `'rate_limited'`、`GithubNotFound` の時だけ `'github_busy'` を渡す。仕様書・AGENTS.md の「ログインしていて、トークンで読めずに回った時は github_busy」は、`GithubNotFound` の時だけを指す、と読める。確信は中ぐらい（意図して同じにした可能性がある）。

### 2. 提案: 複数選択の取り込みで、`github_busy` がファイルごとの失敗の文になる
`src/pages/github-places.ts` 60行目付近（`readGithubScreens`）と 95行目付近（`createGithubPlaces`）。
`not_logged_in` と `rate_limited` は「ファイルのせいではない」ので、そのまま投げているが、`github_busy`（GitHub が読ませない）は同じ性質なのに、複数選択の時は「◯◯: GitHub が混んでいます」の `ImportError` になる。この変更で、ログインしている人が、この道具を入れていない公開のリポジトリをいくつも選ぶ時にも `github_busy` が起きる（`orPublic` の新しい読み替え）ようになり、前より出やすい。動作は壊れない（場は1つも作られず、文が出る）。ただし、どのファイルが悪いかのように見える。
直し方の案: 2か所の除外の並びに `github_busy` を足す。

### 3. 提案: テストが確かめていない動き
- `worker/github-files.test.ts`: 新しい `github_busy`（トークンあり・GitHub が 404 を返す・公開の確かめが 429）を確かめるテストが無い。足したテストは、`rate_limited`（トークン無し）の既存の物と、401 の成功・断りだけ。`checkAsPublic` の新しい引数 `busy` の `'github_busy'` 側は、どのテストも通らない。
- `src/api/github.test.tsx`: `orPublic` の読み替えは `fetchGithubBranches` だけで確かめている。`fetchGithubFile`・`fetchGithubFolder`（キャッシュを通る道）で、同じ読み替えが働く事は確かめていない。
- キャッシュが、同じブランチを、別のリポジトリ・別のブランチと混ぜない事（キーが `repo`+`branch`、一覧は `repo`+`tree`）を確かめるテストが無い。別ブランチで一覧の印（tree）が同じ時、先に読んだ側のコミットを使う作りだが、中身は同じなので、実害は無い（確かめるなら、ブランチ2つで `commits` の回数が2になる事）。
