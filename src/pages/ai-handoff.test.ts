import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PartsData } from '../../shared/parts.ts'
import type { Notice, Place, Version } from '../api/places.ts'
import { HandoffBody } from './AiHandoff.tsx'
import { handoffFileName, handoffJson, handoffMessages, handoffOf, handoffText, loadHandoff } from './ai-handoff.ts'

// 決まり「AI に渡す」の、書き出す中身と文。

const bulb = (x: number, y: number) => [{ color: '#e53935', width: 2, points: [[x, y], [x, y]] as [number, number][] }]
const sketch = [{ color: '#1e88e5', width: 4, points: [[10, 20], [30, 40]] as [number, number][] }]

const notice = (number: number, more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: bulb(30, 40),
  word: `一言${number}`,
  createdAt: '',
  createdBy: '置いた人の名前',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  workingBy: null,
  ...more,
})

const version = (more: Partial<Version> = {}): Version => ({
  number: 1,
  kind: 'html',
  htmlWidth: 'phone',
  fileName: 'index.html',
  fileUrl: '/f',
  createdAt: '',
  createdBy: '作る人の名前',
  ...more,
})

const place = (notices: Notice[], latest: Version = version()): Place => ({
  id: 'abc123',
  createdAt: '',
  createdBy: '作る人の名前',
  versions: [latest],
  notices,
})

const button = { tag: 'button', text: '送る', x: 26.67, y: 10, width: 21.33, height: 4 }
const parts = (list: PartsData['parts'] = [], versionNumber = 1): PartsData => ({ versionNumber, parts: list })

const answer = (number: number, word: string) => ({ number, versionNumber: 1, lines: [], word, createdAt: '', createdBy: '返信した人の名前' })
const busy = notice(1, {
  bangs: 2,
  bangNames: ['たしかにの人の名前'],
  answers: [answer(2, '2つ目の返信'), answer(1, '1つ目の返信')],
  workingBy: '取り組む人の名前',
  sketch,
})

describe('書き出す中身', () => {
  it('仕様書の JSON の形（番号の順、返信は古い順、位置は割合）', () => {
    const handoff = handoffOf(place([notice(2, { lines: bulb(50, 10) }), busy]), parts([{ number: 1, part: button }]))
    expect(handoff).toEqual({
      screen: { fileName: 'index.html', versionNumber: 1, width: 'phone', github: null },
      notices: [
        { number: 1, word: '一言1', answers: ['1つ目の返信', '2つ目の返信'], bangs: 1, working: true, position: { x: 30, y: 40 }, part: button, sketch },
        { number: 2, word: '一言2', answers: [], bangs: 0, working: false, position: { x: 50, y: 10 }, part: null, sketch: [] },
      ],
    })
  })

  it('人の名前は、文にも JSON にも入らない', () => {
    const handoff = handoffOf(place([busy]), parts())!
    for (const output of [handoffText(handoff), handoffJson(handoff)]) expect(output).not.toContain('の名前')
  })

  it('解決した気づきは出ない。位置は、いちばん新しい版の上の所（付いてきた先）', () => {
    const moved = notice(2, {
      appearances: [
        { versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } },
        { versionNumber: 2, move: { sx: 1, sy: 1, tx: 5, ty: -10 } },
      ],
    })
    const handoff = handoffOf(place([notice(1, { fixed: true }), moved], version({ number: 2 })), parts([], 2))!
    expect(handoff.notices.map((one) => [one.number, one.position])).toEqual([[2, { x: 35, y: 30 }]])
  })

  it('画像の版は、幅が null。GitHub から取り込んだ版は、出どころが入る', () => {
    const github = { repo: 'owner/name', branch: 'main', path: 'screens/home.png' }
    const handoff = handoffOf(place([notice(1)], version({ kind: 'image', htmlWidth: undefined, fileName: 'home.png', github })), parts())!
    expect(handoff.screen).toEqual({ fileName: 'home.png', versionNumber: 1, width: null, github })
    const text = handoffText(handoff)
    expect(text).toContain('- GitHub のリポジトリ: owner/name\n- ブランチ: main\n- ファイルの場所: screens/home.png')
    expect(text).not.toContain('出る幅')
    expect(text).not.toContain('部品の種類')
  })
})

describe('「たしかに」の数（置いた人の分は、数えない）', () => {
  it('/api/ の数（置いた時を 1 と数える）から 1 を引いて書き出す。置いたばかりは 0、2 人が押した時は 2', () => {
    const handoff = handoffOf(place([notice(1, { bangs: 1 }), notice(2, { bangs: 3, bangNames: ['一人目', '二人目'] })]), parts())
    expect(handoff?.notices.map((one) => one.bangs)).toEqual([0, 2])
    const text = handoffText(handoff!)
    expect(text).toContain('- 「たしかに」の数: 0')
    expect(text).toContain('- 「たしかに」の数: 2')
  })
})

describe('書き出す文', () => {
  it('ファイルの名前、版、幅、番号、一言、返信、数、位置、部品、ミニメモの絵あり', () => {
    const text = handoffText(handoffOf(place([busy]), parts([{ number: 1, part: button }]))!)
    for (const line of [
      '- ファイル: index.html',
      '- 版: 1',
      '- 出る幅: スマホの幅（375px）',
      '## 気づき 1',
      '- 一言: 一言1',
      '- 返信（古い順）:\n  1. 1つ目の返信\n  2. 2つ目の返信',
      '- 「たしかに」の数: 1',
      '- 取り組み中: はい',
      '- 位置: 左から 30%、上から 40%',
      '- 部品の種類: button\n  - 中の文字: 送る\n  - 位置と大きさ: 左から 26.67%、上から 10%、幅 21.33%、高さ 4%',
      '- ミニメモの絵あり',
    ]) {
      expect(text).toContain(line)
    }
    // ミニメモの線は、文には出ない
    expect(text).not.toContain('#1e88e5')
  })

  it('部品を囲む押せる部品がある時は、部品の後に「囲む部品」。無い時は、行も JSON の項目も出ない', () => {
    const icon = { tag: 'svg', text: '', x: 40, y: 12, width: 5, height: 2 }
    const wrapped = handoffOf(place([notice(1)]), parts([{ number: 1, part: icon, enclosingPart: button }]))!
    expect(wrapped.notices[0]).toMatchObject({ part: icon, enclosingPart: button })
    expect(handoffText(wrapped)).toContain(
      '- 部品の種類: svg\n  - 中の文字: （なし）\n  - 位置と大きさ: 左から 40%、上から 12%、幅 5%、高さ 2%\n- 囲む部品の種類: button\n  - 中の文字: 送る',
    )
    const alone = handoffOf(place([notice(1)]), parts([{ number: 1, part: button }]))!
    expect(alone.notices[0]).not.toHaveProperty('enclosingPart')
    expect(handoffText(alone)).not.toContain('囲む部品')
  })

  it('一言の中の改行は、字下げする（見出しや別の箇条に見えないように）', () => {
    const text = handoffText(handoffOf(place([notice(1, { word: '1行目\n## 2行目' })]), parts())!)
    expect(text).toContain('- 一言: 1行目\n  ## 2行目')
  })

  it('保存するファイルの名前', () => {
    expect(handoffFileName(handoffOf(place([notice(1)], version({ fileName: 'a/b:c.html', number: 3 })), parts([], 3))!)).toBe('a_b_c_v3_notices.json')
  })
})

describe('重ねて出る物の中身', () => {
  const noop = () => {}
  const body = (loaded: Parameters<typeof HandoffBody>[0]['loaded']) =>
    renderToString(createElement(HandoffBody, { loaded, message: '', onCopy: noop, onSave: noop, onClose: noop }))
  const disabled = (html: string, part: string) => new RegExp(`data-part="${part}" disabled=""`).test(html)

  it('気づきがある時は、文と3つのボタンが出て、押せる', () => {
    const html = body(handoffOf(place([notice(1)]), parts())!)
    expect(html).toContain('data-part="handoff-text"')
    for (const label of ['文をコピー', 'JSON を保存', '閉じる']) expect(html).toContain(label)
    expect(disabled(html, 'handoff-copy') || disabled(html, 'handoff-save')).toBe(false)
  })

  it('解決していない気づきが無い時は、知らせを出して、コピーと保存は押せない', () => {
    const html = body(handoffOf(place([notice(1, { fixed: true })]), parts())!)
    expect(html).toContain(handoffMessages.empty)
    expect(html).not.toContain('handoff-text')
    expect(disabled(html, 'handoff-copy') && disabled(html, 'handoff-save')).toBe(true)
    expect(disabled(html, 'handoff-close')).toBe(false)
  })

  it('読んでいる間と、読めなかった時も、コピーと保存は押せない', () => {
    expect(disabled(body('loading'), 'handoff-copy')).toBe(true)
    expect(body('failed')).toContain(handoffMessages.failed)
  })
})

describe('場を読み直して書き出す', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** /api/ の代わり。versions は、parts を読むたびに返す版の番号 */
  function fakeApi(versions: number[]) {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      const value = url.endsWith('/parts') ? parts([], versions.shift()) : place([notice(1)])
      return new Response(JSON.stringify(value))
    })
    return calls
  }

  it('読むだけ（何も送らない）', async () => {
    const calls = fakeApi([1])
    await expect(loadHandoff('abc123')).resolves.toMatchObject({ notices: [{ number: 1 }] })
    expect(calls).toEqual(['GET /api/places/abc123', 'GET /api/places/abc123/parts'])
  })

  it('読む間に版が増えた時は、読み直す。2回とも合わない時は、失敗', async () => {
    fakeApi([2, 1])
    await expect(loadHandoff('abc123')).resolves.toBeDefined()
    fakeApi([2, 2])
    await expect(loadHandoff('abc123')).rejects.toThrow()
  })
})
