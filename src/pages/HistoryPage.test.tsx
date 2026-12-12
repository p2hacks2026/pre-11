import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { HistoryRow } from '../../shared/history.ts'
import { stay } from '../../shared/follow.ts'
import type { Notice, Place, Version } from '../api/places.ts'
import { bulbLine } from './review-bulbs.ts'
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
    // 閲覧用の切り替えだけ。履歴を変更する操作はない。
    expect(html.match(/<button\b/g)).toHaveLength(2)
    expect(html).toContain('aria-pressed="true">解決済み')
    expect(html).toContain('aria-pressed="false">通常の履歴')
    expect(html).toMatch(/<section hidden="" aria-label="通常の履歴">/)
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

describe('解決済みの気づきと画面を見比べる', () => {
  const created = { createdAt: '2026-12-10T03:00:00.000Z', createdBy: '作る人' }
  const version = (number: number): Version => ({
    ...created, number, kind: 'image', fileName: `${number}.png`, fileUrl: `/files/${number}.png`,
  })
  const notice = (number: number, solvedVersion: number | null): Notice => ({
    ...created, number, versionNumber: 1, word: `一言${number}`, lines: [bulbLine([20, 30])],
    fixed: solvedVersion !== null, solvedVersion, solvedBy: solvedVersion ? '担当' : null,
    lit: !solvedVersion, bangs: solvedVersion ? 1 : 2, answers: [],
  })
  const place: Place = {
    ...created, id: 'a#b', versions: [version(1), version(2), version(3)],
    notices: [
      { ...notice(1, 3), appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: { ...stay, tx: 5, ty: 10 } }] },
      notice(2, null), notice(3, 3), notice(4, 2),
    ],
  }
  const rows: HistoryRow[] = [1, 3, 4].map((noticeNumber, index) => ({
    ...created, id: 10 - index, kind: 'solved', versionNumber: null, noticeNumber,
  }))
  const view = (data: Place, events: HistoryRow[] | null = rows) =>
    renderToString(
      <StaticRouter location="/review/a%23b/history">
        <HistoryView placeId={data.id} place={data} rows={events} loading={false} />
      </StaticRouter>,
    )
  const solved = view(place)

  it('最初は修正後（最新）。解決直前に移動した電球は、その位置に灯る', () => {
    expect(solved).toContain('aria-pressed="false">修正前（最古）')
    expect(solved).toContain('aria-pressed="true">修正後（最新）')
    expect(solved).toContain('src="/files/3.png"')
    expect(solved).not.toContain('/files/1.png')
    expect(solved).not.toContain('/files/2.png')
    expect(solved).toContain('left:25%;top:40%')
    expect(solved.match(/data-part="history-bulb"/g)).toHaveLength(3)
    expect(solved.match(/data-lit="true"/g)).toHaveLength(3)
  })

  it('解決が新しい順で、同じ版の中も履歴順。電球とカードから詳細を開ける', () => {
    expect([...solved.matchAll(/一言(\d+)/g)].map((match) => match[1])).toEqual(['1', '3', '4'])
    expect(solved).toContain('担当さんが解決')
    expect(solved.match(/data-part="history-card"/g)).toHaveLength(3)
    for (const number of [1, 3, 4]) {
      expect(solved.split(`href="/review/a%23b/detail/${number}"`)).toHaveLength(3)
    }
    expect(solved).not.toContain('/detail/2')
  })

  it('解決なしでは「たしかに」が付いた未解決も出さず、案内と画面を残す', () => {
    const empty = view({ ...place, versions: [version(1)], notices: [notice(2, null)] }, [])
    expect(empty).toContain('解決した気づきはまだありません')
    expect(empty).toContain('src="/files/1.png"')
    expect(empty).not.toContain('history-bulb')
    expect(empty).not.toContain('history-card')
    expect(empty).not.toContain('一言2')
  })

  it('通常の履歴が読めなくても解決版の新しい順。HTML は移った先の画面を開く', () => {
    const latest: Version = { ...version(3), kind: 'html', htmlWidth: 'pc', screen: '/cart', fileUrl: '/files/app.html' }
    const shown = view({ ...place, versions: [version(1), version(2), latest] }, null)
    expect(shown).toContain('data-width="pc"')
    expect(shown).toContain('pre-11:screen:/cart')
    expect(shown).toContain('sandbox="allow-scripts"')
    expect(shown.indexOf('一言4')).toBeGreaterThan(shown.indexOf('一言1'))
  })
})
