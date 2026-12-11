<!-- sonnet review（Codex が利用の上限の間の代わり） 対象: origin/main...claude/issue-172-e84b38（fbc545c。画面と受け口につないだ後） -->

# 点検結果: 決まり「URL で開く」（Issue 172）

点検した範囲: `shared/github-url.ts`、`shared/github-tree.ts`、`worker/github-public.ts`、`worker/github-files.ts`（`checkSource` まわり）、`src/api/github.ts`、`src/api/github-public.ts`、`src/pages/GithubPage.tsx`、`GithubUrlForm.tsx`、各 `*-failed` の文と、テスト、`scripts/github-import-check*.mjs`。コードは動かしていない（読むだけ）。

## 要約

| 重さ | 数 |
|---|---|
| 致命 | 0 |
| 要修正 | 0 |
| 提案 | 8 |

壊したと言える所は見つからなかった。ログインして取り込む道・いくつも選ぶ道・Kotlin・「最新を取り込む」は、ログイン側で成功する限り前と同じ動き（`orPublic` は `not_logged_in` と `not_found` の時だけ公開の道に回り、`closed` の時は元の理由に戻す）。

確かめて、問題なしと判断した所:

- **SSRF**: Worker が取りに行く先は `https://github.com/…`（`info/refs`）と `https://raw.githubusercontent.com/…` だけ。`owner`/`name` は `isRepoName`（文字が限られ、`.`・`..` を拒む）を通した後に `encodeURIComponent`、場所は `isPlainPath`（`.`・`..`・空の部分を拒む）の後に `encodePath`（`%` は `%25` になるので、符号化した `..` では別の場所に届かない）。ブランチ名は URL に入れず、一覧の中の名前と比べるだけ。コミットは `COMMIT` の正規表現（40 か 64 桁の 16 進）を通った物だけを URL に入れる。リダイレクトも GitHub の持ち物の中。
- **トークンの漏れ**: Worker の公開の道（`read`）は User-Agent だけを送り、トークンは付けない。端末の道は `credentials: 'omit'`、`referrerPolicy: 'no-referrer'`、足した頭は無し（CORS の確かめ要求が起きない）。
- **sandbox・CSP・スクリプト埋め込み**: 弱めた所は無い（`readRaw` 側の `rawResponse` は変えていない）。
- **ブランチ名に `/`**: 端末は `commits?sha=` の `?` の後ろに符号化して入れ、Worker は `refs/heads/<名前>` の完全一致。`splitBranch` は頭から合う最長の名前。
- **読む量の上限**: 一覧 4MB、ファイルは `size`（`MAX_FILE_BYTES` 以下に確かめた後）、端末の `publicRaw` は流しながら数える。

## 指摘

### 1. 【提案】ログインしていなくても読める回数は少なく、1ファイルごとに API を 1 回使う（回数の上限に当たりやすい）

- 場所: `src/api/github.ts` の `fetchGithubFile` の公開の道（`publicHead` を毎回呼ぶ）、`fetchGithubFiles`・`fetchGithubBranches`（ブランチを替えるたびに `publicHead` と `git/trees` で 2 回）。
- 何が起きるか: 未ログインの `api.github.com` は IP ごとに 1 時間 60 回。会場や学校の Wi-Fi（NAT）では、利用者全員で分け合う。公開のリポジトリでファイルを 10 個選ぶと、一覧の読み込み（約 4 回）に加えて、`readGithubScreens` が 1 ファイルごとに `publicHead` を 1 回呼ぶので、1 人で十数回使う。ブランチを替えるたびにも 2 回。回数を超えると `rate_limited` になり、文は出るが、ハッカソンのように人が集まる場では起きやすい。
- 直し方の案: 同じ画面の間は、`(repo, branch)` ごとの `publicHead` の結果（コミットと木）を端末の中で覚えておく（数分）。`fetchGithubFile` は、一覧を読んだ時のコミットを使う。コミットが分かっていれば `raw.githubusercontent.com`（API の回数を使わない）だけで済む。

### 2. 【提案】回数を超えた時の文が、ログイン済みの人には当てはまらない

- 場所: `src/pages/new-place.ts` の `githubRateLimited`（「ログインすると読めます」）、`review-latest.ts` の `rate_limited`（`login: true`）。
- 何が起きるか: すでにログインしている人でも、この道具を入れていない公開のリポジトリは（トークンでは 404 になるので）公開の道に回る。そこで上限に当たると「ログインすると読めます」と出るが、ログインしても読めるようにはならない。`login: true` の時は、ログインボタンまで出る。仕様書の文の通りではあるが、ログイン済みの人には道が無い。
- 直し方の案: ログイン済みの時は、「GitHub が混んでいます。しばらくしてから、もう一度押してください」（`githubBusy`）にする。文は仕様書の決まりなので、変える時は仕様書に書く。確信は中くらい。

### 3. 【提案】Worker の公開の確かめが、「最新を取り込む」で、DB の確かめより先に外へ出る

- 場所: `worker/places.ts` の `checkLatestSource`（`checkSource` を呼んだ後に、前の版との出どころ一致を調べる）、`worker/github-files.ts` の `checkAsPublic`。
- 何が起きるか: ログインしていない人でも、どの場の `POST /api/places/:placeId/versions` にも、`X-Github-*` を付けて送れる（`X-Solve` の形さえ合えばよい）。その場の出どころと違う repo でも、Worker が先に `info/refs`（最大 4MB）と `raw`（最大 `size`）を GitHub へ取りに行き、その後で `bad_source` を返す。受け口をだれでも叩けるので、Workers の IP が共有する GitHub の回数（コメントにある理由）を、無関係な場から減らせる。場を作る受け口（`createPlace`）にも同じ形で当てはまるが、こちらは元から作れる受け口。
- 直し方の案: `checkLatestSource` は、先に DB の最新の出どころを読み、ヘッダーの repo・branch・path と合わない時は、外へ出ずに `bad_source` を返す。その後で `checkSource`。

### 4. 【提案】Kotlin（`bundled`）の出どころは、公開の道では中身を何も確かめない

- 場所: `worker/github-public.ts` の `checkPublicSource`（`kotlin-file` と `folder` は存在だけ。`sha: ''`）。
- 何が起きるか: ログインしていない人が、他人の公開リポジトリの URL を出どころとして名乗り、端末でまとめた任意の HTML を版にできる。場には「GitHub から取り込んだ」の出どころ（リポジトリへのリンク）が付く。ログインした道でも Kotlin は中身を確かめられない点は同じだが、あちらは「見られる人」に限られていた。HTML は sandbox の中でしか動かないので、害は出どころの偽りに限られる。
- 直し方の案: 受け入れるなら、仕様書の「作らないもの」か、決まり「URL で開く」に「Kotlin の出どころは、中身との一致を確かめない」と書く。確かめたいなら、Worker で `.kt` を読んでまとめ直すしかなく、重いので、書いて受け入れるのを推奨する。

### 5. 【提案】SHA-256 のリポジトリで、公開の道とログインの道の印の桁が違う

- 場所: `worker/github-public.ts` の `blobSha`（SHA-1 固定）と、`worker/github-files.ts` の `readInfo`（GitHub が返す `sha`）・`checkLatestSource` の `last.github_sha === source.sha`。
- 何が起きるか: SHA-256 のリポジトリ（まれ）で、前の版をログインの道（64 桁）で取り込み、次を公開の道（40 桁）で取り込むと、中身が同じでも `unchanged`（409）にならず版が増える（端末の `sameBytes` が先に止める道はある）。逆も同じ。`matchSource` は `source.sha.length` で桁を決めるので、取り込み自体は壊れない。確信は低い（SHA-256 の GitHub リポジトリは、今ほぼ無い）。
- 直し方の案: 何もしなくてよいと考える。直すなら、版の印の比べ方を、中身の SHA-1 に一本化する。

### 6. 【提案】ブランチが 500 を超えるリポジトリで、URL のブランチが静かに既定のブランチになる

- 場所: `src/api/github-public.ts` の `publicBranches`（`MAX_PAGES = 5`）と、`src/pages/GithubPage.tsx` の `splitBranch(opened.rest, [...names, defaultBranch])`。
- 何が起きるか: 501 本目以降のブランチ（例: `feature/x`）の URL を貼ると、`splitBranch` が合う物を見つけられず `null` になり、`branch` は既定のブランチ（`?? defaultBranch`）になる。ブランチの一覧に出ない物は、「ブランチだけが選ばれた状態」にもならず、利用者には気づく手がかりが無い。仕様書は「URL の中のブランチが無い時はリポジトリだけ」なので仕様の範囲だが、実際は在るブランチが「無い」扱いになる。
- 直し方の案: `splitBranch` に合う物が無い時に、`rest` の頭の 1 〜 数個の部分をブランチ名として `publicHead`（`commits?sha=`）で確かめる。または、一覧が上限で切れた時は、その旨を文で出す。

### 7. 【提案】git の入口の一覧の読み方が、一覧の並びと 4MB の上限に頼っている

- 場所: `worker/github-public.ts` の `findRef`。
- 何が起きるか: (a) `refs/heads/` より後ろの名前が出たら止めるので、一覧が名前の順でない時は、在るブランチを取りこぼして `not_found` になる（git の `upload-pack` は名前の順なので、普通は問題ない。GitHub の実際の出し方は確かめていない。確信は低い）。(b) 一覧が 4MB を超えるまでにブランチが見つからないと `null`（`not_found`）にする。ブランチ数万本のリポジトリで、名前が後ろの方のブランチが、在るのに「無い」と断られる。
- 直し方の案: (b) は、上限に達した時は `not_found` ではなく、別の断り方（`too_large` など）にする。(a) は、実際の GitHub で、ブランチの多いリポジトリを 1 つ読んで並びを確かめる（テストは並びを仮定している）。

### 8. 【提案】テストが確かめていない所

- Worker: `checkSource` の公開の道のうち、(a) フォルダ（`folder`）の `isFolder` を通らない道（トークンあり・フォルダ・`GithubNotFound`）、(b) `addVersion`（`checkLatestSource`）の公開の道（`scripts/github-import-check.mjs` は HTML の場合を確かめているが、`npm run test` には無い）、(c) トークンが使えなくなった時（`GithubUnauthorized`）に公開の道へ回る所、(d) 公開でないのにトークンも無い時に `401 not_logged_in` に戻る所（`closed` → `null`）の、フォルダと `.kt` の場合。`github-public.test.ts` には `checkPublicSource` 単体の試しがあるが、`checkSource` から `refuse` に結びつく所（`closed` → 401、`busy` → 429）の組み合わせは `places` 側でのテストが「GitHub が読ませない時」の 1 つだけ。
- 端末: ログインしている人が、トークンでは読めないリポジトリ（`not_found`）を、公開の道で読み直す所の、`fetchGithubFile`・`fetchGithubFolder`・`fetchGithubBranches` それぞれ。`github.test.tsx` は `orPublic` の「断られて公開でもない時」と、正常な読みの 2 つ。
- 画面: ブランチ名に `/` がある URL（`tree/feature/x/dir`）で、最長のブランチが選ばれて、ファイルも選ばれる所（`splitBranch` 単体のテストはあるが、`GithubPage` に通した試しは見えない）。

## 補足（指摘ではない）

- `GithubPage.tsx`: 一覧を読み込み中に「開く」を押すと、`inList` が空なので、一旦 `outsideRepo` として読み、一覧が出た後で `chosenId` に切り替わり、読み直しが起きる。表示は最後に落ち着くので、害は小さい。
- `read()`（Worker・端末の両方）の 403: Worker 側は、403 を全部 `busy` にするので、DMCA 等で閉じられたリポジトリも「混んでいます」と出る。端末側は、残りが 0 か `retry-after` がある時だけ上限として扱うので、こちらの形が正しい。Worker も同じ見分け方（`x-ratelimit-remaining`、`retry-after`）にすると、文が正しくなる（`github.com` と `raw` が同じ頭を返すかは未確認）。
