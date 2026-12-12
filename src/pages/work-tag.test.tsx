import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'
import { withWorking } from './work.ts'
import WorkTag, { WorkStartButton, WorkStopButton, workingLabel } from './WorkTag.tsx'

// 決まり「取り組む」: 「取り組む」ボタンか、「◯◯さん取り組み中」の札。

const noop = () => {}

describe('「取り組む」の札の部品', () => {
  it('「取り組む」ボタン', () => {
    expect(renderToString(<WorkStartButton onStart={noop} />)).toMatch(/data-part="work-start"[^>]*>(<svg[^>]*>[\s\S]*?<\/svg>)?取り組む<\/button>/)
  })

  it('「取り組みをやめる」ボタン', () => {
    expect(renderToString(<WorkStopButton onStop={noop} />)).toMatch(/data-part="work-stop"[^>]*>(<svg[^>]*>[\s\S]*?<\/svg>)?取り組みをやめる<\/button>/)
  })

  it('札は「◯◯さん取り組み中」。見せるだけで、ボタンではない', () => {
    const html = renderToString(<WorkTag workingBy="りんご" />)
    expect(html).toContain('りんごさん取り組み中')
    expect(html).not.toContain('<button')
    expect(html).not.toContain('取り組みをやめる')
    expect(workingLabel('A')).toBe('Aさん取り組み中')
  })

  it('名前の中の記号は、文字として出る（HTML として読まない）', () => {
    expect(renderToString(<WorkTag workingBy="<b>x</b>" />)).toContain('&lt;b&gt;x&lt;/b&gt;さん取り組み中')
  })
})

describe('カードの札と「取り組む」', () => {
  const notice = (workingBy: string | null): Notice => ({
    number: 1,
    versionNumber: 1,
    lines: [{ color: '#e53935', width: 2, points: [[30, 40], [30, 40]] }],
    word: '一言',
    createdAt: '',
    createdBy: '置く人',
    lit: false,
    fixed: false,
    bangs: 1,
    answers: [],
    workingBy,
  })
  const card = (workingBy: string | null) => {
    const place: Place = {
      id: 'abc123',
      createdAt: '',
      createdBy: '作る人',
      versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/f', createdAt: '', createdBy: '作る人' }],
      notices: [notice(workingBy)],
    }
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place} loading={false} />
      </StaticRouter>,
    )
    return /<li[^>]*data-part="card"[\s\S]*?<\/li>/.exec(html)?.[0] ?? ''
  }

  it('札が無い時は、「取り組む」ボタンが出て、札は出ない', () => {
    expect(card(null)).toContain('data-part="work-start"')
    expect(card(null)).not.toContain('取り組み中')
    expect(card(null)).not.toContain('data-part="work-stop"')
  })

  it('取り組み中は、札の置き場所に札が出て、「取り組む」ボタンの所に「取り組みをやめる」が出る', () => {
    const shown = card('りんご')
    expect(shown).toMatch(/data-part="card-tags"[^>]*>(<[^>]*>)*りんごさん取り組み中</)
    expect(shown).not.toContain('data-part="work-start"')
    expect(shown).toMatch(/data-part="work-stop"[^>]*>(<svg[^>]*>[\s\S]*?<\/svg>)?取り組みをやめる</)
    // 札は見せるだけ。ボタンは、札の中に無い
    expect(/data-part="card-tags"[^>]*>[\s\S]*?<\/div>/.exec(shown)?.[0]).not.toContain('<button')
  })
})

describe('この画面で変えた札を重ねる', () => {
  const read = [{ number: 1, workingBy: null }, { number: 2, workingBy: 'B' }]
  const changes = new Map([[1, { source: read[0], workingBy: 'A' }]])

  it('次に場を読み直すまで、変えた札を出す', () => {
    expect(withWorking(read, changes, read)).toEqual([{ number: 1, workingBy: 'A' }, { number: 2, workingBy: 'B' }])
  })

  it('新しい版を並べる前と後で一覧が作り直されても、札は残る', () => {
    const filtered = read.filter((notice) => notice.number === 1)
    expect(withWorking(filtered, changes, filtered)).toEqual([{ number: 1, workingBy: 'A' }])
  })

  it('読み直した後は、読んだ札を出す（ほかの人が外した札が、残らない）', () => {
    const again = read.map((notice) => ({ ...notice }))
    expect(withWorking(again, changes, again)).toEqual(again)
  })
})
