<!-- claude review（sonnet、背景なしの第三者）2026-12-10。Codex が使用量の上限で使えなかったため -->

# 1回目

全体のまとめ: GitHub から取り込む道（ブランチ・ファイル一覧・中身・出どころの記録）の追加です。外から来る値（repo・branch・path）は形を確かめ、encodeURIComponent してから GitHub の URL に入れています。URL の書き換えや秘密の漏れの致命的な穴は見つかりませんでした。上限の抜けと、出どころの確かめの弱さが残っています。

[P2] 中身の大きさの上限が、Content-Length がある時しか効かない
- worker/github-files.ts の `readFile`（`Number(raw.headers.get('Content-Length') ?? '')`）。
- `Content-Length` が無い応答（chunked など）では、`Number('')` が 0 になり `size > MAX_FILE_BYTES` を通り抜けます。上限なしで `raw.body` を端末へ流します。端末側の `fetchGithubFile` も `await response.blob()` で全部読んでから大きさを確かめるので、大きなファイルでメモリを食います。
- 対策: 応答を流しながら `MAX_FILE_BYTES` を数えて打ち切る。または、先に `contents` の JSON（`size`）で大きさを確かめる。
- 同じ箇所で、`path` が `foo.html` という名前のディレクトリやシンボリックリンクの時、GitHub は JSON の一覧を返します。これも「ファイル」として流れ、端末側で種類違いにならずに HTML として送られます。`checkSource` は `type !== 'file'` を見ていますが、`readFile` は見ていません。

[P3] 出どころの確かめが、大きさの一致だけ
- worker/github-files.ts の `checkSource`（`info.size !== upload.size`）。
- 送られた本文と GitHub の中身が同じかは見ていません。ログインした人が見られるファイルなら、同じ大きさの別の中身を送っても、そのファイルの出どころと sha が版に残ります。「最新を取り込む」で中身が変わったかを sha で判断するなら、偽の出どころのまま食い違いが起きます。
- 対策: 本文を git blob sha1 で計算して `info.sha` と比べる。または、Worker 自身が GitHub から読み直して保存する。

[P3] GitHub の 403・429（レート制限、権限不足）が 500 `failed` になる
- worker/github-api.ts の `call` と worker/github-files.ts の `refuseGithub`。
- 401 と 404 以外は汎用の Error になり、画面には「場を作れませんでした」と出ます。リトライしてよいのか、権限の問題なのか、人に分かりません。レート制限の時は `retry` できる理由の語（例: `github_busy`）を返すほうがよいです。
- `checkSource` は `createPlace` の中で呼ばれるので、GitHub が一時的に落ちると、場の作成そのものが 500 で落ちます。

[P3] `addVersion`（直した画面を足す）が `X-Github-*` を黙って無視する
- worker/places.ts の `addVersion`。
- `versionValues(upload, key, now, layout)` を source なしで呼んでいます。`uploadHeaders` は共通なので、画面側が将来 github を添えても、出どころなしの版になります。意図どおりなら問題ありません。

[P3] テストが見ていない分かれ道
- `readFile` で `Content-Length` が無い応答（上の P2）。
- `readFile` で応答がディレクトリの一覧（JSON）の時。
- `checkSource` で、同じ大きさ・別の中身の時（現状は通る）。
- GitHub が 403・500 を返した時の `refuseGithub` の挙動（`createPlace` 全体が 500 になるか）。

## 採否
- [P2] 上限とフォルダ → 直した（先に JSON でファイルか・大きさを確かめ、流れも確かめた大きさで打ち切る）
- [P3] 大きさだけの照らし合わせ → 直した（中身の git の印を R2 へ流しながら測り、GitHub の sha と照らし合わせる）
- [P3] 403・429 → 直さない（押し直せば足りる。理由の語は、困った時に足す）
- [P3] 版を足す道 → 意図どおり（最新を取り込む Issue で使う）
- [P3] テストの抜け → 上の直しと一緒に足した

# 2回目（直した後の再点検）

全体: 致命・要修正の指摘はありません。出どころの形の確認、ログインした人のトークンでの読み取り、版に入れる前の sha 照らし合わせは、おおむね筋が通っています。テストは読んだだけで、動かしていません。

[P3] 一覧が全部でないことを、画面が伝えない
- src/api/github.ts の fetchGithubFiles は、Worker が返す truncated を捨てています。worker/github-files.ts の listFiles は、とても大きいリポジトリで truncated: true を返します。
- その場合、一覧に無いファイルがあっても、画面は何も言わずに NO_FILES や短い一覧を出します。利用者は「ファイルが無い」と受け取ります。

[P3] 出どころの確認後に失敗すると、R2 に置いたファイルが残る場合がある
- worker/places.ts の createPlace は、putUpload で R2 に置いた後に matching を待ちます。その後の D1 batch が例外で落ちた時に、ファイルを消す処理があるかを確かめてください。差分の範囲では見つかりませんでした。
- matchSource は catch で false にするので、matching 自体が例外になる経路はありません。

[P3] 出どころを送らない道が、版を足す受け口に残っている
- worker/places.ts の addVersion は X-Github-* を読まず、versionValues に source を渡しません。今の画面からは送られないので、今は問題ありません。後で GitHub から版を足す時は、checkSource と matchSource を同じ流れで入れ忘れないこと。

テストが見ていない分かれ道:
- blobShaOfStream の DigestStream を使う道（Workers 側）は、テストが Node で動くため通りません。
- limitBytes で流れが途中で打ち切られた時に、端末側では汎用の「場を作れませんでした」になる点も確かめられていません。

## 採否
- truncated → 直さない（GitHub が全部を返さないのは、とても大きいリポジトリだけ。困った時に一言足す）
- R2 に残る → 指摘の所は、前からある catch で消している（D1 が落ちた時は `env.FILES.delete(key)`）。直す所なし
- 版を足す道 → 最新を取り込む Issue で、checkSource と matchSource を入れる
- DigestStream の道 → テストでは通らないので、使い捨ての Worker で、Workers の上で動かして確かめた（git hash-object と同じ印、20MB を流しながら測れる）
- 打ち切り時の文 → 直さない（押し直せば足りる）
