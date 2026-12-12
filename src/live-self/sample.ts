// この道具自身を、HTML 1枚にして動かす時（組み立ての時だけ。main.tsx）の、見本のデータ。
// 場 1 つ、版 1 つ（小さい絵）、気づき 3 つ、履歴。リポジトリに置く物で、手元のデータからは作らない。
// 名前は作り物。本名・置き場所の URL・秘密は入れない。
import type { HistoryRow } from '../../shared/history.ts'
import type { Notice, Place } from '../api/places.ts'

export const SAMPLE_PLACE_ID = 'sampleplace00001'
const SAMPLE_FILE = '見本の画面.svg'

// 見本の画面（小さい絵）。電球を置く土台になるだけの、飾り気の無い絵
const screen = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="640" viewBox="0 0 390 640">',
  '<rect width="390" height="640" fill="#f5f1e6"/>',
  '<rect width="390" height="56" fill="#2A468A"/>',
  '<text x="20" y="35" font-family="sans-serif" font-size="20" fill="#fff">見本のアプリ</text>',
  '<text x="20" y="110" font-family="sans-serif" font-size="22" fill="#282C4A">今日のおすすめ</text>',
  '<rect x="20" y="130" width="350" height="120" rx="12" fill="#fff" stroke="#c9c3b3"/>',
  '<text x="36" y="170" font-family="sans-serif" font-size="16" fill="#282C4A">きょうの献立</text>',
  '<text x="36" y="200" font-family="sans-serif" font-size="14" fill="#6b6f8f">焼き魚と、ほうれん草のおひたし</text>',
  '<rect x="20" y="280" width="350" height="48" rx="24" fill="#2A468A"/>',
  '<text x="195" y="310" font-family="sans-serif" font-size="16" fill="#fff" text-anchor="middle">注文する</text>',
  '<text x="20" y="380" font-family="sans-serif" font-size="14" fill="#6b6f8f">※ 文字が小さくて読みにくい所が、あるかもしれません</text>',
  '<rect x="20" y="420" width="160" height="44" rx="8" fill="#e6e1d2"/>',
  '<text x="100" y="448" font-family="sans-serif" font-size="14" fill="#282C4A" text-anchor="middle">もどる</text>',
  '</svg>',
].join('')

const created = '2026-12-05T03:00:00.000Z'
const line = (x: number, y: number) => ({ color: '#e53935', width: 4, points: [[x, y], [x, y]] as [number, number][] })

const notice = (number: number, x: number, y: number, word: string, more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: [line(x, y)],
  word,
  sketch: [],
  createdAt: created,
  createdBy: number === 2 ? 'レビュー係' : '見本さん',
  lit: false,
  fixed: false,
  bangs: 1,
  bangNames: [],
  solvedVersion: null,
  solvedBy: null,
  answers: [],
  workingBy: null,
  appearances: [{ versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } }],
  ...more,
})

export const samplePlace: Place = {
  id: SAMPLE_PLACE_ID,
  createdAt: created,
  createdBy: '見本さん',
  password: 'sample01',
  versions: [
    {
      number: 1,
      kind: 'image',
      fileName: SAMPLE_FILE,
      fileUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(screen)}`,
      createdAt: created,
      createdBy: '見本さん',
    },
  ],
  notices: [
    notice(1, 75, 46, '文字が小さくて、読みにくいです', {
      bangs: 2,
      lit: true,
      bangNames: ['レビュー係'],
      answers: [{ number: 1, versionNumber: 1, lines: [], word: '直します。まず、1段階大きくします', createdAt: created, createdBy: '見本さん' }],
    }),
    notice(2, 50, 48, 'ボタンの色が、背景と近いかも'),
    notice(3, 25, 20, 'ここは「おすすめ」でなく、「今日の献立」のほうが分かりやすい'),
  ],
  tabs: [{ placeId: SAMPLE_PLACE_ID, fileName: SAMPLE_FILE, open: 3 }],
}

const row = (id: number, kind: HistoryRow['kind'], by: string, noticeNumber: number | null): HistoryRow => ({ id, kind, noticeNumber, versionNumber: null, createdAt: created, createdBy: by })

export const sampleHistory: HistoryRow[] = [
  row(5, 'answer_placed', '見本さん', 1),
  row(4, 'bang_added', 'レビュー係', 1),
  row(3, 'notice_placed', '見本さん', 3),
  row(2, 'notice_placed', 'レビュー係', 2),
  row(1, 'notice_placed', '見本さん', 1),
  { id: 0, kind: 'place_created', noticeNumber: null, versionNumber: 1, createdAt: created, createdBy: '見本さん' },
]
