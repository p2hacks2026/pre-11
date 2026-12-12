# <プロダクト名> — 共通ルール（Claude Code・Codex の両方が読む）

<!-- 「当日」と書いた所は、テーマと技術が決まってから埋める -->

**何を作るか**: アプリの画面について気づいた所を、画面の上に電球を置いて、仲間に、見てすぐ分かる形で伝え合う Web のページ（名前「くらメモ！」。くわしくは `docs/spec.md`）。気づきを解決にすると、電球に明かりが灯って、夜の街の窓になる。Vite＋TypeScript＋React で作り、Cloudflare Workers＋D1＋R2 に置く。<!-- 既存の物との違いを1文（まだ書いていない） -->

**期間**: P2HACKS2026。2026-12-05 〜 12-13。<!-- 当日: 提出の締切を公式の発表から写す -->

## 1. 決まり（5つ）
1. **秘密を入れない・会話に貼らない**: API キー、トークン、`.env` の中身
2. **main に直接 push しない**。main に入るのは、PR と CI（`check`）を通った物だけ
3. **1つのブランチに書き手は1人**
4. **PR は、CI（`check`）が通れば自動マージしてよい**。`core` ラベル（作品の見せ場の部分）の PR も、基本的にマージしてよい
5. **分からなければ広げずに止まる**。Issue か PR に「何が起きたか・選択肢（2つ以上）・推奨」を書く

決まりが作業を止めたら、人がその場で外してよい。AI は自分では外さず、止まって人に聞く（5と同じ形で）。外したことを、GitHub の Issue「進め方の記録」に1行残す。

製品のコードは期間中に書く（期間前に書いたコードは審査の対象にならない）。

## 2. 担当
<!-- 当日: チームで決めて埋める。同じファイルを2人が書かない -->
| 担当 | 範囲 |
|---|---|
|  |  |

## 3. 進め方
- やることは Issue に書く（型は `.github/ISSUE_TEMPLATE/`）。**`ready` ラベルが付いた Issue だけ**を実装に回す
- Issue は、仕様書を固めた後に切る。仕様書の「できること」の画面1つ、または決まり1つにつき、Issue 1つ。`check` や CI を作る Issue のように、仕様書に指す所が無い作業は、この決まりの外（「仕様書のどこか」に「無い」と書く）
- Issue には、役割（エンジニア／デザイナー）と、仕様書のどこか（画面の名前か、決まりの名前）と、前提の Issue（先に main に入っている必要がある Issue の番号）を書く。その役割の人が、その Issue の作業と PR をやる
- デザイナーの Issue と PR は、絵（レイアウト、イラスト、ロゴなど。PNG か SVG）を `design/` に上げるだけ。コードには触れない
- Issue 1つ ＝ ブランチ1つ ＝ PR 1つ。PR の本文はひな形（`.github/PULL_REQUEST_TEMPLATE.md`）に従う
- Issue と PR の題は、頭に Issue の番号が付く（`#14 決まり「場の作り方」`）。PR に付くのは、本文の `Closes #14` の番号。作った時に、GitHub の側（`.github/workflows/title-number.yml`）が自動で付けるので、手では付けなくてよい
- 前の Issue の成果が要る Issue は、作業は先に進めてよい。PR は、前の PR が main に入ってから出す
- PR の前に `check` を通す: `npm run check`（仕様の鍵 → lint → 型とビルド → テスト の順に動く）。PR を出すと、GitHub の側（CI）でも同じ `check` が動く
- `check` には `node scripts/spec-lock.mjs guard` を入れる。仕様書（`docs/spec.md`）が固まる前に `docs/` の外を変えた PR は、ここで落ちる。固めるのは `node scripts/spec-lock.mjs freeze`（AI が動かす。攻撃の報告2つ・全部の指摘の仕分け・作り始めの判定がそろった時だけ、固まる）
- `docs/` に置くのは、文書だけ。作る物のコードは、`docs/` に置かない
- 絵は、`design/` に置く。`docs/` には置かない
- 実装が終わったら、元の Issue に短く返信する: 触れる場所／変わった所／確かめ方／まだの所
- Issue と PR のやり取りは人が主役。Claude の返信は短くする

## 4. 無人で進めてよい仕事
`docs/automation-conditions.md` の5つの条件をすべて満たす仕事だけ。満たせない仕事は人がやる。

## 5. 命名と書き方
<!-- 当日: 技術が決まったら埋める。審査で「命名規則が統一されているか」を見られる -->
- ファイル名: React の部品は、大文字始まり（`ReviewPage.tsx`）。ほかは、小文字とハイフン（`spec-lock.mjs`）
- 変数・関数: camelCase。型と React の部品は、PascalCase。D1 の表と列は、snake_case
- 使わない書き方: `any`、`var`
- 画面の語: `name`（名前を入れる）、`home`（はじめ）、`new`（新しく始める）、`review`（レビューの場）、`detail`（気づきの詳細）、`history`（変更の履歴）、`help`（使い方）、`github`（GitHub から選ぶ）。行き先（URL）も、ファイル名も、絵のファイルも、この語に揃える
- 絵のファイル名: レイアウトは `design/layout-<画面の語>-pc.png` と `design/layout-<画面の語>-tablet.png`。部品は `design/mark-off.png`、`design/mark-on.png`（デザイナーが描いた電球。500×500）、`design/guide.png`。電球の、画面に出す大きさに合わせた小さい写し（128×128、透明のまま）は `design/mark-off-128.png`、`design/mark-on-128.png`（画面は、これを `src/pages/Bulb.tsx` の `BulbMark` で使う。元の絵を直したら、写しも作り直す）。くらめちゃんの絵は `design/guide-full.png`（立ち絵）、`design/guide-face.png`（顔。丸く切り抜いて使う。吹き出しの見出しと、運ぶ時などで使う）、`design/guide-peek.png`（画面の右の端からのぞく絵。2048×2048、透明。レビューの場の端のくらめちゃん）、`design/guide-peek-480.png`（画面に出す、透明の余白を切り落とした小さい写し。高さ 480px。元の絵を直したら、写しも作り直す）、`design/guide-carry-off.png`（消えた電球を運ぶ）、`design/guide-carry-on.png`（灯った電球を運ぶ）、`design/guide-rig.webp`（動く立ち絵の元の絵。この1枚だけ WebP。`design/guide-full.png` と同じ絵の大きい写し）

## 6. 技術とフォルダ
<!-- 当日: 使う技術と、フォルダの役割を書く -->
- 技術: Vite＋TypeScript＋React（画面）、React Router（行き先）、Cloudflare Workers＋D1＋R2（置き場所とデータ）。電球とミニメモの絵は、SVG で描く
- `src/`: 画面。`src/pages/` に、画面ごとのファイル。行き先は `src/App.tsx`
- 書体: Kiwi Maru（SIL Open Font License 1.1）の Regular と Medium（太字）を、woff2 にして `src/fonts/` に置く（字は絞らない。`OFL.txt` も同じ所）。`@font-face` は `src/fonts/fonts.css` に1回だけ書き、`src/main.tsx` が、`VITE_SCREENS` でない時だけ読む（HTML 1枚の組み立てには入れない）。`font-family` の先頭は `"Kiwi Maru"`。外のサイトからは読まない。版の画面（枠の中の HTML）にはかけない
- `src/kurame-rig/`: くらめちゃんの動く立ち絵（決まり「案内役」）。`kurame.js` は利用者が用意した試作で、素の JavaScript（lint の外。通信・保存・`eval` が無い事は `scripts/kurame-rig.test.mjs` が確かめる。pre-11 の側で足した所は、オプション `pad`・`input`・`track`・`reach` と、見えない間の pointermove を捨てる事、最初の描画が失敗した時の後始末だけ）。`load.ts` が、ブラウザの中でだけ、後から（`import()`）`kurame.js` と `design/guide-rig.webp` を読む（別のかたまりになり、はじめの画面の読み込みには入らない）。部品は `src/KurameRig.tsx`（止まった立ち絵の `<img>` をいつも置き、描けたら見えなくして、上に canvas を重ねる。動きを減らす設定の時と、動かせない端末では、止まった絵のまま）で、`src/Stage.tsx` と `src/pages/HelpPage.tsx` が使う（`src/pages/Kurame.tsx` の端の顔とは別の物）。`VITE_SCREENS`（HTML 1枚）では読まない（`scripts/live-self.test.mjs` が確かめる）
- `worker/`: Cloudflare Workers。画面のファイル以外（`/api/` で始まる URL）を受ける
- `migrations/`: D1 の表
- `shared/`: 画面と Worker の両方で使う物
- `src/kotlin/`: Kotlin の取り込み（決まり「Kotlin の取り込み」）。zip か `.kt` を版にする関数は `to-version.ts` の `kotlinToVersionFile`、GitHub の `.kt` かフォルダは `from-github.ts` の `githubKotlinToVersionFile`。Kotlin を動かす仕組みは `src/kotlin/runtime/`（素の JavaScript。まとめる時に、文字として HTML に入れる。`import` と `export` は書かない。NavHost の行き先が変わると、枠の外へ `{ kind: 'pre-11:html-frame', screen: path }` を知らせる（path は、`/` に行き先の名前を続けた物。始まりの行き先は `/`。形は `isScreenPath` と同じ）。枠の名前 `pre-11:screen:/cart` の行がある時は、NavHost をその行き先から始める。決まり「移った先の画面」）。試験の材料は `src/kotlin/testdata/`（`nav.kt` は、NavHost の見本）
- `src/processing/`: Processing の取り込み（決まり「Processing の取り込み」）。`.pde` か zip を版にする関数は `to-version.ts` の `processingToVersionFile`、スケッチのフォルダの中身（GitHub から取り込む時）は `processingFilesToVersionFile`（path はフォルダからの場所）、zip を Processing として読むかは `zipIsProcessing`。動かす仕組み Processing.js（`processing-js` 1.6.6、MIT。`node_modules` の `processing.min.js` と LICENSE を、`build-html.ts` が文字として HTML に入れる）を動かす `runtime/player.js` は、素の JavaScript（`import` と `export` は書かない。ページを読み終えてから動かす）。最初の絵が出た事とエラーを、枠の外へ `{ kind: 'pre-11:processing', ok, detail }` で知らせる（受けるのは `check-start.ts`）。キーを押した時は `{ kind: 'pre-11:html-frame', pressed: true }`（絵を押した時は、枠に足すスクリプトが知らせる）。`pre-11:kotlin` と `pre-11:screen:` の文字は、HTML に入れない（`html-frame.ts` が見分けに使う）
- `wrangler.jsonc`: Cloudflare の設定。D1 は `env.DB`、R2 は `env.FILES` で使う
- 公開のリポジトリは、ログインしなくても読める（決まり「URL で開く」）。画面は、先に `/api/github/` で読み、401 か 404 の時は、端末から `api.github.com`（読める回数は、端末の IP ごとに1時間 60 回）と `raw.githubusercontent.com` を直に読む（`src/api/github.ts` と `src/api/github-public.ts`）。GitHub へ送るのは、リポジトリ、ブランチ、場所だけ。`raw` には、余分なヘッダーを足さない（足すと、ブラウザが読めない）。一覧の作り方は、Worker と端末で同じ `shared/github-tree.ts`
- 鍵（GitHub App の `GITHUB_CLIENT_ID` と `GITHUB_CLIENT_SECRET`）: 手元は `.dev.vars`（`.dev.vars.example` を写して値を入れる。git に入らない）、置き場所は `npx wrangler secret put <名前>`。値は、どこにも書かない
- Web のアプリの組み立ての鍵 `GITHUB_BUILD_TOKEN`（組み立て用のリポジトリだけの、「Actions: Read and write」の fine-grained トークン）: 鍵と同じく、手元は `.dev.vars`、置き場所は `npx wrangler secret put GITHUB_BUILD_TOKEN`。無い時は、組み立てだけが使えない。Actions の secret には入れない
- 組み立て用のリポジトリ `GITHUB_BUILD_REPO`（`持ち主/名前`。公開のリポジトリ）: 鍵と同じく、手元は `.dev.vars`、置き場所は `npx wrangler secret put GITHUB_BUILD_REPO`。`wrangler.jsonc` には書かない。無い時は、この道具のリポジトリ。形が違う時は、組み立てだけが使えない（503 `build_not_configured`）。別のリポジトリにする時は、その `main` に `.github/workflows/build-app.yml` の写しだけを置く（この道具の側で直した時は、写しも直す）。そのリポジトリには、secret も、ほかの設定も置かない（知らない人のコードが動くため）。型を読めるように、この道具のリポジトリは公開のままにする
- GitHub App の名前 `GITHUB_APP_SLUG`（`https://github.com/apps/<この部分>`。この道具をリポジトリに入れる画面へのリンクに使う）: 鍵と同じく、手元は `.dev.vars`、置き場所は `npx wrangler secret put GITHUB_APP_SLUG` で入れる
- くらめちゃんの提案の鍵 `ANTHROPIC_API_KEY`: 手元は `.dev.vars`、置き場所は `npx wrangler secret put ANTHROPIC_API_KEY`。値は、どこにも書かない。無い時は、提案だけが使えない。モデルは `ANTHROPIC_MODEL`（無くてよい。既定は `claude-opus-5-5`。替える時は、effort と、決まった形の返事を使えるモデルにする）
- `docs/`: 文書（仕様書、記録）
- `design/`: 絵（レイアウト、イラスト、ロゴなど）。PNG か SVG（動く立ち絵の元の絵 `guide-rig.webp` だけ WebP）
- `scripts/screens.mjs`: 今の画面の写し（スクリプトの無い HTML）を8つ作る（`node scripts/screens.mjs [出す先]`。パソコンの Chrome か Edge を使う）。main に入ると、CI（`.github/workflows/screens.yml`）が `screens` ブランチに置くので、この道具の「GitHub から取り込む」で、今の画面をレビューできる。`screens` ブランチは写しだけで、手では書かない
- 動く HTML: 上の `screens.mjs` は、`live-home.html` と `live-review.html`（スクリプトも絵も中に入れた HTML 1枚。通信しない）も作る。組み立ては `scripts/live/`（製品の画面をそのまま使い、`/api/` と端末の覚え書きは HTML の中の代わりの物）。`/api/` の返事の形や、画面の `data-part` の名前を変えた時は、`scripts/live/` も合わせる。解決・GitHub・Kotlin・場を作ることは、動かない文を出す
- この道具自身を HTML 1枚にして動かす: 型で組み立てる時（`VITE_SCREENS=1`）だけ、`src/main.tsx` が `src/live-self/start.ts` を読み、`/api/` の代わり（`scripts/live/`）と見本のデータ（`src/live-self/sample.ts`。場 1 つ、気づき 3 つ。リポジトリに置く）で動く。名前 → はじめ → 見本の場（前に入った場に出る。合言葉は `sample01`）→ 気づきを置く、まで動き、場を作る・解決・GitHub・Kotlin・提案は、動かない文が出る。ふつうの組み立てには入らない（`scripts/live-self.test.mjs` が確かめる）。移った先の画面のタブ（枠の名前 `pre-11:screen:/path`）は、枠の中の覚え書きが空なので、見本の名前（`src/live-self/screen.ts` の `SAMPLE_NAME`）を入れて始め、この道具に無い path は、はじめの画面から始める。ふつうに開いた時（名前の無い枠）は、今までどおり名前の画面から始まる。画面の行き先を足した時は、`screen.ts` の `SCREEN_PATTERNS` も合わせる（`screen.test.ts` が確かめる）。見本の形を変える時は、`src/api/places.ts` の型に合わせる（`sample.ts` の型が合わなくなると、型の検査で落ちる）
- `templates/screens/`: ほかのリポジトリが写して使う、写しを作る CI の型（設定 `screens.yml` と、アプリを HTML 1枚にする `single-html.mjs`。Node だけで動く。その中の URL と履歴の差し替え `frameShim` は、アプリの中の URL の path が変わるたびに、枠の外へ `{ kind: 'pre-11:html-frame', screen: path }` を知らせ（決まり「移った先の画面」）、枠の名前が `pre-11:screen:/cart` の時は、その path からアプリを開く。名前の組み立ては `src/pages/html-frame.ts` の `frameName`）。使い方は `docs/screens-template.md`。テストは `scripts/screens-template.test.mjs`。枠の中（`blob:`）の約束を変えた時は、この型の差し替えも確かめる
- `src/pages/html-frame.ts`: HTML の版を動かす枠の中に足すスクリプト。ふつうの HTML の版では、URL の `#` の後ろが `/` で始まる形（`#/cart`）に変わると、`{ kind: 'pre-11:html-frame', screen: path }` を知らせ、枠の名前の `pre-11:screen:/cart` があれば、ページのスクリプトが動く前（`<head>` の頭）に `#/cart` にして開く。HTML の中に `pre-11:screen:`（Web のアプリの `frameShim`）か `pre-11:kotlin`（Kotlin の runtime）の文字がある版には足さない（そちらが自分で扱う）。枠の中（`blob:`）では `location.hash = …` は何も起きない（ブラウザが止める）ので、知らせるのは、リンク（`<a href="#/…">`）と `history.pushState` / `replaceState` の `#`。この確かめは `src/pages/html-frame-screen.test.ts`
- `.github/workflows/build-app.yml`: 決まり「Web のアプリの組み立て」の、組み立てる所（`workflow_dispatch`。入力は `build_id`・`repo`・`commit`・`path`）。`templates/screens/single-html.mjs` を使う（組み立て用のリポジトリに写しても動くように、型は、この道具のリポジトリの `main` から読む）。知らない人のコードが動くので、権限（`permissions: {}`）も鍵も持たせず、置き場所の URL も書かない。この道具のリポジトリの Actions は、どの設定もキャッシュを使わない（`setup-node` は `package-manager-cache: false`）。受け口は `worker/builds.ts`、表は `builds`（場にぶら下がらず、7日で消す）
- `scripts/clean-data.mjs`: 試しのデータ（場・版・気づき・画面のファイル）を消す。何も付けない時は数えるだけ。使い方は `docs/clean-data.md`。場にぶら下がる表を足した時は、この道具の `CHILD_TABLES` にも足す
- 1つの Worker が、画面と `/api/` の両方を出す。`package.json` は1つ
- 動かし方: `npm install` → `npm run dev`（手元）。置き場所に出すのは `npm run deploy`
- D1 の表は、`npm run dev` と `npm run deploy` が、動く前に `migrations/` から作る（`dev` は手元の D1、`deploy` は置き場所の D1）。手元の表だけを作り直すのは `npm run db:migrate`
- Node.js は 24（`.node-version`。CI も同じ版で動く）。動くのは、22.22 以上の 22、24、26 以上（23 と 25 は、テストの道具が動かない）
- 検査の道具: lint は oxlint（`npm run lint`。`any` と `var` は、ここで落ちる）、テストは Vitest（`npm run test`）。テストのファイルは、確かめる物の隣に `<名前>.test.ts`（`.tsx`）で置く
- Workers にしか無い流れの扱いは、テスト（Node）では通らない。GitHub から取り込む道（場を作る・版を足す）を直した時は、`node scripts/github-import-check.mjs` でも確かめる（GitHub にはつながず、手元のデータにも混ざらない）
- 作業を始める前に、`git pull` で main を最新にし、`npm install` を動かす（ほかの人が道具を足していると、動かないため）

行き先（`:placeId` は場、`:noticeId` は気づき）:

| 画面 | 行き先 | ファイル |
|---|---|---|
| はじめ | `/` | `src/pages/HomePage.tsx` |
| 名前を入れる | `/name` | `src/pages/NamePage.tsx` |
| 新しく始める | `/new` | `src/pages/NewPage.tsx` |
| GitHub から選ぶ | `/github` | `src/pages/GithubPage.tsx` |
| 使い方 | `/help` | `src/pages/HelpPage.tsx` |
| レビューの場 | `/review/:placeId` | `src/pages/ReviewPage.tsx` |
| 気づきの詳細 | `/review/:placeId/detail/:noticeId` | `src/pages/DetailPage.tsx` |
| 変更の履歴 | `/review/:placeId/history` | `src/pages/HistoryPage.tsx` |

`/api/` の形（Worker の受け口は `worker/index.ts`。断る時は `{ "error": "<理由の語>" }` を返す。思っていない失敗の時は、500 と `failed`）:

| やること | やり方と URL | ファイル |
|---|---|---|
| 場を作る | `POST /api/places`（本文は、画面のファイルそのもの。作る人の名前は `X-Name`、ファイルの名前は `X-File-Name`。どちらも `encodeURIComponent` した物。HTML の時は、本文の頭に部品の地図（JSON）を付けてよい。その時は、地図の長さ（バイト）を `X-Layout-Length` に入れる。地図が決めた形でない時は、400 と `bad_layout`。Discord の知らせ先は `X-Discord-Webhook`（無くてもよい。Discord の Webhook の URL の形でない時は、400 と `bad_discord`。知らせ先は、場を読む受け口では返さない）。組み立てた HTML で作る時は、`X-Github-Repo`・`X-Github-Branch`・`X-Github-Path`（フォルダ。終わりが /）と、`X-Github-Build`（頼んだ番号）を添える。組み立てと違う HTML・出どころの時は、400 と `bad_build`。移った先の画面のタブ（決まり「移った先の画面」）を作る時は、元のタブの場の番号を `X-From-Place` に入れ、`X-Github-Repo`・`X-Github-Branch`・`X-Github-Path` を元のタブの版と同じにし、画面の path（`/cart`。`/` で始まり、`?` と `#` と空白を含まず、URL として読み直しても変わらない形。`//` で始まる物は通さない）を `X-Github-Screen` に、ファイルの名前 `X-File-Name` にも同じ path を入れる（違う時は 400 と `bad_source`。`X-Github-Build` は付けない）。元にする版は、元のタブが見せていた版の番号 `X-Base-Version`（無い時は、いちばん新しい版）。本文は、その版と同じ HTML（大きさと中身の印を比べ、違う時は、400 と `bad_build`。元の版が Web のアプリの版でない時、元の出どころと違う時、path の形が違う時は、400 と `bad_source`）。GitHub の出どころが無い、移った先の画面のタブ（Kotlin の版と、ふつうの HTML の版。決まり「移った先の画面」）を作る時は、`X-Github-*` は付けず、画面の path を `X-Screen`（`encodeURIComponent` した物。形は `isScreenPath`）に、元のタブの場の番号を `X-From-Place` に、ファイルの名前 `X-File-Name` にも同じ path を入れ、元にする版は `X-Base-Version`（無い時は、いちばん新しい版）で選ぶ。本文は、その版と同じ HTML（大きさと中身の印を比べる。元の版には GitHub の側の印が無いので、R2 の元のファイルから測る。違う時は、400 と `bad_build`）。元の版が HTML でない時・Web のアプリの版（`github_commit` がある）の時・path の形が違う時・`X-File-Name` が path と違う時・`X-Github-*` を一緒に付けた時は、400 と `bad_source`。表は `versions` の `github_screen`（path）と `screen_origin`（元のタブの場の番号。元のタブが、もう移った先のタブの時は、そのタブの元のタブ。いつも、最初の画面のタブを指す）。レビューの場の「＋」から作る時は、元の場の番号を `X-From-Place` に入れる（元の場とつながり、元の場の知らせ先を使う。`X-Discord-Webhook` は使わない。元の場が無い時は、400 と `bad_from`）） | `worker/places.ts` |
| 場を読む | `GET /api/places/:placeId`（版と、置いた気づき `notices` と、場の合言葉 `password`（英数字8文字。場を作った時に決まる。合言葉を足す前に作った場は `null`）が返る。気づきの `appearances` は、その気づきが出ている版と、その版の上での線の動かし方。気づきの `lit` は明かり（「!」の数 `bangs` が 2 以上で `true`）、`fixed` は解決したか（表は `notices.lit`。6版の「直す!」も同じ列。解決を取り消す受け口は無い）、`solvedVersion` と `solvedBy` は解決で増えた版と解決した人（解決していない気づきと、分からない時は `null`）。GitHub から取り込んだ版だけに、出どころ `github`（`{ repo, branch, path }`。移った先の画面のタブの版だけ、画面の path `screen` も付く。組み立てた Web のアプリの版だけ、`webApp: true` も付く（Kotlin のフォルダと見分けて、「最新を取り込む」で `POST /api/builds` を使うため）。取り込んだ時刻は、版の `createdAt`）が付く。GitHub の出どころが無い、移った先の画面のタブの版には、画面の path `screen` が付く（`github` の外）。つながった場のタブ `tabs`（`[{ placeId, fileName, open, app?, screen?, screenOf? }]`。作った順。`app`（`{ repo, branch, path }`）は Web のアプリの版のタブだけで、同じアプリの見分け。`screen` は移った先の画面のタブだけの、画面の path。`screenOf` は、GitHub の出どころが無い、移った先の画面のタブだけの、元のタブ（最初の画面のタブ）の場の番号で、Kotlin の版と、ふつうの HTML の版の、同じアプリの見分け。`fileName` は1つ目の版のファイルの名前、`open` は解決していない気づきの数）） | `worker/places.ts` |
| 合言葉で場を開く | `POST /api/places/open`（本文は JSON の `{ password }`。前後の空白と英字の大文字は気にしない。その合言葉の場の番号 `{ placeId }` が返る。その合言葉の場が無い時と、合言葉の形でない時は、どちらも 404 と `not_found`。本文の形が違う時は、400 と `bad_password`） | `worker/places.ts` |
| いくつもの場の数を読む | `POST /api/places/counts`（決まり「前に入った場」。本文は JSON の `{ placeIds }`（20個まで）。`{ places: [{ placeId, open, lit }] }` が返る。`open` は解決していない気づきの数、`lit` は灯った明かり（解決した気づき）の数。無い場は、載らない。本文の形が違う時は、400 と `bad_places`。何も書き残さない。覚える場の一覧は、端末の中（`src/recent-places.ts`）） | `worker/places.ts` |
| 気づきを置く | `POST /api/places/:placeId/notices`（本文は JSON の `{ lines, word, sketch, versionNumber }`。7版の画面は、電球を、押した所の点を2つ並べた線1本（`lines: [{ color, width, points: [[x, y], [x, y]] }]`）として送り、画面に出す電球の所は、線の全部を囲む四角の真ん中にする（7版より前の、線を描いた気づきも同じ）。`sketch` はミニスペースの絵（線と同じ形。点は、ミニスペースの左上からの割合）で、無くてもよい。置いた気づきと、場を読む受け口の気づきにも `sketch` が付く（無い時は `[]`）。`versionNumber` は描いた版で、無くてもよい。いちばん新しい版でない時は、409 と `stale_version`。置く人の名前は `X-Name`（`encodeURIComponent` した物）。置いた気づきが返る） | `worker/notices.ts` |
| 「たしかに」を足す | `POST /api/places/:placeId/notices/:number/bangs`（本文は要らない。足す人の名前は `X-Name`（`encodeURIComponent` した物）。同じ名前の2回目は、数を変えず、`again: true` が付く。足した後の気づきが返る（`bangs` は「たしかに」の数。置いた時を 1 と数える。画面に出す数は、置いた人の分を引いた数で、`src/pages/bang-count.ts` の `shownBangs` を通す。`bangNames` は押した人の名前）。解決した気づきには足せず、409 と `solved`） | `worker/notices.ts` |
| 返信を置く | `POST /api/places/:placeId/notices/:number/answers`（本文は JSON の `{ word }`。返信は一言だけで、空の時は 400 と `empty_answer`、線を付けた時は 400 と `bad_answer`。置く人の名前は `X-Name`（`encodeURIComponent` した物）。返信を足した後の気づき（`answers` は返信の全部。7版より前の返信には `lines` がある）が返る。解決した気づきには置けず、409 と `solved`） | `worker/notices.ts` |
| ミニメモに描き足す | `POST /api/places/:placeId/notices/:number/memo`（決まり「ミニメモ」。本文は JSON の `{ lines }`。点は、ミニメモの左上からの割合。消しゴムも、紙の色の太い線として送る。名前は `X-Name`（`encodeURIComponent` した物）。足すだけで、消せない。足すと 200 本を超える時は、どの線も足さず、409 と `memo_full`。解決した気づきには足せず、409 と `solved`。足した後の気づき（ミニメモの絵は `sketch`）が返る。履歴は「ミニメモに描いた」（`memo_drawn`）。Discord には知らせない） | `worker/notices.ts` |
| 「取り組む」の札を付ける・外す | `PUT /api/places/:placeId/notices/:number/work`（決まり「取り組む」。本文は JSON の `{ working }`。`true` で、押した人の名前の札が付く（もう札がある時は、変えない）。`false` で外す（誰でも外せる）。名前は `X-Name`（`encodeURIComponent` した物）。解決した気づきでは変えられず、409 と `solved`。変えた後の気づき（札の名前は `workingBy`。無い時は `null`）が返る。履歴は「取り組み始めた」（`work_started`）・「取り組みをやめた」（`work_stopped`）。Discord には知らせない） | `worker/notices.ts` |
| 気づきを取り下げる | `POST /api/places/:placeId/notices/:number/withdraw`（決まり「取り下げる」。本文は要らない。取り下げる人の名前は `X-Name`（`encodeURIComponent` した物）。誰でも取り下げられる（置いた人だけ、にはしない）。取り下げた気づきは、表の行を消さずに列 `withdrawn_by` に名前を入れる（番号は使い回さない）。場を読む受け口・数（`/api/places/counts`、タブの数）・新しい版に付いてくる気づき・解決する気づき・`/api/places/:placeId/parts`・くらめちゃんの提案の材料から外れる。元に戻す受け口は無い。取り下げた番号 `{ number }` が返る。解決した気づきは、409 と `solved`。無い気づきと、取り下げた気づきは、404 と `not_found`。名前が無い時は、400 と `no_name`。履歴は「取り下げた」（`notice_withdrawn`）。Discord には知らせない） | `worker/notices.ts` |
| 変更の履歴を読む | `GET /api/places/:placeId/history`（新しい順の行 `{ rows }` が返る。行は `kind`（何をしたか）、`noticeNumber`、`versionNumber`、`createdAt`、`createdBy`。行は、場を作る・気づきを置く・返信を置く・「!」を足す・ミニメモに描く（`memo_drawn`）・取り組み始める（`work_started`）・取り組みをやめる（`work_stopped`）・気づきを取り下げる（`notice_withdrawn`）・解決する（`solved`）・版を足す・最新を取り込む時に、それぞれの受け口が残す。7版より前に残った「直す!」の `fix_added`・`fix_removed` の行も返し、6版より前の `light_on`・`light_off` の行は、`fix_added`・`fix_removed` として返す） | `worker/history.ts` |
| 解決していない気づきの、結び付いた部品を読む | `GET /api/places/:placeId/parts`（決まり「AI に渡す」。`{ versionNumber, parts: [{ number, part, enclosingPart }] }`。`enclosingPart` は、`part` を囲む、押せる部品（ボタン・リンク・入力の欄など。いちばん小さい物。`part` と同じ形）で、ある時だけ付く（`part` そのものが押せる部品の時と、囲む物が無い時は無い。`shared/parts.ts`）。`versionNumber` はいちばん新しい版、`parts` は解決していない気づきごと（番号の順）。`part` は `{ tag, text, x, y, width, height }`（位置と大きさは、画面の中身の全体の左上からの割合（%））で、画像の版・地図の無い版・背景だけに置いた気づきは `null`。部品は、決まり「気づきが付いてくる」と同じ物。読むだけで、履歴と Discord には出さない。書き出す文と JSON は、端末で作る（`src/pages/ai-handoff.ts`）） | `worker/parts.ts` |
| Web のアプリの組み立てを頼む | `POST /api/builds`（本文は JSON の `{ repo, branch, path, placeId? }`。`Content-Type: application/json`。`path` はフォルダ（終わりが /。いちばん上は /）。`{ buildId, status, commit }` が返る。同じリポジトリ・コミット・フォルダの済んだ結果があれば、組み立てずに `done`。`placeId` を付けた時、その場のいちばん新しい GitHub の版を同じコミットで組み立てていれば、409 と `unchanged`。鍵が無い・使えない時と、`GITHUB_BUILD_REPO` の形が違う時は 503 と `build_not_configured`、形が違う時は 400 と `bad_build`、公開でない時は 403 と `not_public`、上限（端末ごとに1時間5回、同時に3つ、全部で1時間20回）は 429 と `build_busy`、ブランチやフォルダ（直下に `package.json` と `index.html`）が無い時は 404 と `not_found`） | `worker/builds.ts` |
| 組み立ての様子を聞く | `GET /api/builds/:id`（`{ status, commit, error }`。`status` は `queued`・`running`・`done`・`failed`・`timeout`。`error` は `failed` の時だけで、記録の終わりの方（300文字まで）か「ファイルが大きすぎます」。端末は5秒ごとに聞く。知らない番号は 404 と `not_found`） | `worker/builds.ts` |
| 組み立てた HTML を読む | `GET /api/builds/:id/file`（HTML そのもの。`done` でない時は 404 と `not_found`） | `worker/builds.ts` |
| くらめちゃんの提案を聞く | `POST /api/places/:placeId/suggestions`（決まり「くらめちゃんの提案」。本文は要らないが、`Content-Type: application/json` を付ける。無い時は 400 と `bad_request`（ほかのサイトや、版の HTML のスクリプトから呼べないように）。`{ suggestions: [{ title, body, basis, noticeNumber }] }`（3つまで。気づきに触れた物が先で、ほかは `noticeNumber: null`）。AI に送る物は `readMaterial` だけで作る（名前・合言葉・場の URL・Discord・ミニメモ・ファイルの名前・版の出どころは送らない。部品の地図は先の 500 個、気づきは新しい 50 件、返信は気づきごとに新しい 10 件まで。地図の無い版で気づきが無い時は、聞かずに 502）。鍵が無い時は 503 と `suggest_not_configured`、回数の上限（端末ごとに1時間10回、場ごとに20回。表は `suggestion_requests`）は 429 と `suggest_busy`、画像が 5MB か、縦横が 8000px を超える時は 413 と `too_large`、AI が断った・失敗した・1分で答えない時は 502 と `suggest_failed`、場が無い時は 404。提案は残さず、履歴と Discord にも出さない） | `worker/suggestions.ts` |
| くらめちゃんに相談する | `POST /api/places/:placeId/notices/:number/consult`（決まり「くらめちゃんに相談」。本文は要らないが、`Content-Type: application/json` を付ける。無い時は 400 と `bad_request`。`{ ideas: [{ title, body }] }`（直し方の案。3つまで）。AI に送る物は、提案と同じ `readMaterial`（画面）に、その気づき1つだけを入れた物（番号・一言・返信・位置・結び付いた部品。ほかの気づきと、名前・合言葉・場の URL・Discord・ミニメモ・ファイルの名前・版の出どころは送らない）。回数の上限（`suggestion_requests`）は提案と合わせて数える。断る・失敗する時の返事は提案と同じ（503 `suggest_not_configured`、429 `suggest_busy`、413 `too_large`、502 `suggest_failed`）。解決した気づきは 409 と `solved`、取り下げた気づきと無い気づきは 404 と `not_found`（どちらも、AI を呼ばず、回数も数えない）。案は残さず、履歴と Discord にも出さない） | `worker/suggestions.ts` |
| 版のファイルを読む | `GET /api/places/:placeId/versions/:number/file` | `worker/places.ts` |
| 解決にする（版を足す） | `POST /api/places/:placeId/versions`（本文は修正後の画面で、送り方は場を作る時と同じ。解決にする気づきの番号を `X-Solve`（`1,3` の形）、見ていた版を `X-Base-Version` に入れる。版が増えるのは解決の時だけで、`X-Solve` が無い時は 400 と `no_solve`、番号の形が違う・無い気づきの時は 400 と `bad_solve`、見ていた版がいちばん新しくない・もう解決した気づきがある時は 409 と `stale_version`。版を足す・解決にする・気づきが付いてくる・履歴は、D1 にまとめて入れる（途中で失敗した時は、何も残らない）。足した版の番号 `number` が返る。解決していない気づきは、全部、新しい版に出る（HTML で、結び付いた部品が無い時は、前と同じ割合の所）。「最新を取り込む」も、この受け口に、GitHub から取り込む時と同じ `X-Github-*` を添えて送る（移った先の画面のタブは、`X-Github-Screen` も同じに添える。前の版の path と違う時は、400 と `bad_source`。そのタブだけに版が増える）。GitHub の出どころが無い、移った先の画面のタブ（`X-Screen` で作ったタブ）に、HTML の版を足した時は、同じ path と元のタブを引き継ぐ（画像の版は、引き継がない）。出どころは、場のいちばん新しい「GitHub から取り込んだ版」と同じ所でないといけない（違う時は、400 と `bad_source`）。中身が前と同じ時は、409 と `unchanged`。履歴は「最新を取り込んだ」（`latest_imported`）。どちらの時も、解決にした気づきごとに `solved` の行が残る。Web のアプリの版の「最新を取り込む」は、場を作る時と同じに `X-Github-Build` を添える（無い時と、組み立てと違う時は、400 と `bad_build`。組み立てたコミットが前と同じ時は、409 と `unchanged`） | `worker/places.ts` |
| GitHub でログインを始める | `GET /api/github/login`（GitHub の許可の画面へ移す。鍵が無い時は、503 と `github_not_configured`） | `worker/github.ts` |
| GitHub から戻る | `GET /api/github/callback`（許可された時だけ、ログインした印を、画面の JavaScript から読めないクッキー `github_login` で付ける。どの時も `/github` に戻す） | `worker/github.ts` |
| GitHub でログインしているか | `GET /api/github/session`（`{ configured, loggedIn }`） | `worker/github.ts` |
| この道具を入れたリポジトリの一覧 | `GET /api/github/repos`（`{ repos: [{ id, fullName, private }], installUrl }`。名前の順。ログインしていない時は、401 と `not_logged_in`） | `worker/github-repos.ts` |
| リポジトリのブランチ | `GET /api/github/branches?repo=持ち主/名前`（`{ defaultBranch, branches }`） | `worker/github-files.ts` |
| ブランチの中の、取り込めるファイル | `GET /api/github/files?repo=&branch=`（`{ files, webApps, processing, truncated }`。PNG、JPEG、HTML の場所と、Kotlin（`.kt` のファイルと、Kotlin のプロジェクトのフォルダ）の場所と、Processing のスケッチのフォルダ（直下に `.pde` があるフォルダ。`processing` に同じ場所が入る。`.pde` は1つずつは出ない。Kotlin のプロジェクトのフォルダと、その中のフォルダ、Web のアプリのフォルダは、スケッチのフォルダとして出ない。見分け方は `shared/processing.ts`）。フォルダは、終わりに `/` が付く（リポジトリのいちばん上は `/`）。フォルダの中の `.kt` は出ない。Kotlin の見分け方は `shared/kotlin.ts`。Web のアプリのフォルダ（同じフォルダに `package.json` と `index.html`。`node_modules` の中は除く。Kotlin のフォルダは Kotlin のまま）も、終わりに `/` を付けて `files` に入り、同じ場所が `webApps` にも入る（そのフォルダの `index.html` は出ない。見分け方は `shared/web-app.ts`）） | `worker/github-files.ts` |
| GitHub のファイルの中身 | `GET /api/github/file?repo=&branch=&path=`（中身そのもの。`.kt` も読める。端末が地図を測ってから、場を作る道で送る。GitHub から取り込む時は、場を作る時に `X-Github-Repo`・`X-Github-Branch`・`X-Github-Path`（`encodeURIComponent` した物）を添える） | `worker/github-files.ts` |
| Kotlin のフォルダの中のファイル | `GET /api/github/folder?repo=&branch=&path=`（`path` は、終わりに `/` が付くフォルダの場所。`&kind=processing` を付けると、Processing のスケッチのフォルダの、直下の `.pde` と、`data` の下の PNG、JPEG、GIF だけの一覧（`kind` が違う語の時は、400 と `bad_path`）。まとめるのに読むファイルの一覧 `{ files: [{ path, sha, size }] }`。`path` はフォルダからの場所。500個か 75MB（画像は、まとめる時の大きさ＝約 8/3 倍で数える）を超える時は、413 と `too_large`。GitHub の回数の上限に当たった時は、`/api/github/` の読む受け口と出どころの確かめが、429 と `github_busy`） | `worker/github-files.ts` |
| Kotlin のフォルダの中のファイルの中身 | `GET /api/github/blob?repo=&sha=`（上の `sha` の中身そのもの。同じ時の中身がそろう。`sha` の形が違う時は、400 と `bad_path`） | `worker/github-files.ts` |
| GitHub の Kotlin の版（Processing のスケッチのフォルダの版も同じ） | 場を作る時・版を足す時の出どころ `X-Github-Path` は、`.kt` かフォルダの場所。Processing のスケッチのフォルダの時は、`X-Github-Processing: 1` を添える（フォルダの場所だけ。ファイルの場所は、400 と `bad_source`。版には残らない。「最新を取り込む」は、今の中身で種類を決めて添える）。本文は、端末でまとめた HTML。Worker は、その場所があるかだけを確かめ（中身は GitHub と突き合わせない）、版の印は、送られた HTML から測る。「最新を取り込む」で、HTML が前と同じ時は、409 と `unchanged` | `worker/github-files.ts` |
| ログインしていない人の出どころの確かめ | 場を作る時・版を足す時の `X-Github-*` は、ログインしていない時（と、トークンで 404・401 の時）、公開のリポジトリの物なら認める。Worker は、回数の少ない GitHub の API を使わず、git の入口（`github.com/持ち主/名前.git/info/refs`。ブランチの今のコミット）と `raw.githubusercontent.com` で確かめる（画像と HTML は中身の印も比べる。Kotlin のフォルダは、直下に Gradle のファイルがあるか。Processing のスケッチのフォルダは、raw ではフォルダの中身を読めないので、ブランチがあるかだけ。直下に `.pde` があるかは、端末が一覧を読む時に見る）。公開でない時は、今まで通り 401 と `not_logged_in`。GitHub が読ませない時は、429 と `rate_limited`（ログインしていて、トークンでは 404 で回った時は `github_busy`） | `worker/github-public.ts` |
| HTML のスクリプトが移った先 | `GET /api/frame-move/…`（決まり「リンクで移る」。枠の中の HTML に足した `<base>` で、相対の行き先がここになる。どの場所でも同じ小さなページを返し、移った先の URL を、枠の外へ `{ moved }` で知らせる。`/` で始まる行き先は画面の `index.html` が開くので、その中の短いスクリプトが同じ知らせを送る） | `worker/frame-move.ts` |
