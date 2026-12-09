import { IMAGE_TYPES, MAX_FILE_BYTES } from '../../shared/files.ts'

// 画面「新しく始める」で出す文と、選んだファイルの確かめ（決まり「場の作り方」）。

export const messages = {
  nothingChosen: '画像か HTML を選んでください',
  tooLarge: 'ファイルが大きすぎます',
  failed: '場を作れませんでした',
}

type ChosenFile = { size: number; type: string }

/** 選んだファイルを、受け取れるか。受け取れない時は、出す文を返す。受け取れる時は null */
export function refuseReason(file: ChosenFile | null): string | null {
  if (!file) return messages.nothingChosen
  if (file.size > MAX_FILE_BYTES) return messages.tooLarge
  if (!IMAGE_TYPES.includes(file.type)) return messages.nothingChosen
  return null
}
