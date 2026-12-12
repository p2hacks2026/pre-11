import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { DetailView } from './DetailPage.tsx'
import GithubPage from './GithubPage.tsx'
import HelpPage from './HelpPage.tsx'
import { HistoryView } from './HistoryPage.tsx'
import HomePage from './HomePage.tsx'
import NewPage from './NewPage.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「名前の出方」: 気づき、返信、解決した人、変更の履歴には、それをやった人が入れた名前が出る。GitHub の名前は出ない

const notice: Notice = {
  number: 1,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }],
  word: '端が切れている',
  createdAt: '',
  createdBy: '置いた人の名前',
  // 詳細は、解決した気づきを見る画面
  fixed: true,
  solvedVersion: 2,
  solvedBy: '解決した人の名前',
  lit: false,
  bangs: 1,
  answers: [{ number: 1, versionNumber: 1, lines: [], word: '直しました', createdAt: '', createdBy: '答えた人の名前' }],
}
const place: Place = {
  id: 'abc123',
  createdAt: '',
  createdBy: '作った人の名前',
  versions: [{ number: 1, kind: 'image', fileName: '画面.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作った人の名前' }],
  notices: [notice],
}
const textOf = (html: string, part: string) => new RegExp(`data-part="${part}"[^>]*>([^<]*)<`).exec(html)?.[1]
const inRouter = (path: string, element: React.ReactNode) => renderToString(<StaticRouter location={path}>{element}</StaticRouter>)

describe('名前の出方', () => {
  const detail = inRouter('/review/abc123/detail/1', <DetailView placeId="abc123" noticeId="1" place={place} loading={false} />)

  it('気づきの詳細に、その気づきを置いた人が入れた名前が出る（AT-1）', () => {
    expect(textOf(detail, 'notice-author')).toBe('置いた人の名前')
    expect(detail).not.toContain('（置いた人の名前）')
  })

  it('読んでいる間は、名前を出さない', () => {
    expect(inRouter('/review/abc123/detail/1', <DetailView placeId="abc123" noticeId="1" place={null} loading />)).not.toContain('data-part="notice-author"')
  })

  it('答えに、置いた人が入れた名前が出る（AT-2）', () => {
    expect(textOf(detail, 'answer-author')).toBe('答えた人の名前')
  })

  it('気づきの詳細に、解決した人が入れた名前が出る', () => {
    expect(textOf(detail, 'notice-solver')).toBe('解決した人の名前')
  })

  it('変更の履歴に、それをやった人が入れた名前が出る', () => {
    const history = inRouter(
      '/review/abc123/history',
      <HistoryView placeId="abc123" loading={false} rows={[{ id: 1, kind: 'notice_placed', noticeNumber: 1, versionNumber: null, createdAt: '2026-12-10T06:00:00.000Z', createdBy: '置いた人の名前' }]} />,
    )
    expect(history).toContain('置いた人の名前')
  })

  it('名前の変更はレビューの場に1つだけ。ほかの人の投稿に編集リンクはない', () => {
    const review = inRouter('/review/abc123', <ReviewView placeId="abc123" place={place} loading={false} />)
    expect(review.match(/href="\/name"/g)).toHaveLength(1)
    expect(review).toContain('data-part="edit-name"')
    const pages = [
      inRouter('/', <HomePage />),
      inRouter('/new', <NewPage />),
      inRouter('/github', <GithubPage />),
      inRouter('/help', <HelpPage />),
      detail,
      inRouter('/review/abc123/history', <HistoryView placeId="abc123" loading={false} rows={[]} />),
    ]
    for (const html of pages) {
      expect(html).not.toMatch(/href="\/name"/)
      expect(html).not.toContain('data-part="edit-name"')
    }
  })
})
