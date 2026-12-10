import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { HistoryRow } from '../../shared/history.ts'
import App from '../App.tsx'
import { HistoryView } from './HistoryPage.tsx'

const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const html = render('/review/abc123/history')
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「変更の履歴」', () => {
  it('一覧の置き場所と「閉じる」ボタンが出る', () => {
    expect(count('rows')).toBe(1)
    expect(count('close')).toBe(1)
    expect(html).toContain('閉じる')
  })

  it('一覧の行には、いつ、誰が、何をしたかが出る', () => {
    const rows = count('row')
    expect(rows).toBeGreaterThanOrEqual(1)
    expect(count('row-when')).toBe(rows)
    expect(count('row-who')).toBe(rows)
    expect(count('row-what')).toBe(rows)
  })

  it('一覧は、新しい順に並ぶ', () => {
    const times = [...html.matchAll(/<time[^>]*dateTime="([^"]+)"/gi)].map((match) => match[1])
    expect(times.length).toBeGreaterThanOrEqual(2)
    expect(times).toEqual([...times].sort().reverse())
  })

  it('「閉じる」を押すと、レビューの場へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123"[^>]*>閉じる<\/a>/)
  })

  it('前の状態に戻すボタンと、行を消すボタンは、出ない', () => {
    // 押せる物は、「閉じる」の1つだけ
    expect(html).not.toMatch(/<button\b/)
    expect(html.match(/<a\b/g) ?? []).toHaveLength(1)
    for (const text of ['戻す', '消す', '削除']) {
      expect(html, text).not.toContain(text)
    }
  })

  it('場の番号に # が入っていても、「閉じる」の行き先が壊れない', () => {
    expect(render('/review/a%23b/history')).toContain('href="/review/a%23b"')
  })
})

describe('変更の履歴に、本物の行が出る（決まり「変更の履歴」）', () => {
  const view = (rows: HistoryRow[] | null, loading = false) =>
    renderToString(
      <StaticRouter location="/review/abc123/history">
        <HistoryView placeId="abc123" rows={rows} loading={loading} />
      </StaticRouter>,
    )
  const rows: HistoryRow[] = [
    { id: 3, kind: 'fix_added', noticeNumber: 2, versionNumber: null, createdAt: '2026-12-10T03:02:00.000Z', createdBy: '直す人' },
    { id: 2, kind: 'notice_placed', noticeNumber: 2, versionNumber: null, createdAt: '2026-12-10T03:01:00.000Z', createdBy: '見る人' },
    { id: 1, kind: 'place_created', noticeNumber: null, versionNumber: 1, createdAt: '2026-12-10T03:00:00.000Z', createdBy: '作る人' },
  ]

  it('行が、いつ、誰が、何をしたかと一緒に、新しい順に出る', () => {
    const shown = view(rows)
    const whats = [...shown.matchAll(/data-part="row-what"[^>]*>([^<]*)</g)].map((match) => match[1])
    expect(whats).toEqual(['「直す!」を付けた（気づき 2）', '気づきを置いた（気づき 2）', '場を作った（版 1）'])
    const whos = [...shown.matchAll(/data-part="row-who"[^>]*>([^<]*)</g)].map((match) => match[1])
    expect(whos).toEqual(['直す人', '見る人', '作る人'])
    expect(shown).toContain('12月10日 12:02')
    expect(shown).not.toContain('（名前）')
  })

  it('読んでいる間は、行を出さない。行が無い場は、空の一覧', () => {
    expect(view(null, true).split('data-part="row"').length - 1).toBe(0)
    expect(view([]).split('data-part="row"').length - 1).toBe(0)
  })
})
