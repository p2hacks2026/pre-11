// 角の丸みは3つだけ（決まり「見た目」。Issue #198）。数で直に書いた丸みが足されたら、ここで落ちる
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../src', import.meta.url))
// 0 は丸みなし、50% は形そのものが丸い物
const ALLOWED = new Set(['0', '50%', 'var(--round-pill)', 'var(--round-small)', 'var(--round-large)'])
// Issue #198 の「やらないこと」: 夜の街の建物と窓、測っている所の枠
const OUTSIDE = { 'night-city.module.css': ['6px', '3px'], 'solve-measure.module.css': ['4px'] }

test('角の丸みは、3つの変数だけで書く', () => {
  // kotlin/ は、取り込んだアプリを描く側の見た目で、この道具の画面ではない
  const files = readdirSync(SRC, { recursive: true }).filter((file) => file.endsWith('.css') && !/^kotlin[\\/]/.test(file))
  assert.ok(files.length > 10)
  const wrong = []
  for (const file of files) {
    const css = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const outside = OUTSIDE[file.split(/[\\/]/).at(-1)] ?? []
    for (const [, value] of css.matchAll(/border(?:-[a-z]+-[a-z]+)?-radius\s*:\s*([^;}]+)/g)) {
      for (const part of value.trim().split(/\s+/)) {
        if (!ALLOWED.has(part) && !outside.includes(part)) wrong.push(`${file}: ${value.trim()}`)
      }
    }
  }
  assert.deepEqual(wrong, [])
})
