import artUrl from '../../design/guide-rig.webp'
import type { KurameApi } from './kurame.d.ts'

// 動く立ち絵の仕組み（kurame.js）と、元の絵（design/guide-rig.webp）を、後から読む。
// KurameRig.tsx が import() で呼ぶので、はじめの画面の読み込みには入らない（別のかたまりになる）。
// 読み込みはブラウザの中だけ（テストとサーバーでは呼ばない）。
let loading: Promise<{ api: KurameApi; image: HTMLImageElement }> | undefined

export function loadKurame() {
  loading ??= (async () => {
    // kurame.js は、読むと window.Kurame を置く（副作用のあるスクリプト）
    await import('./kurame.js')
    const api = window.Kurame
    if (!api) throw new Error('kurame.js が window.Kurame を置かなかった')
    const image = new Image()
    image.decoding = 'async'
    image.src = artUrl
    await image.decode()
    return { api, image }
  })()
  // 失敗した時は、次に呼んだ時にやり直せるようにする
  loading.catch(() => {
    loading = undefined
  })
  return loading
}
