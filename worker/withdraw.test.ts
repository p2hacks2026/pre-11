import { describe, expect, it } from 'vitest'
import { handle } from './index.ts'
import { openPartsOn } from './parts.ts'
import { readMaterial } from './suggestions.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「取り下げる」の受け口: カードの「取り下げる」で、置いた気づきを、解決にせずにレビューの場から無くす。

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])
const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2])
const line = { color: '#e53935', width: 2, points: [[10, 20], [10, 20]] }
// 確かめに使う知らせ先は、形だけの物（本物の知らせ先は、リポジトリに書かない）
const webhook = 'https://discord.com/api/webhooks/123456789/test-token_ABC'

const upload = (path: string, body: Uint8Array, name: string, headers: Record<string, string> = {}) =>
  new Request(`https://example.test${path}`, {
    method: 'POST',
    body: body as BodyInit,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(body.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent(name), ...headers },
  })
const send = (method: string, path: string, body: unknown, name: string) => {
  const text = JSON.stringify(body)
  return new Request(`https://example.test${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}

type Read = { notices: { number: number; word: string }[]; tabs: { open: number }[] }

/** 気づきを 3 つ置いた場（置いた人は「置く人」） */
async function newPlace(headers: Record<string, string> = {}) {
  const fake = fakeEnv()
  const response = await handle(upload('/api/places', png, '作る人', headers), fake.env)
  const { placeId } = (await response.json()) as { placeId: string }
  const base = `/api/places/${placeId}`
  for (const word of ['一つ目', '二つ目', '三つ目']) {
    expect((await handle(send('POST', `${base}/notices`, { lines: [line], word }, '置く人'), fake.env)).status).toBe(201)
  }
  const read = async () => (await (await handle(new Request(`https://example.test${base}`), fake.env)).json()) as Read
  const withdraw = (number: number, name = '取り下げる人') => handle(new Request(`https://example.test${base}/notices/${number}/withdraw`, { method: 'POST', headers: { 'X-Name': encodeURIComponent(name) } }), fake.env)
  const history = async () =>
    ((await (await handle(new Request(`https://example.test${base}/history`), fake.env)).json()) as { rows: { kind: string; noticeNumber: number | null; createdBy: string }[] }).rows
  return { ...fake, placeId, base, read, withdraw, history }
}

describe('気づきを取り下げる（POST /api/places/:placeId/notices/:number/withdraw）', () => {
  it('取り下げた気づきは、場を読む受け口から無くなる。ほかの気づきは、そのまま', async () => {
    const { read, withdraw } = await newPlace()
    const response = await withdraw(2)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ number: 2 })
    expect((await read()).notices.map((notice) => [notice.number, notice.word])).toEqual([[1, '一つ目'], [3, '三つ目']])
  })

  it('置いた人と別の名前の人も、取り下げられる', async () => {
    const { read, withdraw } = await newPlace()
    expect((await withdraw(1, '全然別の人')).status).toBe(200)
    expect((await read()).notices.map((notice) => notice.number)).toEqual([2, 3])
  })

  it('取り下げた気づきの番号は、次に置く気づきに使い回さない', async () => {
    const { env, base, read, withdraw } = await newPlace()
    await withdraw(3)
    const placed = await handle(send('POST', `${base}/notices`, { lines: [line], word: '次' }, '置く人'), env)
    expect(((await placed.json()) as { number: number }).number).toBe(4)
    expect((await read()).notices.map((notice) => notice.number)).toEqual([1, 2, 4])
  })

  it('変更の履歴に、取り下げた人の名前と気づきの番号で「取り下げた」が残る。同じ気づきを、もう一度取り下げても、行は増えない', async () => {
    const { withdraw, history } = await newPlace()
    await withdraw(2, '取り下げる人')
    expect((await withdraw(2)).status).toBe(404)
    const rows = (await history()).filter((row) => row.kind === 'notice_withdrawn').map(({ kind, noticeNumber, createdBy }) => ({ kind, noticeNumber, createdBy }))
    expect(rows).toEqual([{ kind: 'notice_withdrawn', noticeNumber: 2, createdBy: '取り下げる人' }])
  })

  it('Discord には知らせない', async () => {
    const calls: string[] = []
    const real = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return new Response(null, { status: 204 })
    }) as typeof fetch
    try {
      const { withdraw } = await newPlace({ 'X-Discord-Webhook': encodeURIComponent(webhook) })
      const before = calls.length
      expect((await withdraw(1)).status).toBe(200)
      expect(calls.length).toBe(before)
    } finally {
      globalThis.fetch = real
    }
  })

  it('解決した気づきは、取り下げられない（409 と solved）。無い気づきと、取り下げた気づきは、404 と not_found', async () => {
    const { base, env, read, withdraw } = await newPlace()
    expect((await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '1', 'X-Base-Version': '1' }), env)).status).toBe(201)
    const solved = await withdraw(1)
    expect(solved.status).toBe(409)
    expect(await solved.json()).toEqual({ error: 'solved' })
    expect((await read()).notices.map((notice) => notice.number)).toEqual([1, 2, 3])
    expect((await withdraw(9)).status).toBe(404)
    await withdraw(2)
    expect((await withdraw(2)).status).toBe(404)
  })

  it('名前が無い時は、400 と no_name。GET などは、受けない', async () => {
    const { env, base } = await newPlace()
    const noName = await handle(new Request(`https://example.test${base}/notices/1/withdraw`, { method: 'POST' }), env)
    expect(noName.status).toBe(400)
    expect(await noName.json()).toEqual({ error: 'no_name' })
    expect((await handle(new Request(`https://example.test${base}/notices/1/withdraw`), env)).status).toBe(404)
  })

  it('取り下げた気づきには、「たしかに」・返信・ミニメモ・「取り組む」が付かない（404）', async () => {
    const { env, base, withdraw } = await newPlace()
    await withdraw(1)
    const line2 = { color: '#e53935', width: 2, points: [[1, 2], [3, 4]] }
    for (const [method, leaf, body] of [
      ['POST', 'bangs', undefined],
      ['POST', 'answers', { word: '返信' }],
      ['POST', 'memo', { lines: [line2] }],
      ['PUT', 'work', { working: true }],
    ] as const) {
      const request = body ? send(method, `${base}/notices/1/${leaf}`, body, '誰か') : new Request(`https://example.test${base}/notices/1/${leaf}`, { method, headers: { 'X-Name': encodeURIComponent('誰か') } })
      expect((await handle(request, env)).status, leaf).toBe(404)
    }
  })

  it('選んでいる間に取り下げられた気づきを「解決にする」に送ると、読み直しを促す 409（stale_version）。元から無い番号は、400 と bad_solve', async () => {
    const { env, base, withdraw } = await newPlace()
    await withdraw(2)
    const response = await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '1,2', 'X-Base-Version': '1' }), env)
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'stale_version' })
    expect((await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '9', 'X-Base-Version': '1' }), env)).status).toBe(400)
  })

  it('取り下げた気づきは、数（前に入った場の数・タブの数）に数えない。灯った明かりの数も変わらない', async () => {
    const { env, base, placeId, read, withdraw } = await newPlace()
    await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '3', 'X-Base-Version': '1' }), env)
    const counts = async () =>
      ((await (await handle(send('POST', '/api/places/counts', { placeIds: [placeId] }, '誰か'), env)).json()) as { places: { open: number; lit: number }[] }).places[0]
    expect(await counts()).toEqual({ placeId, open: 2, lit: 1 })
    await withdraw(1)
    expect(await counts()).toEqual({ placeId, open: 1, lit: 1 })
    expect((await read()).tabs[0].open).toBe(1)
  })

  it('取り下げた気づきは、新しい版に付いてこない。「解決する気づき」にも選べない', async () => {
    const { env, base, placeId, withdraw } = await newPlace()
    await withdraw(2)
    // 取り下げた気づきは、解決にできない（古い画面から選んだ時は、読み直しを促す 409）
    expect((await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '2', 'X-Base-Version': '1' }), env)).status).toBe(409)
    expect((await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '1', 'X-Base-Version': '1' }), env)).status).toBe(201)
    const followed = (await env.DB.prepare('SELECT notice_number FROM notice_versions WHERE place_id = ? ORDER BY notice_number').bind(placeId).all<{ notice_number: number }>()).results
    expect(followed.map((row) => row.notice_number)).toEqual([3])
  })

  it('取り下げた気づきは、「AI に渡す」の部品と、クラメちゃんの提案の材料に出ない', async () => {
    const { env, placeId, withdraw } = await newPlace()
    await withdraw(2)
    const parts = await handle(new Request(`https://example.test/api/places/${placeId}/parts`), env)
    expect(((await parts.json()) as { parts: { number: number }[] }).parts.map((part) => part.number)).toEqual([1, 3])
    const open = await openPartsOn(env, placeId)
    expect(open?.items.map((item) => item.number)).toEqual([1, 3])
    // クラメちゃんの提案の材料にも出ない
    const material = await readMaterial(env, placeId)
    if (typeof material === 'string') throw new Error(material)
    expect(material.notices.map((notice) => [notice.number, notice.word])).toEqual([[1, '一つ目'], [3, '三つ目']])
  })
})
