// この道具自身を HTML 1枚にして動かす時だけ使う、代わりの /api/ と見本のデータ（src/live-self/、scripts/live/）が、
// ふつうの組み立て（npm run build・npm run deploy）に入っていない事の確かめ。npm run check は、先に組み立てるので、組み立てた物を調べる。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createFakeApi } from './live/fake-api.js'
import { sampleHistory, samplePlace } from '../src/live-self/sample.ts'

it('見本でも自分の分だけ取り消せて、元の履歴と返信が残る', async () => {
  const api = createFakeApi({ place: samplePlace, history: sampleHistory })
  const base = `/api/places/${samplePlace.id}`
  const url = `${base}/notices/1`
  const headers = { 'X-Name': encodeURIComponent('試験用') }
  const bang = async (method) => (await api(`${url}/bangs`, { headers, method })).json()
  assert.equal((await api(`${url}/bangs`, { method: 'DELETE' })).status, 400)
  assert.equal((await bang('POST')).bangs, 3)
  assert.equal((await bang('DELETE')).again, false)
  assert.equal((await bang('DELETE')).again, true)
  const answer = await api(`${url}/answers`, { method: 'POST', headers, body: JSON.stringify({ word: '返信です' }) })
  assert.equal(answer.status, 201)
  const [notice] = (await (await api(base)).json()).notices
  assert.deepEqual(notice.bangNames, samplePlace.notices[0].bangNames)
  assert.equal(notice.bangs, 2)
  assert.equal(notice.lit, true)
  assert.equal(notice.answers.at(-1).word, '返信です')
  const { rows } = await (await api(`${base}/history`)).json()
  assert.deepEqual(rows.slice(0, 3).map((row) => row.kind), ['answer_placed', 'bang_removed', 'bang_added'])
  assert.deepEqual(rows.slice(3), sampleHistory)
})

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

describe('動く立ち絵（src/kurame-rig/）は、別のかたまりで、後から読む', () => {
  it('ふつうの組み立てでは、kurame.js と絵（guide-rig.webp）が、はじめの画面の JS（index-*.js）に入らず、別の JS に入っている', { skip: !existsSync(client) && '組み立てた物が無い（npm run build の後に動く）' }, () => {
    const scripts = readdirSync(client).filter((file) => file.endsWith('.js'))
    const entry = scripts.filter((file) => file.startsWith('index-'))
    const others = scripts.filter((file) => !file.startsWith('index-'))
    assert.ok(entry.length > 0)
    for (const file of entry) {
      const code = readFileSync(join(client, file), 'utf8')
      assert.equal(code.includes('guide-rig'), false, `${file} に絵 guide-rig が入っている`)
      assert.equal(code.includes('webglcontextrestored'), false, `${file} に kurame.js が入っている`)
    }
    assert.ok(others.some((file) => readFileSync(join(client, file), 'utf8').includes('webglcontextrestored')), 'kurame.js の別のかたまりが無い')
    assert.ok(others.some((file) => readFileSync(join(client, file), 'utf8').includes('guide-rig')), '絵を読む別のかたまりが無い')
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
      // 動く立ち絵（kurame.js と絵）は、HTML が大きくならないように、入れない（止まった絵のまま）
      for (const value of ['webglcontextrestored', 'guide-rig', 'data:image/webp']) assert.equal(html.includes(value), false, `「${value}」が入っている`)
      for (const value of [root, root.replaceAll('\\', '/'), 'workers.dev']) assert.equal(html.includes(value), false, `「${value}」が入っている`)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
