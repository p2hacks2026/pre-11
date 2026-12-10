import type { Line, NoticeInput } from '../../shared/notices.ts'

// Worker の /api/places を呼ぶ所。

/** 置いた気づき。番号は、その場で置いた順に 1 から。versionNumber は、置いた版の番号 */
export type Notice = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  createdAt: string
  createdBy: string
  /** 明かりが点いているか（決まり「明かり」）。置いたばかりの気づきは false */
  lit: boolean
  /** 「!」の数（決まり「「!」を足す」）。置いたばかりの気づきは 1 */
  bangs: number
}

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
  /** 置いた気づき（番号の順） */
  notices: Notice[]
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

/** 気づきを置く。置いた気づき（番号が付いた物）を返す。断られた時は、理由（error の語）を持ったエラーを投げる */
export async function placeNotice(placeId: string, notice: NoticeInput, name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    body: JSON.stringify(notice),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || typeof data.number !== 'number') throw new Error(data.error ?? 'failed')
  return data as Notice
}

/** 明かりを点ける（lit が true）・消す（false）。変えた後の気づきを返す。断られた時は、理由（error の語）を持ったエラーを投げる */
export async function setLight(placeId: string, noticeNumber: number, lit: boolean, name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/light`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    body: JSON.stringify({ lit }),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || typeof data.lit !== 'boolean') throw new Error(data.error ?? 'failed')
  return data as Notice
}

/** 「!」を足す。足した後の気づきを返す（同じ名前の2回目は、数が変わらない気づきが返る）。断られた時は、理由（error の語）を持ったエラーを投げる */
export async function addBang(placeId: string, noticeNumber: number, name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/bangs`, {
    method: 'POST',
    headers: { 'X-Name': encodeURIComponent(name) },
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || typeof data.bangs !== 'number') throw new Error(data.error ?? 'failed')
  return data as Notice
}
