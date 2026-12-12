import { type ReactNode, createElement, useEffect, useState } from 'react'
import type { CandidateNotice, Comparison } from '../../shared/candidates.ts'
import type { HtmlWidth } from '../../shared/files.ts'
import type { GithubSource } from '../../shared/github.ts'
import { measureHtml } from '../api/measure-html.ts'
import type { Version } from '../api/places.ts'
import type { BulbOnScreen } from './review-bulbs.ts'
import { AreaFrames, MeasureNote, Sweep } from './SolveMeasure.tsx'
import { type CompareTools, compareScreens, toCandidateNotices } from './solve-compare.ts'
import type { CompareImagesRequest, CompareImagesResponse } from './solve-compare-worker.ts'
import { SWEEP_MS, measureState } from './solve-measure.ts'

// 「解決する気づきを選ぶ」で、前の画面と修正後の画面を比べた結果を受け取る口。
// 決まり「解決の候補」（Issue #133）: 比べて、変わった所にある気づきを suggested に返す（比べ方は solve-compare.ts と shared/candidates.ts）。
// 画像は Web Worker（solve-compare-worker.ts）で比べるので、比べている間も、画面は止まらない。比べ終わるまでと、失敗した時は、suggested は空。
// 決まり「測っている所」（Issue #142）: なぞる線（sweep）、変わった所の枠（beforeLayer・afterLayer）、下の文（note）を返す。
// 線がなぞり終わるまでは、比べ終わっていても、枠は出さない。何を出すかの判断は solve-measure.ts、出る物は SolveMeasure.tsx。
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
  /** Web のアプリを組み立てた時の、頼んだ番号（版を足す時に添える） */
  build?: string
  /** 端末の HTML を足す時の、引き継ぐ画面の path（GitHub の出どころが無い、移った先のタブの時。画面の側で、版を測る・見せる時に使う。Worker も、タブから同じに引き継ぐ） */
  screen?: string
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
  /** 修正後の画面の、見えている所に重ねる物（なぞる線）。中身を送っても、動かない */
  sweep: ReactNode
  /** 修正後の画面が出たら呼ぶ。線は、ここから引き始める */
  onAfterShown: () => void
  /** 比べた結果（shared/candidates.ts の compareVersions の形）。比べている間と、失敗した時は null */
  comparison: Comparison | null
  /** 比べている間は true */
  measuring: boolean
}

/** 修正後の画面が出るのを待つ長さ。過ぎたら、線を引き始める */
const SHOWN_WAIT_MS = 8_000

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

  const mismatch = (before.kind === 'html' ? 'html' : 'image') !== after.kind
  // 線は、修正後の画面が出てから引く（出たと分からない時も、しばらくしたら引く）
  const [visible, setVisible] = useState<AfterScreen | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(after), SHOWN_WAIT_MS)
    return () => clearTimeout(timer)
  }, [after])
  const ready = visible === after
  // 線は、修正後の画面ごとに、1回だけ
  const [swept, setSwept] = useState<AfterScreen | null>(null)
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setSwept(after), SWEEP_MS)
    return () => clearTimeout(timer)
  }, [after, ready])
  const sweeping = !mismatch && swept !== after
  // 気づきが増えて比べ直している間は、前の結果の枠を出したままにする
  const shown = done && done.before === before && done.after === after ? done.comparison : undefined
  const measure = measureState(mismatch, sweeping, shown)
  const frames = (on: 'prev' | 'next') =>
    measure.state === 'done' ? createElement(AreaFrames, { areas: measure.comparison.areas.filter((area) => area.on === on) }) : null

  return {
    suggested: comparison?.candidates ?? [],
    beforeLayer: frames('prev'),
    afterLayer: frames('next'),
    note: createElement(MeasureNote, { measure }),
    sweep: sweeping && ready ? createElement(Sweep) : null,
    onAfterShown: () => setVisible(after),
    comparison,
    measuring: current === null,
  }
}
