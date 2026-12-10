import { describe, expect, it } from 'vitest'
import { MAX_NOTICE_BYTES, checkAnswer } from '../shared/notices.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「答え」の受け口（POST /api/places/:placeId/notices/:number/answers）

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#1e88e5', width: 2, points: [[10, 20], [30, 40]] }

type Env = ReturnType<typeof fakeEnv>['env']

function jsonRequest(path: string, body: unknown, name = '答える人') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body: text,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': String(new TextEncoder().encode(text).byteLength),
      ...(name ? { 'X-Name': encodeURIComponent(name) } : {}),
    },
  })
}

/** 画像の場を作り、気づきを1つ置く */
async function placeWithNotice(): Promise<{ env: Env; DB: ReturnType<typeof fakeEnv>['DB']; placeId: string }> {
  const { env, DB } = fakeEnv()
  const created = await handle(
    new Request('https://example.test/api/places', {
      method: 'POST',
      body: png,
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent('作る人') },
    }),
    env,
  )
  const { placeId } = (await created.json()) as { placeId: string }
  await handle(jsonRequest(`/api/places/${placeId}/notices`, { lines: [{ ...line, color: '#e53935' }], word: '端が切れている' }, '見る人'), env)
  return { env, DB, placeId }
}

const answer = (placeId: string, body: unknown, name?: string, number: number | string = 1) =>
  jsonRequest(`/api/places/${placeId}/notices/${number}/answers`, body, name)
const readNotices = async (env: Env, placeId: string) =>
  ((await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as { notices: { answers: unknown[] }[] }).notices

describe('答えを置く（POST /api/places/:placeId/notices/:number/answers）', () => {
  it('一言だけの答えを置ける（AT-1）。答えを足した後の気づきが返り、場を読み直しても出る', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(answer(placeId, { word: '  直しました  ' }), env)
    expect(response.status).toBe(201)
    const notice = (await response.json()) as { number: number; answers: unknown[] }
    expect(notice.number).toBe(1)
    expect(notice.answers).toMatchObject([{ number: 1, versionNumber: 1, lines: [], word: '直しました', createdBy: '答える人' }])
    expect((await readNotices(env, placeId))[0].answers).toEqual(notice.answers)
  })

  it('線だけの答えを置ける（AT-4）。線は、気づきが出ている版に描いた物として残る', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(answer(placeId, { lines: [line], word: '' }), env)
    expect(response.status).toBe(201)
    expect(((await response.json()) as { answers: unknown[] }).answers).toMatchObject([{ number: 1, versionNumber: 1, lines: [line], word: '' }])
  })

  it('線も一言も無い答えは、置かれない（AT-2）。空白だけの一言も、無いのと同じ', async () => {
    const { env, placeId } = await placeWithNotice()
    for (const body of [{}, { lines: [], word: '' }, { lines: [], word: '   ' }]) {
      const response = await handle(answer(placeId, body), env)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'empty_answer' })
    }
    expect((await readNotices(env, placeId))[0].answers).toEqual([])
  })

  it('1つの気づきに、いくつでも置ける（AT-3）。番号は、その気づきで置いた順に 1 から', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(answer(placeId, { word: '1つ目' }, 'Aさん'), env)
    await handle(answer(placeId, { lines: [line], word: '2つ目' }, 'Bさん'), env)
    expect((await readNotices(env, placeId))[0].answers).toMatchObject([
      { number: 1, word: '1つ目', createdBy: 'Aさん' },
      { number: 2, word: '2つ目', createdBy: 'Bさん' },
    ])
  })

  it('答えは、気づきごとに分かれる。別の気づきの番号は、また 1 から', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(jsonRequest(`/api/places/${placeId}/notices`, { lines: [line] }, '見る人'), env)
    await handle(answer(placeId, { word: '気づき 1 へ' }), env)
    await handle(answer(placeId, { word: '気づき 2 へ' }, undefined, 2), env)
    const notices = await readNotices(env, placeId)
    expect(notices[0].answers).toMatchObject([{ number: 1, word: '気づき 1 へ' }])
    expect(notices[1].answers).toMatchObject([{ number: 1, word: '気づき 2 へ' }])
  })

  it('「直す!」を変えた時と、「!」を足した時の返事にも、答えが入る', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(answer(placeId, { word: '直しました' }), env)
    const light = await handle(
      new Request(`https://example.test/api/places/${placeId}/notices/1/fix`, {
        method: 'PUT',
        body: JSON.stringify({ fixed: true }),
        headers: { 'Content-Type': 'application/json', 'X-Name': encodeURIComponent('別の人') },
      }),
      env,
    )
    expect(await light.json()).toMatchObject({ fixed: true, answers: [{ word: '直しました' }] })
    const bang = await handle(
      new Request(`https://example.test/api/places/${placeId}/notices/1/bangs`, { method: 'POST', headers: { 'X-Name': encodeURIComponent('別の人') } }),
      env,
    )
    expect(await bang.json()).toMatchObject({ bangs: 2, answers: [{ word: '直しました' }] })
  })

  it('名前が無い時、形が違う時、一言が長すぎる時、無い気づきの時は、断る。書かない', async () => {
    const { env, DB, placeId } = await placeWithNotice()
    const cases: [Request, number, string][] = [
      [answer(placeId, { word: 'a' }, ''), 400, 'no_name'],
      [answer(placeId, { word: 'a' }, 'あ'.repeat(21)), 400, 'name_too_long'],
      [answer(placeId, '{'), 400, 'bad_answer'],
      [answer(placeId, 'null'), 400, 'bad_answer'],
      [answer(placeId, { lines: 'x', word: 'a' }), 400, 'bad_answer'],
      [answer(placeId, { lines: [{ ...line, color: 'red' }] }), 400, 'bad_answer'],
      [answer(placeId, { lines: [{ ...line, points: [[10, 20], [130, 40]] }] }), 400, 'bad_answer'],
      [answer(placeId, { word: 5 }), 400, 'bad_answer'],
      [answer(placeId, { word: 'あ'.repeat(101) }), 400, 'word_too_long'],
      [answer(placeId, { word: 'a' }, undefined, 2), 404, 'not_found'],
      [answer('no-such-place', { word: 'a' }), 404, 'not_found'],
      [answer(placeId, { word: 'a' }, undefined, 'abc'), 404, 'not_found'],
      [new Request(`https://example.test/api/places/${placeId}/notices/1/answers`), 404, 'not_found'],
    ]
    for (const [request, status, error] of cases) {
      const response = await handle(request, env)
      expect(response.status, error).toBe(status)
      expect(await response.json(), error).toEqual({ error })
    }
    expect(DB.rows('SELECT COUNT(*) AS count FROM answers')).toEqual([{ count: 0 }])
  })

  it('大きさが分からない送り方と、上限より大きい物は、読む前に断る', async () => {
    const { env, placeId } = await placeWithNotice()
    const unknownSize = new Request(`https://example.test/api/places/${placeId}/notices/1/answers`, {
      method: 'POST',
      body: JSON.stringify({ word: 'a' }),
      headers: { 'Content-Type': 'application/json', 'X-Name': 'a' },
    })
    expect((await handle(unknownSize, env)).status).toBe(400)
    const big = new Request(`https://example.test/api/places/${placeId}/notices/1/answers`, {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(MAX_NOTICE_BYTES + 1), 'X-Name': 'a' },
    })
    const response = await handle(big, env)
    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: 'too_large' })
  })
})

describe('置く答えを確かめる（checkAnswer）', () => {
  it('線か一言のどちらかがあれば通る。一言は前後の空白を除く。余分な物は除く', () => {
    expect(checkAnswer({ word: ' a ', extra: 1 })).toEqual({ ok: true, answer: { lines: [], word: 'a' } })
    expect(checkAnswer({ lines: [{ ...line, extra: 1 }] })).toEqual({ ok: true, answer: { lines: [line], word: '' } })
  })

  it('一言は 100 文字まで（絵文字は 1 文字と数える）', () => {
    expect(checkAnswer({ word: '😀'.repeat(100) }).ok).toBe(true)
    expect(checkAnswer({ word: '😀'.repeat(101) })).toEqual({ ok: false, error: 'word_too_long' })
  })
})

// 決まり「名前の出方」: GitHub でログインした人も、入れた名前（X-Name）が出る。GitHub の名前は使わない（AT-3）
describe('GitHub でログインした人の名前', () => {
  it('ログインの印（クッキー）が付いていても、気づきと答えの名前は、入れた名前', async () => {
    const { env, placeId } = await placeWithNotice()
    const withLogin = (request: Request) => {
      const headers = new Headers(request.headers)
      headers.set('Cookie', 'github_login=some-login-token')
      return new Request(request, { headers })
    }
    await handle(withLogin(jsonRequest(`/api/places/${placeId}/notices`, { lines: [line], word: '' }, 'ログインした人が入れた名前')), env)
    await handle(withLogin(jsonRequest(`/api/places/${placeId}/notices/2/answers`, { lines: [], word: '直しました' }, 'ログインした人が入れた名前')), env)
    const place = (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as {
      notices: { number: number; createdBy: string; answers: { createdBy: string }[] }[]
    }
    const second = place.notices.find((one) => one.number === 2)
    expect(second?.createdBy).toBe('ログインした人が入れた名前')
    expect(second?.answers.map((answer) => answer.createdBy)).toEqual(['ログインした人が入れた名前'])
  })
})
