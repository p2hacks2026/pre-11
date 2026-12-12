// この道具自身を HTML 1枚にして動かす時だけ使う、代わりの /api/ と見本のデータ（src/live-self/、scripts/live/）が、
// ふつうの組み立て（npm run build・npm run deploy）に入っていない事の確かめ。npm run check は、先に組み立てるので、組み立てた物を調べる。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const client = fileURLToPath(new URL('../dist/client/assets/', import.meta.url))

describe('ふつうの組み立てに、見本のデータと代わりの /api/ が入っていない', () => {
  it('dist/client/assets の JS に、目印の文字が無い', { skip: !existsSync(client) && '組み立てた物が無い（npm run build の後に動く）' }, () => {
    const scripts = readdirSync(client).filter((file) => file.endsWith('.js'))
    assert.ok(scripts.length > 0)
    for (const file of scripts) {
      const code = readFileSync(join(client, file), 'utf8')
      for (const mark of ['sampleplace00001', '見本の画面', '__LIVE__', '見本の画面なので']) {
        assert.equal(code.includes(mark), false, `${file} に「${mark}」が入っている`)
      }
    }
  })
})

describe('型で、この道具自身を HTML 1枚にした時は、見本のデータと代わりの /api/ が入る', () => {
  it('入っている目印が、ふつうの組み立ての確かめと同じ文字で、外の URL は 0', { timeout: 180000 }, () => {
    const folder = mkdtempSync(join(tmpdir(), 'live-self-'))
    try {
      const out = join(folder, 'app.html')
      const script = fileURLToPath(new URL('../templates/screens/single-html.mjs', import.meta.url))
      const root = fileURLToPath(new URL('..', import.meta.url))
      const result = spawnSync(process.execPath, [script, root, out], { cwd: root, encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
      const html = readFileSync(out, 'utf8')
      for (const mark of ['sampleplace00001', '見本の画面', '__LIVE__', '見本の画面なので']) assert.equal(html.includes(mark), true, `「${mark}」が入っていない`)
      assert.equal(result.stdout.includes('外の URL'), false, result.stdout)
      // 手元の場所と、置き場所の URL が入っていない
      for (const value of [root, root.replaceAll('\\', '/'), 'workers.dev']) assert.equal(html.includes(value), false, `「${value}」が入っている`)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
