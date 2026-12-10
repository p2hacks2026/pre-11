import { describe, expect, it } from 'vitest'
import type { Layout } from '../shared/layout.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「気づきが付いてくる」の、Worker の側。
// 版を足した時に、それまでのいちばん新しい版の気づきが、新しい版に付いてくるか（付いてきた先と一緒に、表に入る）

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const htmlFile = new TextEncoder().encode('<!doctype html><button>送る</button>')

type Env = ReturnType<typeof fakeEnv>['env']
type Appearance = { versionNumber: number; move: { sx: number; sy: number; tx: number; ty: number } }
type NoticeData = { number: number; word: string; fixed: boolean; appearances: Appearance[]; answers: { versionNumber: number }[] }

/** 画面のファイルを送る。layout を渡すと、本文の頭に部品の地図を付ける（HTML の時） */
function upload(path: string, file: Uint8Array, options: { layout?: Layout | string; type?: string; headers?: Record<string, string> } = {}) {
  const type = options.type ?? 'image/png'
  const head = options.layout === undefined ? null : new TextEncoder().encode(typeof options.layout === 'string' ? options.layout : JSON.stringify(options.layout))
  const body = head ? new Uint8Array([...head, ...file]) : file
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body,
    headers: {
      'Content-Type': type,
      'Content-Length': String(body.byteLength),
      'X-File-Name': encodeURIComponent(type === 'text/html' ? '画面.html' : '画面.png'),
      'X-Name': encodeURIComponent('作る人'),
      ...(type === 'text/html' ? { 'X-Html-Width': 'phone' } : {}),
      ...(head ? { 'X-Layout-Length': String(head.byteLength) } : {}),
      ...options.headers,
    },
  })
}

function json(path: string, body: unknown, method = 'POST') {
  const text = JSON.stringify(body)
  return new Request(`https://example.test${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') },
  })
}

const button = (y: number, text = '送る') => ({ tag: 'button', text, x: 100, y, w: 80, h: 40 })
const layoutWith = (...parts: ReturnType<typeof button>[]): Layout => ({ width: 375, height: 1000, parts })

/** ボタンを丸で囲む線（割合）。ボタンは x 100〜180、y は top〜top+40。地図は 375 × 1000 */
const circleAt = (top: number) => [
  {
    color: '#e53935',
    width: 2,
    points: [
      [(95 / 375) * 100, ((top - 5) / 1000) * 100],
      [(185 / 375) * 100, ((top - 5) / 1000) * 100],
      [(185 / 375) * 100, ((top + 45) / 1000) * 100],
      [(95 / 375) * 100, ((top + 45) / 1000) * 100],
    ],
  },
]

async function htmlPlace(layout: Layout) {
  const made = fakeEnv()
  const response = await handle(upload('/api/places', htmlFile, { type: 'text/html', layout }), made.env)
  expect(response.status).toBe(201)
  const { placeId } = (await response.json()) as { placeId: string }
  return { ...made, placeId }
}

/** 場の気づき。版を足すために入れた「解決にする気づき」（solving）は除く */
const notices = async (env: Env, placeId: string) =>
  ((await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as { notices: NoticeData[] }).notices.filter(
    (notice) => notice.word !== '解決にする気づき',
  )
const addHtml = (env: Env, placeId: string, layout?: Layout) =>
  handle(upload(`/api/places/${placeId}/versions`, htmlFile, { type: 'text/html', layout, headers: solving(env, placeId) }), env)

describe('版を足した時に、気づきが付いてくる', () => {
  it('HTML の版で、ボタンに置いた気づきは、ボタンが動いた先に付いてくる（AT-1、AT-10）', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    expect((await addHtml(env, placeId, layoutWith(button(400)))).status).toBe(201)
    const [notice] = await notices(env, placeId)
    expect(notice.appearances).toHaveLength(2)
    expect(notice.appearances[0]).toEqual({ versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } })
    expect(notice.appearances[1].versionNumber).toBe(2)
    // 300 px 下へ（地図の高さ 1000 px の 30%）
    expect(notice.appearances[1].move.tx).toBeCloseTo(0, 9)
    expect(notice.appearances[1].move.ty).toBeCloseTo(30, 9)
  })

  it('気づきを置いた部品を消した HTML では、前と同じ割合の所に出る', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith())
    expect((await notices(env, placeId))[0].appearances[1]).toEqual({ versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 0 } })
  })

  it('部品の文字が変わった時は、別の部品なので動かさず、前と同じ割合の所に出る', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith(button(400, '別のボタン')))
    expect((await notices(env, placeId))[0].appearances[1]).toEqual({ versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 0 } })
  })

  it('解決した気づきは、その版にも、後の版にも出ない', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    const solve = { 'X-Solve': '1', 'X-Base-Version': '1' }
    expect((await handle(upload(`/api/places/${placeId}/versions`, htmlFile, { type: 'text/html', layout: layoutWith(button(100)), headers: solve }), env)).status).toBe(201)
    await addHtml(env, placeId, layoutWith(button(100)))
    expect((await notices(env, placeId))[0].appearances.map((one) => one.versionNumber)).toEqual([1])
  })

  it('6版で付いてこなかった気づき（前の版にしか出ていない物）も、解決していなければ、新しい版に付いてくる', async () => {
    const { env, DB, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith(button(400)))
    // 版 2 に付いてこなかった形にする
    DB.run('DELETE FROM notice_versions')
    await addHtml(env, placeId, layoutWith(button(400)))
    expect((await notices(env, placeId))[0].appearances.map((one) => one.versionNumber)).toEqual([1, 3])
  })

  it('画像の版では、割合が同じ所に付いてくる（AT-4、AT-12）', async () => {
    const made = fakeEnv()
    const { placeId } = (await (await handle(upload('/api/places', png), made.env)).json()) as { placeId: string }
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), made.env)
    await handle(upload(`/api/places/${placeId}/versions`, png, { headers: solving(made.env, placeId) }), made.env)
    expect((await notices(made.env, placeId))[0].appearances[1]).toEqual({ versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 0 } })
  })

  it('直した画面を2回足すと、付いてきた先から、また付いてくる。気づきは1つのまま（AT-6）', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith(button(400)))
    await addHtml(env, placeId, { width: 375, height: 2000, parts: [button(900)] })
    const list = await notices(env, placeId)
    expect(list).toHaveLength(1)
    const third = list[0].appearances[2]
    expect(third.versionNumber).toBe(3)
    // 置いた版の割合 y → 版 3 の割合: 高さ 1000 → 2000 なので sy は 0.5、ボタンは 800 px 下（2000 の 40%）
    expect(third.move.sy).toBeCloseTo(0.5, 9)
    expect(third.move.ty).toBeCloseTo(40, 9)
  })

  it('部品の地図が無い HTML の版（測れなかった版）との間は、割合が同じ所に付いてくる', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId)
    expect((await notices(env, placeId))[0].appearances[1]).toEqual({ versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 0 } })
  })

  it('答えは、その気づきが出ている、いちばん新しい版に描いた物として置く。古い版を描いた版として送ると、断る', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith(button(400)))
    const answer = { lines: circleAt(400), word: '' }
    const stale = await handle(json(`/api/places/${placeId}/notices/1/answers`, { ...answer, versionNumber: 1 }), env)
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ error: 'stale_version' })
    const placed = await handle(json(`/api/places/${placeId}/notices/1/answers`, { ...answer, versionNumber: 2 }), env)
    expect(placed.status).toBe(201)
    expect(((await placed.json()) as NoticeData).answers).toMatchObject([{ versionNumber: 2 }])
  })
})

describe('部品の地図の受け取り（本文の頭、X-Layout-Length）', () => {
  it('地図を付けて送ると、版のファイルは、地図を除いた物になる。地図は、版の表に入る', async () => {
    const { env, DB, placeId } = await htmlPlace(layoutWith(button(100)))
    const file = await handle(new Request(`https://example.test/api/places/${placeId}/versions/1/file`), env)
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(htmlFile)
    expect(DB.rows('SELECT size, layout FROM versions')).toEqual([{ size: htmlFile.byteLength, layout: JSON.stringify(layoutWith(button(100))) }])
  })

  it('地図の形が違う時、長さが合わない時、画像に付けた時、幅が出る幅と違う時は、断る（版はできない）', async () => {
    const { env, DB, placeId } = await htmlPlace(layoutWith(button(100)))
    const path = `/api/places/${placeId}/versions`
    const solve = solving(env, placeId)
    const cases: Request[] = [
      upload(path, htmlFile, { type: 'text/html', layout: '{', headers: solve }),
      upload(path, htmlFile, { type: 'text/html', layout: JSON.stringify({ width: 375, height: 1000, parts: [{ tag: 'Bad', text: '', x: 0, y: 0, w: 1, h: 1 }] }), headers: solve }),
      upload(path, htmlFile, { type: 'text/html', layout: { width: 1280, height: 1000, parts: [] }, headers: solve }),
      upload(path, png, { layout: layoutWith(), headers: solve }),
      upload(path, htmlFile, { type: 'text/html', headers: { ...solve, 'X-Layout-Length': '0' } }),
      upload(path, htmlFile, { type: 'text/html', headers: { ...solve, 'X-Layout-Length': 'abc' } }),
      upload(path, htmlFile, { type: 'text/html', headers: { ...solve, 'X-Layout-Length': String(htmlFile.byteLength) } }),
    ]
    for (const [index, request] of cases.entries()) {
      const response = await handle(request, env)
      expect(response.status, `場合 ${index}`).toBe(400)
      expect(await response.json(), `場合 ${index}`).toEqual({ error: 'bad_layout' })
    }
    expect(DB.rows('SELECT COUNT(*) AS count FROM versions')).toEqual([{ count: 1 }])
  })
})

describe('版を足している間に、ほかの人が気づきを変えた時（点検の指摘で足した）', () => {
  it('決めた後、表に入れる前に、ほかの人が気づきを置いても、その気づきも付いてくる（決め直す）', async () => {
    const { env, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    const batch = env.DB.batch.bind(env.DB)
    let first = true
    env.DB.batch = (async (statements: D1PreparedStatement[]) => {
      if (first) {
        first = false
        // 付いてくる気づきを決めた後、表に入れる前に、もう1つ気づきが置かれる
        expect((await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100), versionNumber: 1 }), env)).status).toBe(201)
      }
      return batch(statements)
    }) as typeof env.DB.batch
    expect((await addHtml(env, placeId, layoutWith(button(400)))).status).toBe(201)
    const list = await notices(env, placeId)
    expect(list.map((notice) => notice.appearances.map((one) => one.versionNumber))).toEqual([
      [1, 2],
      [1, 2],
    ])
  })

  it('決めた後に、ほかの人が先に解決にした時は、版を足さず、409 と stale_version。置いたファイルも残さない', async () => {
    const { env, DB, FILES, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    const batch = env.DB.batch.bind(env.DB)
    let first = true
    env.DB.batch = (async (statements: D1PreparedStatement[]) => {
      if (first) {
        first = false
        expect((await addHtml(env, placeId, layoutWith(button(400)))).status).toBe(201)
      }
      return batch(statements)
    }) as typeof env.DB.batch
    const response = await handle(
      upload(`/api/places/${placeId}/versions`, htmlFile, { type: 'text/html', layout: layoutWith(button(400)), headers: { 'X-Solve': '1', 'X-Base-Version': '1' } }),
      env,
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'stale_version' })
    expect(DB.rows('SELECT number FROM versions')).toEqual([{ number: 1 }, { number: 2 }])
    expect(FILES.files.size).toBe(2)
    expect((await notices(env, placeId))[0].fixed).toBe(false)
  })

  it('付いてきた先の部品は、次の版でも、そのまま結び付く（表に持つ）', async () => {
    const { env, DB, placeId } = await htmlPlace(layoutWith(button(100)))
    await handle(json(`/api/places/${placeId}/notices`, { lines: circleAt(100) }), env)
    await addHtml(env, placeId, layoutWith(button(400)))
    expect(DB.rows('SELECT anchor FROM notice_versions')).toEqual([{ anchor: JSON.stringify(button(400)) }])
  })
})
