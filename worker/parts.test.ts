import { describe, expect, it } from 'vitest'
import type { Layout } from '../shared/layout.ts'
import type { PartsData } from '../shared/parts.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「AI に渡す」の、Worker の側（GET /api/places/:placeId/parts）。結び付いた部品を返すだけで、何も残さない

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const htmlFile = new TextEncoder().encode('<!doctype html><button>送る</button>')

type Env = ReturnType<typeof fakeEnv>['env']

const button = (y: number, text = '送る') => ({ tag: 'button', text, x: 75, y, w: 150, h: 100 })
const layoutWith = (...list: ReturnType<typeof button>[]): Layout => ({ width: 375, height: 1000, parts: list })

/** 画面のファイルを送る。layout を渡すと HTML、渡さないと画像 */
function upload(path: string, layout?: Layout, headers: Record<string, string> = {}) {
  const head = layout ? new TextEncoder().encode(JSON.stringify(layout)) : null
  const body = head ? new Uint8Array([...head, ...htmlFile]) : png
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': head ? 'text/html' : 'image/png',
      'Content-Length': String(body.byteLength),
      'X-File-Name': head ? 'a.html' : 'a.png',
      'X-Name': encodeURIComponent('作る人'),
      ...(head ? { 'X-Html-Width': 'phone', 'X-Layout-Length': String(head.byteLength) } : {}),
      ...headers,
    },
  })
}

async function makePlace(layout?: Layout) {
  const made = fakeEnv()
  const response = await handle(upload('/api/places', layout), made.env)
  expect(response.status).toBe(201)
  const { placeId } = (await response.json()) as { placeId: string }
  return { ...made, placeId }
}

/** 割合の (x, y) に電球を置く */
async function put(env: Env, placeId: string, x: number, y: number) {
  const text = JSON.stringify({ lines: [{ color: '#e53935', width: 2, points: [[x, y], [x, y]] }], word: '一言' })
  const response = await handle(
    new Request(`https://example.test/api/places/${placeId}/notices`, {
      method: 'POST',
      body: text,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': 'a' },
    }),
    env,
  )
  expect(response.status).toBe(201)
}

const read = async (env: Env, placeId: string) => (await (await handle(new Request(`https://example.test/api/places/${placeId}/parts`), env)).json()) as PartsData

/** ボタン（x 75〜225、y 100〜200。地図は 375 × 1000）の割合 */
const ratio = (y: number) => ({ tag: 'button', text: '送る', x: 20, y, width: 40, height: 10 })

describe('結び付いた部品を読む', () => {
  it('ボタンの上の気づきは、そのボタン。背景だけの気づきは null', async () => {
    const { env, placeId } = await makePlace(layoutWith(button(100)))
    await put(env, placeId, 40, 15)
    await put(env, placeId, 90, 90)
    expect(await read(env, placeId)).toEqual({ versionNumber: 1, parts: [{ number: 1, part: ratio(10) }, { number: 2, part: null }] })
  })

  it('画像の版は、部品が無い', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15)
    expect((await read(env, placeId)).parts).toEqual([{ number: 1, part: null }])
  })

  it('新しい版に付いてきた気づきは、付いてきた先の部品。解決した気づきは出ない。背景だけの気づきは、背景だけのまま', async () => {
    const { env, placeId } = await makePlace(layoutWith(button(100)))
    await put(env, placeId, 40, 15)
    await put(env, placeId, 90, 90)
    // solving は、解決にする気づきを1つ足してから、版を足すためのヘッダーを作る
    const added = await handle(upload(`/api/places/${placeId}/versions`, layoutWith(button(400), button(850, '背景の所に来た部品')), solving(env, placeId)), env)
    expect(added.status).toBe(201)
    expect(await read(env, placeId)).toEqual({ versionNumber: 2, parts: [{ number: 1, part: ratio(40) }, { number: 2, part: null }] })
  })

  it('結び付いた部品が新しい版に無い時は、次の版へ付いてくる時と同じに、その版の上の所から決める', async () => {
    const { env, placeId } = await makePlace(layoutWith(button(100)))
    await put(env, placeId, 40, 15)
    await handle(upload(`/api/places/${placeId}/versions`, layoutWith(button(100, '別のボタン')), solving(env, placeId)), env)
    expect((await read(env, placeId)).parts).toEqual([{ number: 1, part: { ...ratio(10), text: '別のボタン' } }])
  })

  it('ボタンの中の絵に置いた気づきは、絵と、囲むボタン。付いてきた先でも同じ', async () => {
    // ボタン（y は top〜top+100）の中の、小さい絵（x 135〜165、y は top+30〜top+60）
    const icon = (top: number) => ({ tag: 'svg', text: '', x: 135, y: top + 30, w: 30, h: 30 })
    const { env, placeId } = await makePlace(layoutWith(button(100), icon(100)))
    await put(env, placeId, 40, 14.5)
    expect((await read(env, placeId)).parts).toEqual([
      { number: 1, part: { tag: 'svg', text: '', x: 36, y: 13, width: 8, height: 3 }, enclosingPart: ratio(10) },
    ])
    await handle(upload(`/api/places/${placeId}/versions`, layoutWith(button(400), icon(400)), solving(env, placeId)), env)
    expect((await read(env, placeId)).parts).toEqual([
      { number: 1, part: { tag: 'svg', text: '', x: 36, y: 43, width: 8, height: 3 }, enclosingPart: ratio(40) },
    ])
  })

  it('読んでも、履歴は増えない。無い場は 404', async () => {
    const { env, placeId } = await makePlace()
    const history = async () => (await (await handle(new Request(`https://example.test/api/places/${placeId}/history`), env)).json()) as { rows: unknown[] }
    const before = (await history()).rows.length
    await read(env, placeId)
    expect((await history()).rows.length).toBe(before)
    expect((await handle(new Request('https://example.test/api/places/none/parts'), env)).status).toBe(404)
  })
})
