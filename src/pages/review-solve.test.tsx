import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { withVersions } from './review-refresh.ts'
import { afterSolveFailed, isChosen, sameBytes, solveMessages } from './review-solve.ts'
import SolveFlow, { SolveSelect } from './SolveFlow.tsx'

// 決まり「解決」の、画面の側

const notice = (number: number, over: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[0.5, 0.5], [0.5, 0.5]] }],
  word: `一言${number}`,
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '見る人',
  appearances: [{ versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } }],
  lit: false,
  fixed: false,
  bangs: 0,
  sketch: [],
  answers: [],
  ...over,
})
const version = (number: number) => ({
  number,
  kind: 'image',
  fileName: 'a.png',
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  fileUrl: `/api/places/p/versions/${number}/file`,
})

describe('「解決する気づきを選ぶ」', () => {
  const nothing = new Map<number, boolean>()

  it('「解決」を押したカードの気づきと、道具の候補は、初めから選ばれていて、人が外せる', () => {
    expect(isChosen(2, nothing, 2, [])).toBe(true)
    expect(isChosen(3, nothing, 2, [3])).toBe(true)
    expect(isChosen(1, nothing, 2, [3])).toBe(false)
    expect(isChosen(2, new Map([[2, false]]), 2, [])).toBe(false)
    expect(isChosen(1, new Map([[1, true]]), 2, [])).toBe(true)
  })

  const render = (pressed: number) =>
    renderToString(
      <SolveSelect
        before={version(1)}
        after={{ file: new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }), kind: 'image', github: null }}
        bulbs={[2, 1].map((number) => ({ notice: notice(number), point: [50, 50] as [number, number] }))}
        pressed={pressed}
        busy={false}
        onSolve={() => {}}
        onCancel={() => {}}
      />,
    )
  const tags = (html: string, part: string) => html.match(new RegExp(`<(?:input|button)[^>]*data-part="${part}"[^>]*>`, 'g')) ?? []

  it('前と修正後が並び、解決していない気づきが番号の順に出て、押したカードの気づきが選ばれている', () => {
    const html = render(2)
    expect(html).toContain('data-part="solve-before"')
    expect(html).toContain('data-part="solve-after"')
    expect(html).toContain('data-part="solve-layer-before"')
    // 修正後の画面の中身と、その上の層は、画面に出てから（ファイルの URL を作ってから）付く
    expect(tags(html, 'solve-check').map((tag) => [/data-notice="(\d+)"/.exec(tag)?.[1], tag.includes('checked')])).toEqual([
      ['1', false],
      ['2', true],
    ])
    expect(tags(html, 'solve-submit')[0]).not.toContain('disabled')
  })

  it('1つも選んでいない時は、「解決にする」を押せない', () => {
    expect(tags(render(9), 'solve-submit')[0]).toContain('disabled')
  })
})

describe('解決にできなかった時', () => {
  it('ほかの人が先に版を足していた時は、やり直しを案内する', () => {
    expect(afterSolveFailed('stale_version', false)).toEqual({ message: solveMessages.stale, login: false })
    expect(afterSolveFailed('failed', false)).toEqual({ message: solveMessages.failed, login: false })
  })

  it('GitHub から取り込んだ時の理由は、「最新を取り込む」の文を使う', () => {
    expect(afterSolveFailed('not_logged_in', true).login).toBe(true)
    expect(afterSolveFailed('unchanged', true).message).toContain('変わっていません')
    expect(afterSolveFailed('unchanged', false).message).toBe(solveMessages.failed)
  })

  it('中身が同じかを比べる', () => {
    const bytes = (...values: number[]) => new Uint8Array(values).buffer
    expect(sameBytes(bytes(1, 2), bytes(1, 2))).toBe(true)
    expect(sameBytes(bytes(1, 2), bytes(1, 3))).toBe(false)
    expect(sameBytes(bytes(1, 2), bytes(1))).toBe(false)
  })
})

describe('ほかの人が解決した時（「画面が新しくなりました」を押すまで）', () => {
  const place: Place = {
    id: 'p',
    password: null,
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '作る人',
    versions: [version(1), version(2)],
    notices: [notice(1, { fixed: true, solvedVersion: 2, solvedBy: '直す人' }), notice(2), notice(3, { versionNumber: 2 })],
  }

  it('見ている版のままなら、解決した気づきは解決していない形で残り、新しい版に置いた気づきは出さない', () => {
    const shown = withVersions(place, 1)
    expect(shown.notices.map((one) => [one.number, one.fixed, one.solvedVersion ?? null])).toEqual([
      [1, false, null],
      [2, false, null],
    ])
  })

  it('押して差し替えると、解決が出る', () => {
    expect(withVersions(place, 2)).toBe(place)
  })
})

describe('「修正後の画面を選ぶ」', () => {
  it('ファイルは、PNG、JPEG、HTML、Kotlin（zip か .kt）を選べる', () => {
    const place: Place = {
      id: 'abc123',
      createdAt: '',
      createdBy: '作る人',
      versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
      notices: [],
    }
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <SolveFlow place={place} pressed={1} bulbs={[]} onCancel={() => {}} onSolved={() => {}} />
      </StaticRouter>,
    )
    const accept = /<input[^>]*accept="([^"]*)"/.exec(html)?.[1].split(',') ?? []
    expect(accept).toEqual(expect.arrayContaining(['image/png', 'image/jpeg', 'text/html', '.zip', '.kt']))
  })
})
