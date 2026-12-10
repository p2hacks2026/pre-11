// 場の合言葉の形（決まり「場の URL と合言葉」「途中の場を開く」）。画面と Worker の両方で使う。

/** 合言葉の長さ。道具が決める、英数字8文字 */
export const PASSWORD_LENGTH = 8

/** 入れた合言葉を、表と比べる形にそろえる（前後の空白を除き、英字を小文字に）。合言葉の形でない時は null */
export function normalizePassword(value: string): string | null {
  const password = value.trim().toLowerCase()
  return /^[a-z0-9]{8}$/.test(password) ? password : null
}
