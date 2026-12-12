import { describe, expect, it } from 'vitest'
import { MAX_NOTICE_BYTES, checkAnswer } from '../shared/notices.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「返信」の受け口（POST /api/places/:placeId/notices/:number/answers）と、決まり「「たしかに」」の受け口（…/bangs）

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#1e88e5', width: 2, points: [[10, 20], [30, 40]] }

type Env = ReturnType<typeof fakeEnv>['env']

function jsonRequest(path: string, body: unknown, name = '返信る人') {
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

describe('返信を置く（POST /api/places/:placeId/notices/:number/answers）', () => {
  it('一言だけの返信を置ける（AT-1）。返信を足した後の気づきが返り、場を読み直しても出る', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(answer(placeId, { word: '  直しました  ' }), env)
    expect(response.status).toBe(201)
    const notice = (await response.json()) as { number: number; answers: unknown[] }
    expect(notice.number).toBe(1)
    expect(notice.answers).toMatchObject([{ number: 1, versionNumber: 1, lines: [], word: '直しました', createdBy: '返信る人' }])
    expect((await readNotices(env, placeId))[0].answers).toEqual(notice.answers)
  })

  it('返信は一言だけ。線を付けた物は断り、版の番号は、気づきが出ている版になる', async () => {
    const { env, placeId } = await placeWithNotice()
    const refused = await handle(answer(placeId, { lines: [line], word: 'a' }), env)
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ error: 'bad_answer' })
    const placed = await handle(answer(placeId, { word: 'a' }), env)
    expect(((await placed.json()) as { answers: unknown[] }).answers).toMatchObject([{ versionNumber: 1, lines: [], word: 'a' }])
  })

  it('一言が無い返信は、置かれない。空白だけの一言も、無いのと同じ', async () => {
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
    await handle(answer(placeId, { word: '2つ目' }, 'Bさん'), env)
    expect((await readNotices(env, placeId))[0].answers).toMatchObject([
      { number: 1, word: '1つ目', createdBy: 'Aさん' },
      { number: 2, word: '2つ目', createdBy: 'Bさん' },
    ])
  })

  it('返信は、気づきごとに分かれる。別の気づきの番号は、また 1 から', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(jsonRequest(`/api/places/${placeId}/notices`, { lines: [line] }, '見る人'), env)
    await handle(answer(placeId, { word: '気づき 1 へ' }), env)
    await handle(answer(placeId, { word: '気づき 2 へ' }, undefined, 2), env)
    const notices = await readNotices(env, placeId)
    expect(notices[0].answers).toMatchObject([{ number: 1, word: '気づき 1 へ' }])
    expect(notices[1].answers).toMatchObject([{ number: 1, word: '気づき 2 へ' }])
  })

  it('「!」を足した時の返事にも、返信が入る', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(answer(placeId, { word: '直しました' }), env)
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

describe('置く返信を確かめる（checkAnswer）', () => {
  it('一言があれば通る。一言は前後の空白を除く。余分な物は除く', () => {
    expect(checkAnswer({ word: ' a ', extra: 1 })).toEqual({ ok: true, answer: { word: 'a' } })
    expect(checkAnswer({ lines: [], word: 'a' })).toEqual({ ok: true, answer: { word: 'a' } })
  })

  it('一言は 100 文字まで（絵文字は 1 文字と数える）', () => {
    expect(checkAnswer({ word: '😀'.repeat(100) }).ok).toBe(true)
    expect(checkAnswer({ word: '😀'.repeat(101) })).toEqual({ ok: false, error: 'word_too_long' })
  })
})

const bang = (placeId: string, name: string, number = 1, method = 'POST') =>
  new Request(`https://example.test/api/places/${placeId}/notices/${number}/bangs`, { method, headers: { 'X-Name': encodeURIComponent(name) } })

describe('「たしかに」を足す・取り消す', () => {
  it('同じ場の同じ気づきで、指定した名前の分だけ取り消す。返信も他の反応も残る', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(jsonRequest(`/api/places/${placeId}/notices`, { lines: [line], word: '別の気づき' }), env)
    await handle(answer(placeId, { word: '返信' }), env)
    await handle(bang(placeId, '見る人'), env)
    await handle(bang(placeId, '見る人', 2), env)
    await handle(bang(placeId, '別の人'), env)
    for (const again of [false, true]) {
      const removed = await handle(bang(placeId, ' 見る人 ', 1, 'DELETE'), env)
      expect(removed.status).toBe(200)
      expect(await removed.json()).toMatchObject({ again, bangs: 2, bangNames: ['別の人'], lit: true, answers: [{ word: '返信' }] })
    }
    expect(await readNotices(env, placeId)).toMatchObject([{ bangNames: ['別の人'] }, { bangNames: ['見る人'] }])
    const last = await handle(bang(placeId, '別の人', 1, 'DELETE'), env)
    expect(await last.json()).toMatchObject({ bangs: 1, bangNames: [], lit: false })
    expect(await (await handle(bang(placeId, '見る人'), env)).json()).toMatchObject({ bangs: 2, bangNames: ['見る人'], lit: true })
  })

  it('名前の不備、違う場や番号、取り下げ済みの取り消しは断り、反応も履歴も変えない', async () => {
    const { env, DB, placeId } = await placeWithNotice()
    await handle(bang(placeId, '見る人'), env)
    const remove = (name: string, id = placeId, number = 1) => handle(bang(id, name, number, 'DELETE'), env)
    expect(await (await remove(' ')).json()).toEqual({ error: 'no_name' })
    expect(await (await remove('あ'.repeat(21))).json()).toEqual({ error: 'name_too_long' })
    expect((await remove('見る人', 'missing')).status).toBe(404)
    expect((await remove('見る人', placeId, 0)).status).toBe(404)
    await handle(jsonRequest(`/api/places/${placeId}/notices/1/withdraw`, {}), env)
    expect((await remove('見る人')).status).toBe(404)
    expect(DB.rows('SELECT name FROM bangs')).toEqual([{ name: '見る人' }])
    expect(DB.rows("SELECT id FROM history WHERE kind = 'bang_removed'")).toEqual([])
  })

  it('置いた人も1回足せる。足した人の名前が返り、同じ名前の2回目は again が付いて、数は変わらない', async () => {
    const { env, placeId } = await placeWithNotice()
    const first = await handle(bang(placeId, '見る人'), env)
    expect(await first.json()).toMatchObject({ bangs: 2, bangNames: ['見る人'], again: false })
    const second = await handle(bang(placeId, '見る人'), env)
    expect(second.status).toBe(200)
    expect(await second.json()).toMatchObject({ bangs: 2, bangNames: ['見る人'], again: true })
    expect((await readNotices(env, placeId))[0]).toMatchObject({ bangs: 2, bangNames: ['見る人'] })
  })

  it('解決した気づきには、「たしかに」の追加・取り消しも返信もできない（409 と solved）。何も書かれない', async () => {
    const { env, DB, placeId } = await placeWithNotice()
    await handle(bang(placeId, '先に押した人'), env)
    const headers = { 'X-Solve': '1', 'X-Base-Version': '1' }
    const solved = await handle(
      new Request(`https://example.test/api/places/${placeId}/versions`, {
        method: 'POST',
        body: png,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'b.png', 'X-Name': 'a', ...headers },
      }),
      env,
    )
    expect(solved.status).toBe(201)
    for (const request of [bang(placeId, '後の人'), bang(placeId, '先に押した人'), bang(placeId, '先に押した人', 1, 'DELETE'), answer(placeId, { word: 'a' })]) {
      const response = await handle(request, env)
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'solved' })
    }
    expect(DB.rows('SELECT COUNT(*) AS count FROM bangs')).toEqual([{ count: 1 }])
    expect(DB.rows('SELECT COUNT(*) AS count FROM answers')).toEqual([{ count: 0 }])
  })
})

// 決まり「名前の出方」: GitHub でログインした人も、入れた名前（X-Name）が出る。GitHub の名前は使わない（AT-3）
describe('GitHub でログインした人の名前', () => {
  it('ログインの印（クッキー）が付いていても、気づきと返信の名前は、入れた名前', async () => {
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
