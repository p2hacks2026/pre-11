// 集めた中身と、Kotlin を動かす仕組み（runtime/）を、HTML 1つにまとめる（決まり「Kotlin の取り込み」）。
// 仕組みは、素の JavaScript のまま、文字として HTML に入れる。この道具のページの中では、動かさない。

import type { KotlinProject } from './project.ts'
import boot from './runtime/boot.js?raw'
import compose from './runtime/compose.js?raw'
import interp from './runtime/interp.js?raw'
import parser from './runtime/parser.js?raw'
import player from './runtime/player.js?raw'
import css from './runtime/screen.css?raw'
import stdlib from './runtime/stdlib.js?raw'

/** 後のファイルが、前のファイルの物を使うので、この順で入れる */
export const RUNTIME = [parser, interp, stdlib, compose, boot, player]

/** <script> の中に入れても、そこで切れないようにする */
const inScript = (code: string) => code.replace(/<(\/script|!--)/gi, '<\\$1')

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export function buildKotlinHtml(project: KotlinProject, title: string): string {
  // < を逃がすので、中身に </script> があっても切れない（JSON として読むと、元に戻る）
  const data = JSON.stringify(project).replace(/</g, '\\u003c')
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${css}</style>
</head>
<body>
<div id="kroot"></div>
<div id="kerror" role="alert" hidden></div>
<div id="ktoast"></div>
<script type="application/json" id="kdata">${data}</script>
${RUNTIME.map((code) => `<script>${inScript(code)}</script>`).join('\n')}
</body>
</html>
`
}
