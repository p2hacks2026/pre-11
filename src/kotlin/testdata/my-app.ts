// 試験用の Android のプロジェクトの zip（画像、strings.xml、assets、test フォルダの壊れたファイル入り）
import dataUrl from './MyApp.zip?inline'

export async function myAppZip(): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await fetch(dataUrl)).arrayBuffer())
}
