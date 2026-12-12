# あなたのアプリの画面を、この道具で取り込む（写しを作る CI の型）

main に push するたびに、アプリを組み立てて、CSS・JS・画像を中に入れた HTML 1枚（`app.html`）にし、`screens` ブランチに置きます。対象は、まず **Vite で作る React など**（`index.html` が1つの物）です。足す道具はありません（Node だけ）。

手元で確かめた版: Vite 6・7・8、React Router 6・7・8。

## 1. 写す
`templates/screens/` の2つのファイルを、あなたのリポジトリに写します。

| 写す物 | 写す場所 |
|---|---|
| `screens.yml` | `.github/workflows/screens.yml` |
| `single-html.mjs` | `.github/screens/single-html.mjs` |

main に push すると、Actions の `screens` が動きます（Actions の画面から手でも動かせます）。失敗した時は、`screens` ブランチは変わらず、Actions に失敗が出ます。
置く時に「権限が無い」で失敗する時は、リポジトリの Settings → Actions → General → Workflow permissions を確かめます。

## 2. 合わせる
直すのは、`screens.yml` の `env` だけです。

| 名前 | 初め | 直す時 |
|---|---|---|
| `APP_DIR` | `.` | `package.json` が下のフォルダにある（例: `frontend`） |
| `NODE_VERSION` | `24` | ほかの版の Node を使う |
| `INSTALL_COMMAND` | `npm ci` | `package-lock.json` が無い（`npm install`） |
| `BUILD_COMMAND` | `npm run build` | 組み立ての前に要る手順がある。先にこれを動かし、失敗したら何も置かない |
| `START_URL` | `/` | `basename` を付けている（`basename="/my-app"` なら `/my-app`）。最初に出したい画面を変える（`/settings` など） |
| `BUILD_DIR` | 空 | Vite でない時だけ、組み立てが出る先（例: `build`） |
| `OUTPUT_FILE` | `app.html` | 置くファイルの名前を変える |

- main でない名前のブランチを使う時は、`on.push.branches` と、`jobs` の `if` の両方を直します
- `BUILD_DIR` が空の時は、`BUILD_COMMAND` の後に、あなたの Vite の設定を読み込んで、**もう一度**組み立てます。その時だけ、次を重ねます: JS と CSS を1つにまとめる（後から読む画面 `lazy` も入る）、画像と字を中に入れる、`base` を `/` にする。あなたのファイルは変えません。出る先は型が決めるので、`outDir` を直す必要はありません
- 組み立てた物の直下に `index.html` が無い時（Cloudflare の Vite プラグインは、画面を `client/` に出します）は、中の `client/` を1枚にします。`client/` が無い時は、浅い方から 3 段の深さまで探して、同じ深さに `index.html` のあるフォルダが 1 つだけなら、そこを使います（`node_modules` と、`.` で始まるフォルダの中は見ません。同じ深さにいくつもある時や、無い時は、失敗します。失敗の文には、見つけた候補の場所が出ます）
- `BUILD_DIR` を入れた時は、出た物をそのまま1枚にします。後から読む JS は入りません（Actions に注意が出ます）。写しの印 `VITE_SCREENS` は、`BUILD_COMMAND` に付きます

## 3. 取り込む
1. この道具を、あなたのリポジトリに入れます（「GitHub から取り込む」の画面にあるリンク）
2. 「GitHub から取り込む」で、リポジトリ → ブランチ `screens` → `app.html` を選び、場を作ります
3. 気づきを直して main に push し、`screens` ブランチが新しくなったら、その気づきを解決にする時に「GitHub の最新を取り込む」を選びます（新しい版になります）

`screens` ブランチの HTML には、組み立てに入る値（`VITE_` で始まる環境変数など）が、そのまま入ります。秘密は入れないでください。

枠は、通信を止めません。`https://…` で書いた API や CDN には、写しを開いた人の端末から、実際に送られます。本番のサーバーにつながるアプリは、写しの時だけ、見本のデータに切り替えてください（`import.meta.env.VITE_SCREENS`）。

## 4. うまく出ない時
この道具は、HTML を閉じた枠の中の `blob:` の URL で動かします。型は、その時だけ、React Router（6 以上）が読む URL と履歴、`localStorage`・`sessionStorage`・cookie を、メモリの中の物に差し替えます（開き直すと、最初に戻ります）。

アプリの中の URL の path が変わるたびに、枠の外（この道具の画面）へ知らせます。この道具は、利用者が画面を触った後に別の画面へ移ると、その画面のタブを作って、そこに電球を置けるようにします（移った先の画面のタブは、その path から、アプリを開きます）。URL を知らせない前の組み立ての版は、今までどおり、最初の画面だけです。

次の時は、白い画面になったり、一部が動かなかったりします。

| 起きる時 | 直し方 |
|---|---|
| React Router でない行き先の道具（TanStack Router、Vue Router など） | 下の直し方（その道具の hash か memory の形にする） |
| React Router 5 以前 | 下の直し方 |
| アプリが `window.location` を直に読んで、画面を分けている | その所を、行き先の道具から読むか、下の直し方に合わせる |
| `basename` があるのに、`START_URL` が合っていない | `START_URL` を合わせる |
| 通信が要る画面（API、ログイン） | `/api/…` のような、頭が `/` の行き先には届きません。写しの時だけ、見本のデータを出すようにする（`import.meta.env.VITE_SCREENS`） |
| 画像の場所を、動かしながら組み立てている（`` `/images/${id}.png` ``） | `import` して使うか、場所を丸ごと書く（`'/images/cat.png'`） |
| `public/` の画像を、頭に `/` を付けずに JS に書いている（`'cat.png'`） | `'/cat.png'` と書く |
| `indexedDB`、Web Worker、Service Worker を使う | 写しの時は使わないようにする |
| CDN の字や画像（`https://…`） | 中には入りません（Actions に注意が出ます）。必要ならアプリに入れる |

### 直し方: 写しを作る時だけ `HashRouter` にする
アプリの入り口を、次の形にします。ふだんの組み立てと開発は、変わりません。

```jsx
import { BrowserRouter, HashRouter } from 'react-router' // 6 以前は 'react-router-dom'

const Router = import.meta.env.VITE_SCREENS ? HashRouter : BrowserRouter
// <BrowserRouter> … </BrowserRouter> を、<Router> … </Router> にする
```

あわせて、`screens.yml` の `START_URL` を空（`''`）にします（URL の差し替えを入れない）。
`createBrowserRouter` を使う時は、同じように `createHashRouter` を選びます。

## 手元で試す
アプリのフォルダで `npm install` した後に、次を動かすと、HTML 1枚ができます。この道具の「HTML を選ぶ」で確かめられます。

```
node .github/screens/single-html.mjs . app.html
```
