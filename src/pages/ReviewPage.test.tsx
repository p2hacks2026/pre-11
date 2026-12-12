import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Line } from '../../shared/notices.ts'
import type { Notice, Place, Version } from '../api/places.ts'
import App from '../App.tsx'
import { bulbLine } from './review-bulbs.ts'
import { ReviewView } from './ReviewPage.tsx'

// 画面「レビューの場」（7版）。いちばん新しい版の画面1つと、電球と、気づきごとのカード

const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const html = render('/review/abc123')
const countIn = (text: string, part: string) => text.split(`data-part="${part}"`).length - 1
const numberIn = (text: string, part: string) => new RegExp(`data-part="${part}"[^>]*>(\\d+)<`).exec(text)?.[1]

const version = (number: number, more: Partial<Version> = {}): Version => ({
  number,
  kind: 'image',
  fileName: `画面 ${number}.png`,
  fileUrl: `/api/places/abc123/versions/${number}/file`,
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  ...more,
})
const notice = (number: number, lines: Line[], more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines,
  word: `一言 ${number}`,
  createdAt: '',
  createdBy: `置く人 ${number}`,
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  ...more,
})
const placeWith = (notices: Notice[], versions = [version(1)], more: Partial<Place> = {}): Place => ({
  id: 'abc123',
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  versions,
  notices,
  ...more,
})
const view = (place: Place | null, more: { loading?: boolean; newVersion?: boolean } = {}) =>
  renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={more.loading ?? false} newVersion={more.newVersion} />
    </StaticRouter>,
  )
const bulbsOf = (text: string) => text.match(/<button\b[^>]*data-part="bulb"[^>]*>/g) ?? []
const cardsOf = (text: string) => text.match(/<li\b[^>]*data-part="card"[\s\S]*?<\/li>/g) ?? []
const styleOf = (tag = '') => /style="([^"]*)"/.exec(tag)?.[1] ?? ''

describe('画面「レビューの場」の置き場所', () => {
  it('仕様書の表の「見える物」の置き場所が出る（タブと夜の街は、後の Issue）', () => {
    for (const text of ['気づきの数', '灯った明かりの数', '場の URL', '場の合言葉', '気づきを追加', '変更の履歴']) {
      expect(html, text).toContain(text)
    }
    for (const part of ['bar', 'tabs-slot', 'work', 'screen', 'cards', 'add-notice', 'bulb-links']) {
      expect(countIn(html, part), part).toBe(1)
    }
    expect(html).toContain('/review/abc123</dd>')
  })

  it('案内の行は、文が無い間も高さを空けてある（「気づきを追加」を押しても、画面の場所が動かない。決まり「気づきの置き方」）', () => {
    const row = /<p\b[^>]*data-part="notice-message"[^>]*>/.exec(view(placeWith([])))?.[0] ?? ''
    expect(row).toContain('data-reserve="true"')
    // 場が無い間は、空けない
    expect(/<p\b[^>]*data-part="notice-message"[^>]*>/.exec(view(null))?.[0]).toContain('data-reserve="false"')
  })

  it('「電球」と「線」の切り替えが出て、どちらも出る状態で始まる（決まり「電球と線の表示」）', () => {
    expect(html).toMatch(/<button\b[^>]*data-part="toggle-bulbs"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/<button\b[^>]*data-part="toggle-links"[^>]*aria-pressed="true"/)
    expect(bulbsOf(html).length).toBeGreaterThan(0)
  })

  it('7版で無くなった物（版が並ぶ面、版の見出し、描くと触る、ペン、1つ戻す、ミニスペース、光る線、「直す!」、「直した画面を足す」「最新を取り込む」、付いてこなかった気づき）は、出ない', () => {
    for (const text of ['描くと触る', '1つ戻す', 'ペンの', '気づきとして置く', '直した画面を足す', '最新を取り込む', '直す!', '付いてこなかった', '版 1', '「!」を足す']) {
      expect(html, text).not.toContain(text)
    }
    for (const part of ['board', 'version', 'version-heading', 'mode', 'pen-color', 'undo', 'mini-space', 'glow-lines', 'add-version', 'import-latest', 'left-behind-count', 'fixed-count']) {
      expect(countIn(html, part), part).toBe(0)
    }
  })

  it('「変更の履歴」を押すと、変更の履歴へ移る。場の番号に # が入っていても、行き先が壊れない', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123\/history"[^>]*>変更の履歴<\/a>/)
    const encoded = render('/review/a%23b')
    expect(encoded).toContain('href="/review/a%23b/history"')
    expect(encoded).toContain('/review/a%23b</dd>')
  })

  it('作らないもの（「?」の印、明かりを手で点ける・消すボタン）は、出ない', () => {
    for (const text of ['?', '？', '明かりを点ける', '明かりを消す']) {
      expect(html, text).not.toContain(text)
    }
  })
})

describe('いちばん新しい版の画面だけが出る（決まり「レビューの場の並び」）', () => {
  it('版が2つある場では、いちばん新しい版の画面だけが出て、前の版の画面は出ない', () => {
    const shown = view(placeWith([], [version(1), version(2)]))
    const images = shown.match(/<img\b[^>]*data-part="version-image"[^>]*>/g) ?? []
    expect(images).toHaveLength(1)
    expect(images[0]).toContain('src="/api/places/abc123/versions/2/file"')
    expect(shown).not.toContain('versions/1/file')
  })

  it('HTML の版は、HTML の枠で出る。選んだ幅より大きくはしない', () => {
    const shown = view(placeWith([], [version(1, { kind: 'html', fileName: 'a.html', htmlWidth: 'phone' })]))
    expect(countIn(shown, 'version-html')).toBe(1)
    expect(countIn(shown, 'version-image')).toBe(0)
    expect(shown).toMatch(/max-width:\d+px/)
  })
})

describe('電球（決まり「気づきの置き方」「明かり」「電球と画面の位置」）', () => {
  it('解決していない気づきごとに、押した所に、明かりが消えた電球が出る。中に赤い「!」が入る', () => {
    const shown = view(placeWith([notice(1, [bulbLine([30, 40])])]))
    const [bulb] = bulbsOf(shown)
    expect(bulb).toContain('data-notice="1"')
    expect(bulb).toContain('data-lit="false"')
    expect(styleOf(bulb)).toBe('left:30%;top:40%')
    // 絵は、デザイナーが描いた消えた電球（決まり「電球の絵」。中に赤い「!」がある）。SVG の「!」は重ねない
    expect(shown).toMatch(/<img[^>]*src="[^"]*mark-off-128[^"]*"[^>]*data-part="bulb-picture"/)
    expect(shown).not.toContain('fill="#e0393e"')
  })

  it('解決した気づき（7版より前の「直す!」が付いた物）の電球とカードは、出ない', () => {
    const shown = view(placeWith([notice(1, [bulbLine([30, 40])]), notice(2, [bulbLine([60, 70])], { fixed: true })]))
    expect(bulbsOf(shown)).toHaveLength(1)
    expect(cardsOf(shown)).toHaveLength(1)
  })

  it('7版より前の気づき（線を描いた物）は、線は出さず、線の全部を囲む四角の真ん中に電球が出る', () => {
    const old = notice(1, [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }])
    const shown = view(placeWith([old]))
    expect(styleOf(bulbsOf(shown)[0])).toBe('left:20%;top:30%')
    expect(shown).not.toContain('<polyline')
  })
})

describe('気づきのカード（決まり「気づきのカード」「レビューの場の並び」）', () => {
  it('カードには、番号、置いた人の名前と一言、ボタンが並ぶ所が出る', () => {
    const [card] = cardsOf(view(placeWith([notice(1, [bulbLine([30, 40])], { word: '端が切れている', createdBy: '置く人' })])))
    expect(card).toMatch(/data-part="card-number"[^>]*>1</)
    expect(card).toMatch(/data-part="card-author"[^>]*>置く人</)
    expect(card).toMatch(/data-part="card-word"[^>]*>端が切れている</)
    expect(card).toContain('data-part="card-tools"')
    expect(card).toContain('data-part="card-tags"')
  })

  it('カードには「描く」ボタンが出る。押す前は、ミニメモは出ない（決まり「ミニメモ」）', () => {
    const [card] = cardsOf(view(placeWith([notice(1, [bulbLine([30, 40])])])))
    expect(card).toMatch(/data-part="card-memo"[^>]*aria-label="描く" aria-expanded="false"/)
    expect(card).not.toContain('data-part="mini-memo"')
  })

  it('カードは、電球が上にある気づきから順に並ぶ', () => {
    const shown = view(placeWith([notice(1, [bulbLine([10, 90])]), notice(2, [bulbLine([50, 10])]), notice(3, [bulbLine([80, 50])])]))
    expect(cardsOf(shown).map((card) => /data-notice="(\d+)"/.exec(card)?.[1])).toEqual(['2', '3', '1'])
  })

  it('気づきを2つ置くと、カードに 1 と 2 の番号が出る', () => {
    const shown = view(placeWith([notice(1, [bulbLine([10, 10])]), notice(2, [bulbLine([10, 20])])]))
    expect(cardsOf(shown).map((card) => /data-part="card-number"[^>]*>(\d+)</.exec(card)?.[1])).toEqual(['1', '2'])
  })

  it('開いた時は、目立つ見た目の電球もカードも無く、置く途中のカードも無い', () => {
    const shown = view(placeWith([notice(1, [bulbLine([10, 10])])]))
    expect(shown).not.toContain('data-hot="true"')
    expect(countIn(shown, 'draft-card')).toBe(0)
    expect(countIn(shown, 'draft-bulb')).toBe(0)
  })
})

describe('数と、場の情報（決まり「数」「見た目」「場の URL と合言葉」「更新」）', () => {
  it('気づきの数は解決していない物、灯った明かりの数は解決した物', () => {
    const shown = view(placeWith([notice(1, [bulbLine([10, 10])]), notice(2, [bulbLine([20, 20])], { fixed: true }), notice(3, [bulbLine([30, 30])])]))
    expect(numberIn(shown, 'notice-count')).toBe('2')
    expect(numberIn(shown, 'lit-count')).toBe('1')
  })

  it('場の URL と、場の合言葉が出る。合言葉が無い場は、--------', () => {
    const shown = view(placeWith([], [version(1)], { password: 'ab12cd34' }))
    expect(shown).toMatch(/data-part="place-url"[^>]*>[^<]*\/review\/abc123</)
    expect(shown).toMatch(/data-part="place-password"[^>]*>ab12cd34</)
    expect(view(placeWith([], [version(1)], { password: null }))).toMatch(/data-part="place-password"[^>]*>--------</)
  })

  it('場の URL の隣に「コピー」ボタンが出る（URL の後、合言葉の前）。合言葉の値は、ボタンに持たない', () => {
    const shown = view(placeWith([], [version(1)], { password: 'ab12cd34' }))
    const at = (part: string) => shown.indexOf(`data-part="${part}"`)
    expect(at('place-url-copy')).toBeGreaterThan(at('place-url'))
    expect(at('place-url-copy')).toBeLessThan(at('place-password'))
    const button = /<button[^>]*data-part="place-url-copy"[^>]*>[^<]*<\/button>/.exec(shown)?.[0] ?? ''
    expect(button).toContain('>コピー<')
    expect(button).not.toContain('ab12cd34')
  })

  it('帯で URL が省かれても読めるように、URL の全部を持つ。「変更の履歴」と「AI に渡す」は、まとめて置く', () => {
    const shown = view(placeWith([]))
    expect(shown).toMatch(/data-part="place-url" title="[^"]*\/review\/abc123"/)
    // 2つだけを入れた箱がある
    expect(shown).toMatch(/<div[^>]*><a [^>]*data-part="history"[^>]*>[^<]*<\/a><button [^>]*data-part="ai-handoff"[^>]*>[^<]*<\/button><\/div>/)
  })

  it('上の帯の道具の名前は、はじめへのリンク（決まり「はじめに戻る」）', () => {
    const brand = /<a\b[^>]*data-part="brand"[^>]*>.*?<\/a>/.exec(view(placeWith([])))?.[0]
    expect(brand).toContain('href="/"')
    expect(brand).toContain('alt="くらメモ！"')
    const rendered = view(placeWith([]))
    expect(rendered).not.toContain('data-part="city"')
    expect(rendered.match(/<a[^>]*data-part="lit-count"[^>]*>/)?.[0]).toContain('/history"')
    expect(rendered.match(/<a[^>]*data-part="edit-name"[^>]*>/)?.[0]).toContain('href="/name"')
  })

  it('重ねて出る物がある間は、道具の名前に触れない（帯は、inert が付く main の中）', () => {
    const shown = renderToString(
      <StaticRouter location="/review/abc123/detail/1">
        <ReviewView placeId="abc123" place={placeWith([notice(1, [bulbLine([10, 10])])])} loading={false} />
      </StaticRouter>,
    )
    expect(shown).toMatch(/<main\b[^>]*data-screen="review"[^>]*\binert=""[^>]*>[\s\S]*data-part="brand"[\s\S]*<\/main>/)
  })

  it('「画面が新しくなりました」は、ほかの人が版を足した時だけ出る', () => {
    expect(countIn(view(placeWith([])), 'new-version-notice')).toBe(0)
    const withNew = view(placeWith([]), { newVersion: true })
    expect(countIn(withNew, 'new-version-notice')).toBe(1)
    expect(withNew).toContain('画面が新しくなりました')
  })
})

describe('場を読んだ結果ごと', () => {
  it('読んでいる間は、画像も見本も出さず、「気づきを追加」は押せない', () => {
    const shown = view(null, { loading: true })
    expect(countIn(shown, 'version-image')).toBe(0)
    expect(bulbsOf(shown)).toHaveLength(0)
    expect(cardsOf(shown)).toHaveLength(0)
    expect(/<button\b[^>]*data-part="add-notice"[^>]*>/.exec(shown)?.[0]).toContain('disabled')
  })

  it('無い場と、読めなかった場は、画像を出さず、見本の電球とカードを出す。「気づきを追加」は押せない', () => {
    const shown = view(null)
    expect(countIn(shown, 'version-image')).toBe(0)
    expect(bulbsOf(shown)).toHaveLength(1)
    expect(cardsOf(shown)[0]).toContain('（気づきの一言）')
    expect(/<button\b[^>]*data-part="add-notice"[^>]*>/.exec(shown)?.[0]).toContain('disabled')
  })

  it('読めた場には、見本の電球もカードも出さない。「気づきを追加」は押せる', () => {
    const shown = view(placeWith([]))
    expect(bulbsOf(shown)).toHaveLength(0)
    expect(cardsOf(shown)).toHaveLength(0)
    expect(/<button\b[^>]*data-part="add-notice"[^>]*>/.exec(shown)?.[0]).not.toContain('disabled')
  })
})
