// Worker の /api/places を呼ぶ所。

export type Version = {
  number: number
  kind: string
  fileName: string
  fileUrl: string
  createdAt: string
  createdBy: string
}

export type Place = {
  id: string
  createdAt: string
  createdBy: string
  versions: Version[]
}

/** 場を作れなかった時の理由。too_large は、ファイルが上限より大きい */
export class CreatePlaceError extends Error {
  readonly reason: string
  constructor(reason: string) {
    super(reason)
    this.reason = reason
  }
}

/** 選んだファイルを1つ目の版にして、場を作る。できた場の番号を返す */
export async function createPlace(file: File, name: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch('/api/places', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': file.type,
      // ヘッダーには日本語をそのまま入れられないので、URL 用の形に直して送る
      'X-File-Name': encodeURIComponent(file.name),
      'X-Name': encodeURIComponent(name),
    },
    body: file,
  })
  const data = (await response.json().catch(() => ({}))) as { placeId?: string; error?: string }
  if (!response.ok || !data.placeId) throw new CreatePlaceError(data.error ?? 'failed')
  return data.placeId
}

/** 場を読む。無い場は null */
export async function fetchPlace(placeId: string): Promise<Place | null> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`場を読めませんでした（${response.status}）`)
  return (await response.json()) as Place
}
