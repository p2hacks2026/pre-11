import { describe, expect, it } from 'vitest'
import { FRAME_MESSAGE } from '../shared/frame.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「リンクで移る」: HTML のスクリプトが移った先。移った先の URL を、枠の外へ知らせる小さなページ。

describe('スクリプトが移った先（GET /api/frame-move/…）', () => {
  it('どの場所でも、同じ小さなページを、閉じた所（sandbox）で動く形で返す', async () => {
    const { env } = fakeEnv()
    const bodies: string[] = []
    for (const path of ['b.html', '_/_/_/_/_/_/_/_/pages/b.html?id=1', '%3Cscript%3E.html']) {
      const response = await handle(new Request(`https://example.test/api/frame-move/${path}`), env)
      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
      expect(response.headers.get('Content-Security-Policy')).toBe("sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'")
      bodies.push(await response.text())
    }
    // URL の中身を、ページに書き込まない
    expect(new Set(bodies).size).toBe(1)
    expect(bodies[0]).toContain(`kind:'${FRAME_MESSAGE}',moved:location.href`)
    expect(bodies[0]).not.toContain('script%3E')
  })

  it('GET でない時は、404', async () => {
    const { env } = fakeEnv()
    const response = await handle(new Request('https://example.test/api/frame-move/b.html', { method: 'POST' }), env)
    expect(response.status).toBe(404)
  })
})
