// 動く HTML（スクリプトと CSS と絵を中に入れた HTML 1枚）を2つ作る。scripts/screens.mjs が、見本のデータを渡して動かす。
// 使い方: node scripts/live/build.mjs <見本のデータの JSON> <出す先のフォルダ>
// 別のプロセスで動かすのは、手元のサーバーと同じプロセスで組み立てると、開発用の組み立て（手元のパスが入る）になるため。
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { MAX_FILE_BYTES } from '../../shared/files.ts'

const root = fileURLToPath(new URL('../..', import.meta.url))
const [dataFile, outDir] = process.argv.slice(2)
if (!dataFile || !outDir) throw new Error('使い方: node scripts/live/build.mjs <見本のデータの JSON> <出す先のフォルダ>')
const { sample, origin, name } = JSON.parse(readFileSync(dataFile, 'utf8'))

/** Kotlin を動かす仕組み（文字として入る、大きい物）は、動く HTML では使わないので、入れない */
const withoutKotlin = {
  name: 'live-without-kotlin',
  enforce: 'pre',
  resolveId: (source) => (source.endsWith('/build-html.ts') ? '\0no-kotlin' : null),
  load: (id) => (id === '\0no-kotlin' ? "export function buildKotlinHtml() { throw new Error('not in live') }" : null),
}

const result = await build({
  root,
  configFile: false,
  logLevel: 'error',
  mode: 'production',
  plugins: [withoutKotlin, react()],
  define: {
    'process.env.NODE_ENV': '"production"',
    // 場の URL の表示。閉じた枠の中では、本当の場所が使えない
    'window.location.origin': JSON.stringify(origin),
  },
  build: {
    write: false,
    sourcemap: false,
    lib: { entry: join(root, 'scripts/live/entry.jsx'), formats: ['iife'], name: 'Live', fileName: 'live', cssFileName: 'live' },
  },
})
const output = [result].flat().flatMap((one) => one.output)
const script = output.find((one) => one.type === 'chunk' && one.isEntry).code
const css = String(output.find((one) => one.type === 'asset' && one.fileName.endsWith('.css')).source)

// HTML の中の <script> が、途中で終わらないようにする
const inline = (code) => code.replaceAll(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--')
const data = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')

// 手元のパスが、紛れ込んでいない事を確かめる
const secrets = [root, homedir()].flatMap((path) => [resolve(path), resolve(path).replaceAll('\\', '/')])

// [ファイル, 始まりの行き先, 画面が出そろった目印]
for (const [file, start, ready] of [
  ['live-home.html', '/', '[data-screen="home"]'],
  ['live-review.html', `/review/${sample.place.id}`, '[data-part="bulb-link"]'],
]) {
  const html = [
    '<!doctype html>',
    '<html lang="ja">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<title>びっくりレビュー（動く見本）</title>',
    `<style>\n${css.replaceAll(/<\/(style)/gi, '<\\/$1')}\n</style>`,
    '</head>',
    '<body>',
    '<div id="root"></div>',
    `<script>window.__LIVE__=${data({ start, ready, name, sample })}</script>`,
    `<script>\n${inline(script)}\n</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n')
  if (secrets.some((value) => html.includes(value))) throw new Error(`${file} に、手元のパスが入っています`)
  if (Buffer.byteLength(html) > MAX_FILE_BYTES) throw new Error(`${file} が、置ける大きさを超えています`)
  writeFileSync(join(outDir, file), html)
  console.log(`${file}（${Math.ceil(Buffer.byteLength(html) / 1024)}KB）`)
}
