// 集めたコードと画像と、Processing.js を、HTML 1つにまとめる（決まり「Processing の取り込み」）。
// 仕組みは、そのまま文字として HTML に入れる。この道具のページの中では、動かさない。
// 著作権の表示と、MIT の許しの文（Processing.js の LICENSE）も、HTML の中に注釈で残す。

import lib from 'processing-js/processing.min.js?raw'
import license from 'processing-js/bundle/LICENSE?raw'
import player from './runtime/player.js?raw'
import css from './runtime/page.css?raw'

/** まとめた HTML に入れる中身。images は、data フォルダからの場所ごとの、data URL */
export type ProcessingProject = { code: string; images: Record<string, string> }

/** <script> の中に入れても、そこで切れないようにする */
const inScript = (code: string) => code.replace(/<(\/script|!--)/gi, '<\\$1')

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** 注釈の中に入れても、そこで切れないようにする */
const inComment = (text: string) => text.replace(/-{2,}/g, (dashes) => dashes.split('').join(' '))

/** 最初の絵が出る前の、canvas の大きさ。コードの size(幅, 高さ) が数で書いてあれば、それ（無ければ、Processing.js の初めの大きさ） */
export function sketchSize(code: string): { width: number; height: number } | null {
  const found = /\bsize\s*\(\s*(\d{1,5})\s*,\s*(\d{1,5})\s*[,)]/.exec(code)
  return found ? { width: Number(found[1]), height: Number(found[2]) } : null
}

export function buildProcessingHtml(project: ProcessingProject, title: string): string {
  // < を逃がすので、中身に </script> があっても切れない（JSON として読むと、元に戻る）
  const data = JSON.stringify(project).replace(/</g, '\\u003c')
  const size = sketchSize(project.code)
  const canvas = size ? ` width="${size.width}" height="${size.height}"` : ''
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${css}</style>
</head>
<body>
<canvas id="pcanvas"${canvas}></canvas>
<div id="perror" role="alert" hidden></div>
<script type="application/json" id="pdata">${data}</script>
<!--
Processing.js 1.6.6 (MIT License)
${inComment(license.trim())}
-->
<script>${inScript(lib)}</script>
<script>${inScript(player)}</script>
</body>
</html>
`
}
