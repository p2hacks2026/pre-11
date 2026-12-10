import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place } from '../api/places.ts'
import App from '../App.tsx'
import { DrawnLine, ReviewView } from './ReviewPage.tsx'

const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const html = render('/review/abc123')
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「レビューの場」', () => {
  it('仕様書の表の「見える物」の置き場所が出る', () => {
    for (const text of [
      '気づきの数',
      '明かりが点いた数',
      '付いてこなかった気づきの数',
      '場の URL',
      '場の合言葉',
      '新しい版があります',
      '描く',
      '触る',
      '1つ戻す',
      '一言',
      '気づきとして置く',
      '直した画面を足す',
      '変更の履歴',
      '版 1',
    ]) {
      expect(html, text).toContain(text)
    }
    for (const part of ['board', 'version', 'version-heading', 'version-screen', 'lines', 'word']) {
      expect(count(part), part).toBe(1)
    }
    expect(html).toContain('/review/abc123</dd>')
  })

  it('ペンの色は6つ、太さは3つから選べる形で出る', () => {
    expect(html.split('name="pen-color"').length - 1).toBe(6)
    expect(html.split('name="pen-width"').length - 1).toBe(3)
  })

  it('開いた時は、描いた線は1本も無い（置く前の線は、描いた端末の中だけにある）', () => {
    expect(count('line')).toBe(0)
  })

  it('「!」の印は、消えた見た目と点いた見た目が出て、押すと気づきの詳細へ移る', () => {
    expect(count('mark')).toBe(2)
    expect(html).toContain('mark-off.png')
    expect(html).toContain('mark-on.png')
    expect(html).toContain('href="/review/abc123/detail/1"')
    expect(html).toContain('href="/review/abc123/detail/2"')
  })

  it('「変更の履歴」を押すと、変更の履歴へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123\/history"[^>]*>変更の履歴<\/a>/)
  })

  it('ペンの色は、色の名前で選べる', () => {
    for (const name of ['赤', 'だいだい', '黄', '緑', '青', '黒']) {
      expect(html, name).toContain(`aria-label="${name}"`)
    }
  })

  it('場の番号に # が入っていても、行き先が壊れない', () => {
    const encoded = render('/review/a%23b')
    expect(encoded).toContain('href="/review/a%23b/history"')
    expect(encoded).toContain('href="/review/a%23b/detail/1"')
    expect(encoded).toContain('/review/a%23b</dd>')
  })

  it('この Issue で出さない物と、作らないものは、出ない', () => {
    for (const text of ['最新を取り込む', '?', '？', '隠す']) {
      expect(html, text).not.toContain(text)
    }
  })
})

// 場を読んだ結果ごとに、何が出るか（決まり「場の作り方」）。
// 場を読む所（通信）は通さずに、読んだ結果を渡して、描く所だけを確かめる。
describe('レビューの場に出る物（場を読んだ結果ごと）', () => {
  const place: Place = {
    id: 'abc123',
    createdAt: '2026-12-09T00:00:00.000Z',
    createdBy: '見る人',
    versions: [
      { number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-09T00:00:00.000Z', createdBy: '見る人' },
    ],
    notices: [],
  }
  const view = (props: { place: Place | null; loading: boolean }) =>
    renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" {...props} />
      </StaticRouter>,
    )
  const countIn = (text: string, part: string) => text.split(`data-part="${part}"`).length - 1
  const numberIn = (text: string, part: string) => new RegExp(`data-part="${part}"[^>]*>(\\d+)<`).exec(text)?.[1]

  it('場の URL と、場の合言葉が出る（決まり「場の URL と合言葉」）。合言葉が無い場は、--------', () => {
    const shown = view({ place: { ...place, password: 'ab12cd34' }, loading: false })
    expect(shown).toMatch(/data-part="place-url"[^>]*>[^<]*\/review\/abc123</)
    expect(shown).toMatch(/data-part="place-password"[^>]*>ab12cd34</)
    expect(view({ place: { ...place, password: null }, loading: false })).toMatch(/data-part="place-password"[^>]*>--------</)
  })

  it('「新しい版があります」は、ほかの人が版を足した時だけ出る（決まり「更新」）', () => {
    expect(countIn(view({ place, loading: false }), 'new-version-notice')).toBe(0)
    const withNew = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place} loading={false} newVersion />
      </StaticRouter>,
    )
    expect(countIn(withNew, 'new-version-notice')).toBe(1)
    expect(withNew).toContain('新しい版があります')
  })

  it('読めた場は、1つ目の版の画像を出す', () => {
    const shown = view({ place, loading: false })
    expect(countIn(shown, 'version-image')).toBe(1)
    const image = /<img\b[^>]*data-part="version-image"[^>]*>/.exec(shown)?.[0] ?? ''
    expect(image).toContain('src="/api/places/abc123/versions/1/file"')
    expect(image).toContain('画面 1.png')
  })

  it('読めた場には、見本の印も、見本の線も、見本の数も出さない', () => {
    const shown = view({ place, loading: false })
    expect(countIn(shown, 'mark')).toBe(0)
    expect(shown).not.toContain('<ellipse')
    expect(numberIn(shown, 'notice-count')).toBe('0')
    expect(numberIn(shown, 'lit-count')).toBe('0')
    expect(shown).toContain('気づき 0')
    expect(shown).toContain('明かり 0')
  })

  it('置いた気づきは、線と、線のそばの「!」の印が1つずつ出て、印のそばに番号が出る。印を押すと、その気づきの詳細へ', () => {
    const notice = (number: number, lines: Place['notices'][number]['lines']) => ({ number, versionNumber: 1, lines, word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: [] })
    const shown = view({
      place: {
        ...place,
        notices: [
          notice(1, [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }]),
          notice(2, [
            { color: '#1e88e5', width: 5, points: [[50, 60], [70, 80]] },
            { color: '#1e88e5', width: 5, points: [[55, 50], [60, 90]] },
          ]),
        ],
      },
      loading: false,
    })
    expect(countIn(shown, 'mark')).toBe(2)
    expect(countIn(shown, 'line')).toBe(3)
    expect(shown.match(/data-part="mark-number"[^>]*>(\d+)</g)?.map((part) => part.replace(/\D/g, ''))).toEqual(['1', '2'])
    expect(shown).toContain('href="/review/abc123/detail/1"')
    expect(shown).toContain('href="/review/abc123/detail/2"')
    // 印は、線の上の、いちばん上の点
    expect(shown).toContain('left:10%;top:20%')
    expect(shown).toContain('left:55%;top:50%')
    expect(numberIn(shown, 'notice-count')).toBe('2')
    expect(shown).toContain('気づき 2')
    // 見本の線は、出さない
    expect(shown).not.toContain('<ellipse')
  })

  it('気づきを置けなかった時の文は、初めは空', () => {
    const shown = view({ place, loading: false })
    expect(shown).toMatch(/data-part="notice-message"[^>]*><\/p>/)
  })

  it('読んでいる間は、画像も見本も出さない', () => {
    const shown = view({ place: null, loading: true })
    expect(countIn(shown, 'version-image')).toBe(0)
    expect(countIn(shown, 'mark')).toBe(0)
    expect(shown).not.toContain('<ellipse')
    expect(numberIn(shown, 'notice-count')).toBe('0')
  })

  it('無い場と、読めなかった場は、画像を出さず、見本を出す', () => {
    const shown = view({ place: null, loading: false })
    expect(countIn(shown, 'version-image')).toBe(0)
    expect(countIn(shown, 'mark')).toBe(2)
    expect(shown).toContain('<ellipse')
    expect(numberIn(shown, 'notice-count')).toBe('2')
    expect(numberIn(shown, 'lit-count')).toBe('1')
  })

  it('印は、気づきの明かりの見た目で出る（置いたばかりは消えた見た目、点いた気づきは点いた見た目）', () => {
    const lineOf = (x: number) => [{ color: '#e53935', width: 2, points: [[x, 20], [x + 5, 40]] as [number, number][] }]
    const shown = view({
      place: {
        ...place,
        notices: [
          { number: 1, versionNumber: 1, lines: lineOf(10), word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: [] },
          { number: 2, versionNumber: 1, lines: lineOf(50), word: '', createdAt: '', createdBy: '見る人', lit: true, bangs: 3, answers: [] },
        ],
      },
      loading: false,
    })
    const marks = shown.match(/<a\b[^>]*data-part="mark"[^>]*>.*?<\/a>/g) ?? []
    expect(marks).toHaveLength(2)
    expect(marks[0]).toContain('data-lit="false"')
    expect(marks[0]).toContain('mark-off.png')
    expect(marks[1]).toContain('data-lit="true"')
    expect(marks[1]).toContain('mark-on.png')
    // 印のそばの「!」の数は、気づきの「!」の数（決まり「「!」を足す」）
    expect(marks[0]).toContain('「!」の数 1）')
    expect(marks[1]).toContain('「!」の数 3）')
  })

  it('場の数は、全部の版を合わせた、気づきの数と、明かりが点いた数（決まり「数」）', () => {
    const lineAt = (x: number) => [{ color: '#e53935', width: 2, points: [[x, 20], [x + 5, 40]] as [number, number][] }]
    const shown = view({
      place: {
        ...place,
        versions: [...place.versions, { ...place.versions[0], number: 2, fileName: '画面 2.png', fileUrl: '/api/places/abc123/versions/2/file' }],
        notices: [
          { number: 1, versionNumber: 1, lines: lineAt(10), word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: [] },
          { number: 2, versionNumber: 2, lines: lineAt(50), word: '', createdAt: '', createdBy: '見る人', lit: true, bangs: 1, answers: [] },
        ],
      },
      loading: false,
    })
    expect(numberIn(shown, 'notice-count')).toBe('2')
    expect(numberIn(shown, 'lit-count')).toBe('1')
    // 版の見出しの数は、その版の分だけ（版ごとの数は、決まり「直した画面」）
    expect(shown).toContain('気づき 1')
    expect(shown).toContain('明かり 0')
  })
})

describe('線の見た目（決まり「線の描き方」）', () => {
  it('線は、描いた時の色と太さで出る。太さは、画面を広げても変わらない', () => {
    const svg = renderToString(
      <svg>
        <DrawnLine line={{ color: '#1e88e5', width: 5, points: [[0, 0], [50, 50], [100, 25.5]] }} />
      </svg>,
    )
    expect(svg).toContain('data-part="line"')
    expect(svg).toContain('points="0,0 50,50 100,25.5"')
    expect(svg).toContain('stroke="#1e88e5"')
    expect(svg).toContain('stroke-width="5"')
    expect(svg).toContain('fill="none"')
    expect(svg).toContain('vector-effect="non-scaling-stroke"')
  })
})
