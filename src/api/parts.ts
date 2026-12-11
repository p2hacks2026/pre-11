import type { PartsData } from '../../shared/parts.ts'

// Worker の /api/places/:placeId/parts を呼ぶ所（決まり「AI に渡す」）。

/** 解決していない気づきに結び付いた部品を読む。読めなかった時は、エラーを投げる */
export async function fetchParts(placeId: string): Promise<PartsData> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/parts`)
  if (!response.ok) throw new Error(`部品を読めませんでした（${response.status}）`)
  const data = (await response.json()) as Partial<PartsData>
  if (typeof data.versionNumber !== 'number' || !Array.isArray(data.parts)) throw new Error('部品を読めませんでした')
  return data as PartsData
}
