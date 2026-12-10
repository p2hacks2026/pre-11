import { type CandidateNotice, type Comparison, type Pixels, compareVersions } from '../../shared/candidates.ts'

// 画像を2つ比べる Web Worker（決まり「解決の候補」）。大きい画像でも、画面が止まらないように、画面とは別に動かす。
// 受け取る物: { before, after, notices }（before と after は画像のファイル）。返す物: { comparison }（画像を読めなかった時は、比べなかった結果。思っていない失敗の時は null）。

export type CompareImagesRequest = { before: Blob; after: Blob; notices: CandidateNotice[] }
export type CompareImagesResponse = { comparison: Comparison | null }

/** 画像のファイルを、画素にする。読めない時は null */
async function pixelsOf(file: Blob): Promise<Pixels | null> {
  try {
    const bitmap = await createImageBitmap(file)
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) return null
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, canvas.width, canvas.height)
    } finally {
      bitmap.close()
    }
  } catch {
    return null
  }
}

addEventListener('message', (event: MessageEvent<CompareImagesRequest>) => {
  const { before, after, notices } = event.data
  void Promise.all([pixelsOf(before), pixelsOf(after)])
    .then(([prev, next]) => compareVersions({ kind: 'image', pixels: prev }, { kind: 'image', pixels: next }, notices))
    .catch(() => null)
    .then((comparison) => {
      const response: CompareImagesResponse = { comparison }
      postMessage(response)
    })
})
