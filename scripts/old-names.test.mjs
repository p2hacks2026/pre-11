// 決まり「道具の名前」「案内役」: 画面・コード・文書に、前の名前（びっくりレビュー、クラメちゃん）が戻らないように見張る。
// 仕様書と、その攻撃・点検の記録、過去の点検の記録（docs/spec*、docs/reviews）と、適用済みの migrations は、見ない。
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const skipDirs = new Set(['node_modules', 'dist', '.git', '.wrangler', '.claude', 'docs', 'migrations', 'design', '__snapshots__', 'testdata'])
const textExt = /\.(ts|tsx|js|mjs|json|css|html|md|jsonc|sql|yml|yaml)$/
const oldNames = /びっくりレビュー|クラメ/

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* walk(path)
    else if (textExt.test(name)) yield path
  }
}

test('前の名前（びっくりレビュー・クラメちゃん）が、コードと文書に残っていない', () => {
  const found = []
  for (const path of walk(root)) {
    // この見張りの、探す言葉そのものは除く
    if (path.endsWith('old-names.test.mjs')) continue
    const text = readFileSync(path, 'utf8')
    if (oldNames.test(text)) found.push(relative(root, path))
  }
  assert.deepEqual(found, [])
})
