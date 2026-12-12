import { HTML_SIZES, type HtmlWidth } from '../../shared/files.ts'
import type { GithubSource } from '../../shared/github.ts'
import type { Line } from '../../shared/notices.ts'
import { type PartRatio, type PartsData, roundRatio } from '../../shared/parts.ts'
import { fetchParts } from '../api/parts.ts'
import { type Place, fetchPlace } from '../api/places.ts'
import { shownBangs } from './bang-count.ts'
import { bulbsOnLatest } from './review-bulbs.ts'

// 決まり「AI に渡す」の、書き出す中身（JSON）と文。画面は AiHandoff.tsx。
// 人の名前（置いた人、返信した人、取り組み中の人）は、入れない。そのため、読んだ気づきを写さず、出す物を1つずつ選ぶ。

export const handoffMessages = {
  empty: '解決していない気づきは、ありません',
  copied: 'コピーしました',
  // 下の2つは、仕様書に文が無いので、仮の文
  copyFailed: 'コピーできませんでした。文を選んで、コピーしてください',
  failed: '書き出せませんでした。閉じて、もう一度押してください',
}

/** 書き出す JSON の形（仕様書「まだ決めていないこと」の「AI に渡す JSON の形」の仮の答え） */
export type Handoff = {
  screen: { fileName: string; versionNumber: number; width: HtmlWidth | null; github: GithubSource | null }
  notices: HandoffNotice[]
}

/** 気づき1つ。position と part の位置と大きさは、画面の中身の全体の左上からの割合（%） */
export type HandoffNotice = {
  number: number
  word: string
  /** 返信の一言（古い順） */
  answers: string[]
  bangs: number
  working: boolean
  position: { x: number; y: number }
  part: PartRatio | null
  /** part を囲む、押せる部品（ある時だけ） */
  enclosingPart?: PartRatio
  /** ミニメモの線（点は、ミニメモの左上からの割合） */
  sketch: Line[]
}

/** 読んだ場と部品から、書き出す中身を作る。版が無い時は null */
export function handoffOf(place: Place, { parts }: PartsData): Handoff | null {
  const latest = place.versions.at(-1)
  if (!latest) return null
  const { github } = latest
  return {
    screen: {
      fileName: latest.fileName,
      versionNumber: latest.number,
      width: latest.kind === 'html' ? (latest.htmlWidth ?? 'phone') : null,
      github: github ? { repo: github.repo, branch: github.branch, path: github.path } : null,
    },
    // 位置は、画面に出ている電球と同じ所。並びは、番号の順
    notices: bulbsOnLatest(place.notices, latest.number)
      .sort((a, b) => a.notice.number - b.notice.number)
      .map(({ notice, point: [x, y] }) => {
        const found = parts.find((one) => one.number === notice.number)
        return {
          number: notice.number,
          word: notice.word,
          // 線だけの返信（7版より前の物）は、一言が無いので出さない
          answers: [...notice.answers]
            .sort((a, b) => a.number - b.number)
            .map((answer) => answer.word)
            .filter((word) => word !== ''),
          bangs: shownBangs(notice.bangs),
          working: Boolean(notice.workingBy),
          position: { x: roundRatio(x), y: roundRatio(y) },
          part: found?.part ?? null,
          ...(found?.enclosingPart ? { enclosingPart: found.enclosingPart } : {}),
          sketch: (notice.sketch ?? []).map(({ color, width, points }) => ({ color, width, points })),
        }
      }),
  }
}

/** 一言などの中の改行は、字下げして、同じ箇条の続きにする（見出しや別の箇条に見えないように） */
const inItem = (text: string, indent = '  ') => text.replace(/\r\n?|\n/g, `\n${indent}`)

const widthNames: Record<HtmlWidth, string> = { phone: 'スマホの幅', pc: 'PC の幅' }

/** 部品1つの箇条。label は「部品」か「囲む部品」 */
const partText = (label: string, part: PartRatio) => [
  `- ${label}の種類: ${part.tag}`,
  `  - 中の文字: ${part.text || '（なし）'}`,
  `  - 位置と大きさ: 左から ${part.x}%、上から ${part.y}%、幅 ${part.width}%、高さ ${part.height}%`,
]

function noticeText({ number, word, answers, bangs, working, position, part, enclosingPart, sketch }: HandoffNotice): string[] {
  return [
    `## 気づき ${number}`,
    `- 一言: ${word ? inItem(word) : '（なし）'}`,
    ...(answers.length ? ['- 返信（古い順）:', ...answers.map((answer, index) => `  ${index + 1}. ${inItem(answer, '     ')}`)] : ['- 返信: なし']),
    `- 「たしかに」の数: ${bangs}`,
    `- 取り組み中: ${working ? 'はい' : 'いいえ'}`,
    `- 位置: 左から ${position.x}%、上から ${position.y}%`,
    ...(part ? partText('部品', part) : []),
    ...(enclosingPart ? partText('囲む部品', enclosingPart) : []),
    ...(sketch.length ? ['- ミニメモの絵あり'] : []),
  ]
}

/** 書き出す文。JSON と同じ中身（ミニメモの線は除く）を、見出しと箇条書きにした物 */
export function handoffText({ screen, notices }: Handoff): string {
  const { fileName, versionNumber, width, github } = screen
  const head = [
    '# 画面の気づき（解決していない物）',
    '',
    '位置と大きさは、画面の中身の全体の左上からの、幅と高さの割合です。',
    '',
    '## 画面',
    `- ファイル: ${fileName}`,
    `- 版: ${versionNumber}`,
    ...(width ? [`- 出る幅: ${widthNames[width]}（${HTML_SIZES[width].width}px）`] : []),
    ...(github ? [`- GitHub のリポジトリ: ${github.repo}`, `- ブランチ: ${github.branch}`, `- ファイルの場所: ${github.path}`] : []),
  ]
  return [...head, ...notices.flatMap((notice) => ['', ...noticeText(notice)]), ''].join('\n')
}

/** 保存する JSON の文字 */
export const handoffJson = (handoff: Handoff) => `${JSON.stringify(handoff, null, 2)}\n`

/** 保存する JSON のファイルの名前。画面のファイルの名前と、版の番号を入れる */
export function handoffFileName({ screen }: Handoff): string {
  const base = screen.fileName.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'screen'
  return `${base}_v${screen.versionNumber}_notices.json`
}

/**
 * 今の場を読み直して、書き出す中身を作る（ほかの人が足した版と気づきも、入るように）。
 * 場と部品を読む間に版が増えた時は、読み直す。読めなかった時は、エラーを投げる
 */
export async function loadHandoff(placeId: string): Promise<Handoff> {
  for (let tries = 0; tries < 2; tries += 1) {
    const place = await fetchPlace(placeId)
    if (!place) break
    const parts = await fetchParts(placeId)
    const handoff = handoffOf(place, parts)
    if (handoff && handoff.screen.versionNumber === parts.versionNumber) return handoff
  }
  throw new Error('failed')
}
