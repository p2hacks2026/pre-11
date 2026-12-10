import { type ReactNode, useEffect, useState } from 'react'
import type { CandidateNotice, Comparison } from '../../shared/candidates.ts'
import type { HtmlWidth } from '../../shared/files.ts'
import type { GithubSource } from '../../shared/github.ts'
import { measureHtml } from '../api/measure-html.ts'
import type { Version } from '../api/places.ts'
import type { BulbOnScreen } from './review-bulbs.ts'
import { type CompareTools, compareScreens, toCandidateNotices } from './solve-compare.ts'
import type { CompareImagesRequest, CompareImagesResponse } from './solve-compare-worker.ts'

// 「解決する気づきを選ぶ」で、前の画面と修正後の画面を比べた結果を受け取る口。
// 決まり「解決の候補」（Issue #133）: 比べて、変わった所にある気づきを suggested に返す（比べ方は solve-compare.ts と shared/candidates.ts）。
// 画像は Web Worker（solve-compare-worker.ts）で比べるので、比べている間も、画面は止まらない。比べ終わるまでと、失敗した時は、suggested は空。
// 決まり「測っている所」（Issue #142）が、層と下の文を足す。そのための、比べた結果そのもの（変わった所の四角と理由など）は comparison で取れる。
// 比べるのが後から終わってもよい（返す物が変わると、画面に出る。人が選んだり外したりした気づきは、そのまま残る）。

/** 修正後の画面（まだ版にしていない） */
export type AfterScreen = {
  /** 版にするファイル（PNG、JPEG、HTML） */
  file: File
  kind: 'image' | 'html'
  /** HTML の出る幅。画像の時は無い */
  htmlWidth?: HtmlWidth
  /** 「GitHub の最新を取り込む」の時の出どころ。端末のファイルは null */
  github: GithubSource | null
}

/** 比べる物。before は前の画面（いちばん新しい版）。bulbs は、解決していない気づきと、前の画面の上の所（割合） */
export type CompareInput = { before: Version; after: AfterScreen; bulbs: BulbOnScreen[] }

export type SolveCompare = {
  /** 初めから選んでおく気づきの番号（「解決」を押したカードの気づきは、これに無くても選ばれている） */
  suggested: number[]
  /** 前の画面の上に重ねる物。位置は、画面の中身の左上からの割合（%）で決める。画面を送ると、一緒に動く。押せない */
  beforeLayer: ReactNode
  /** 修正後の画面の上に重ねる物（同じ決め方） */
  afterLayer: ReactNode
  /** 並んだ画面の下に出す物（変わった所の数など） */
  note: ReactNode
  /** 比べた結果（shared/candidates.ts の compareVersions の形）。比べている間と、失敗した時は null */
  comparison: Comparison | null
  /** 比べている間は true */
  measuring: boolean
}

/** 画像を比べるのを待つ長さ。過ぎたら、比べるのをやめる（候補は空になる） */
const IMAGE_WAIT_MS = 30_000

/** 前の版のファイルを読む */
function readBeforeWith(signal: AbortSignal): CompareTools['readBefore'] {
  return async (version) => {
    const response = await fetch(version.fileUrl, { signal })
    if (!response.ok) throw new Error(`file ${response.status}`)
    return response.blob()
  }
}

/** 画像を2つ、Web Worker で比べる。止めた時と、時間が過ぎた時は、Worker を止めて、断る */
function compareImagesIn(signal: AbortSignal): CompareTools['compareImages'] {
  return (before, after, notices) =>
    new Promise<Comparison>((resolve, reject) => {
      if (signal.aborted) return reject(new Error('aborted'))
      const worker = new Worker(new URL('./solve-compare-worker.ts', import.meta.url), { type: 'module' })
      const timer = setTimeout(() => fail('timeout'), IMAGE_WAIT_MS)
      const finish = () => {
        clearTimeout(timer)
        worker.terminate()
        signal.removeEventListener('abort', stop)
      }
      const fail = (reason: string) => {
        finish()
        reject(new Error(reason))
      }
      const stop = () => fail('aborted')
      signal.addEventListener('abort', stop)
      worker.addEventListener('message', (event: MessageEvent<CompareImagesResponse>) => {
        finish()
        const { comparison } = event.data
        if (comparison) resolve(comparison)
        else reject(new Error('failed'))
      })
      worker.addEventListener('error', () => fail('failed'))
      worker.addEventListener('messageerror', () => fail('failed'))
      const request: CompareImagesRequest = { before, after, notices }
      worker.postMessage(request)
    })
}

type Done = { before: Version; after: AfterScreen; notices: string; comparison: Comparison | null }

export function useSolveCompare({ before, after, bulbs }: CompareInput): SolveCompare {
  // 気づきは、中身が同じなら、並べ直しても比べ直さない（文字にして比べる）
  const notices = JSON.stringify(toCandidateNotices(bulbs))
  const [done, setDone] = useState<Done | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const tools: CompareTools = { readBefore: readBeforeWith(controller.signal), layoutOf: measureHtml, compareImages: compareImagesIn(controller.signal) }
    const finish = (comparison: Comparison | null) => {
      if (!controller.signal.aborted) setDone({ before, after, notices, comparison })
    }
    compareScreens(before, after, JSON.parse(notices) as CandidateNotice[], tools).then(finish, () => finish(null))
    return () => controller.abort()
  }, [before, after, notices])
  const current = done && done.before === before && done.after === after && done.notices === notices ? done : null
  const comparison = current?.comparison ?? null
  return { suggested: comparison?.candidates ?? [], beforeLayer: null, afterLayer: null, note: null, comparison, measuring: current === null }
}
