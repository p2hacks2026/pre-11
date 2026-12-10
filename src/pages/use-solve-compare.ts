import type { ReactNode } from 'react'
import type { HtmlWidth } from '../../shared/files.ts'
import type { GithubSource } from '../../shared/github.ts'
import type { Version } from '../api/places.ts'
import type { BulbOnScreen } from './review-bulbs.ts'

// 「解決する気づきを選ぶ」で、前の画面と修正後の画面を比べた結果を受け取る口。
// 今は、何も比べない。決まり「解決の候補」（Issue #133）と「測っている所」（Issue #142）が、ここの中身を足す。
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
}

const nothing: SolveCompare = { suggested: [], beforeLayer: null, afterLayer: null, note: null }

export function useSolveCompare(_input: CompareInput): SolveCompare {
  return nothing
}
