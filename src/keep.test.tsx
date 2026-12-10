import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place } from './api/places.ts'
import App from './App.tsx'
import { DetailView } from './pages/DetailPage.tsx'
import { HistoryView } from './pages/HistoryPage.tsx'
import { ReviewView } from './pages/ReviewPage.tsx'

// 決まり「残る」。置いた物（気づき、答え、一言、版）を消す操作は、どの画面にも置かない。
// 明かりを点けた気づきも、線と印は、レビューの場に出たまま。

const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] as [number, number][] }
const answer = { number: 1, versionNumber: 1, lines: [line], word: '直しました', createdAt: '2026-12-09T01:00:00.000Z', createdBy: '作る人' }
const notice = (number: number, lit: boolean) => ({
  number,
  versionNumber: 1,
  lines: [line],
  word: `一言 ${number}`,
  createdAt: '2026-12-09T00:30:00.000Z',
  createdBy: '見る人',
  lit,
  bangs: 1,
  answers: [answer],
})
const place: Place = {
  id: 'abc123',
  createdAt: '2026-12-09T00:00:00.000Z',
  createdBy: '作る人',
  password: 'ab12cd34',
  versions: [
    { number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-09T00:00:00.000Z', createdBy: '作る人' },
    { number: 2, kind: 'image', fileName: '画面 2.png', fileUrl: '/api/places/abc123/versions/2/file', createdAt: '2026-12-09T02:00:00.000Z', createdBy: '作る人' },
  ],
  notices: [notice(1, false), notice(2, true)],
}
const inRouter = (path: string, element: React.ReactNode) => renderToString(<StaticRouter location={path}>{element}</StaticRouter>)

/** 全部の画面（見本の形と、場を読んだ形） */
const screens: Record<string, string> = {
  ...Object.fromEntries(
    ['/', '/name', '/new', '/github', '/help', '/review/abc123', '/review/abc123/detail/1', '/review/abc123/history'].map((path) => [path, inRouter(path, <App />)]),
  ),
  'レビューの場（読んだ場）': inRouter('/review/abc123', <ReviewView placeId="abc123" place={place} loading={false} />),
  '気づきの詳細（明かりが消えた気づき）': inRouter('/review/abc123/detail/1', <DetailView placeId="abc123" noticeId="1" place={place} loading={false} />),
  '気づきの詳細（明かりが点いた気づき）': inRouter('/review/abc123/detail/2', <DetailView placeId="abc123" noticeId="2" place={place} loading={false} />),
  '変更の履歴（読んだ行）': inRouter(
    '/review/abc123/history',
    <HistoryView placeId="abc123" rows={[{ id: 1, kind: 'notice_placed', noticeNumber: 1, versionNumber: null, createdAt: '2026-12-09T00:30:00.000Z', createdBy: '見る人' }]} loading={false} />,
  ),
}

/** 押せる物（ボタンとリンク）の文字。中のタグは除く */
function controlsOf(html: string): string[] {
  return [...html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => match[2].replace(/<[^>]*>/g, '').replace(/<!-- -->/g, '').trim())
}

describe('決まり「残る」', () => {
  it('置いた気づき、答え、一言、足した版を消す操作が、どの画面にも無い（明かりを消すは、置いた物を消さない）', () => {
    for (const [name, html] of Object.entries(screens)) {
      const controls = controlsOf(html)
      expect(controls.length, name).toBeGreaterThan(0)
      for (const text of controls) {
        if (text === '明かりを消す') continue
        expect(text, `${name}: ${text}`).not.toMatch(/消す|消去|削除|取り消|捨てる|delete|remove|clear/i)
      }
    }
    // 明かりを消すは、明かりが点いた気づきの詳細にだけ出る
    expect(controlsOf(screens['気づきの詳細（明かりが点いた気づき）'])).toContain('明かりを消す')
  })

  it('明かりを点けた気づきも、線と印が、レビューの場に出ている（解決した気づきを隠さない）', () => {
    const html = screens['レビューの場（読んだ場）']
    const marks = html.match(/<a\b[^>]*data-part="mark"[^>]*>/g) ?? []
    // 気づき 1（消えている）と 2（点いている）の印が、どちらも出る
    expect(marks.filter((mark) => mark.includes('data-lit="false"'))).not.toHaveLength(0)
    expect(marks.filter((mark) => mark.includes('data-lit="true"'))).not.toHaveLength(0)
    expect(html).toContain('気づき 2（明かりが点いている')
    // 線も、2つの気づきの分が出る
    expect(html.split('data-part="line"').length - 1).toBeGreaterThanOrEqual(2)
  })
})
