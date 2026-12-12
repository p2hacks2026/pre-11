import type { ConsultData, Idea, Suggestion, SuggestionsData } from '../../shared/suggestions.ts'

// Worker の /api/places/:placeId/suggestions を呼ぶ所（決まり「くらめちゃんの提案」）。呼ぶのは、人が「この画面の提案を聞く」を押した時だけ。

/** 断られた時の文（仕様書の通り） */
export const suggestMessages = {
  notConfigured: 'この置き場所では、くらめちゃんの提案を使えません',
  busy: 'くらめちゃんが混んでいます。しばらくしてから、もう一度押してください',
  tooLarge: '画面が大きすぎて、提案を聞けません',
  failed: 'くらめちゃんが、うまく答えられませんでした。もう一度押してください',
  solved: 'この気づきは、もう解決しています',
  gone: 'この気づきは、もう取り下げられています',
}

/** 返事を待つ長さ。置き場所は1分で打ち切るので、それより少し長く */
const WAIT_MS = 65_000

export type Asked = { ok: true; suggestions: Suggestion[] } | { ok: false; message: string }

/** 提案を聞く。signal で、待つのをやめられる。名前は送らない */
export async function askSuggestions(placeId: string, signal?: AbortSignal): Promise<Asked> {
  const stop = new AbortController()
  const giveUp = () => stop.abort()
  const timer = setTimeout(giveUp, WAIT_MS)
  signal?.addEventListener('abort', giveUp)
  try {
    // 本文は無いが、この頭が無いと断られる（ほかのサイトから呼べないように）
    const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/suggestions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal })
    const data = (await response.json()) as Partial<SuggestionsData> & { error?: string }
    if (response.ok && Array.isArray(data.suggestions) && data.suggestions.length > 0) return { ok: true, suggestions: data.suggestions }
    if (data.error === 'suggest_not_configured') return { ok: false, message: suggestMessages.notConfigured }
    if (response.status === 429) return { ok: false, message: suggestMessages.busy }
    if (response.status === 413) return { ok: false, message: suggestMessages.tooLarge }
    return { ok: false, message: suggestMessages.failed }
  } catch {
    return { ok: false, message: suggestMessages.failed }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', giveUp)
  }
}

/** 断られた時の文（鍵・回数・大きさは提案と同じ。解決済みと取り下げ済みは、相談だけ）。断られていない時は null */
function refusedMessage(response: Response, error: string | undefined): string | null {
  if (error === 'suggest_not_configured') return suggestMessages.notConfigured
  if (response.status === 429) return suggestMessages.busy
  if (response.status === 413) return suggestMessages.tooLarge
  if (response.status === 409) return suggestMessages.solved
  if (response.status === 404 && error === 'not_found') return suggestMessages.gone
  return null
}

export type Consulted = { ok: true; ideas: Idea[] } | { ok: false; message: string }

/** 気づき1つの直し方を相談する（決まり「くらめちゃんに相談」）。呼ぶのは、人が「この気づきの直し方を聞く」を押した時だけ。名前は送らない */
export async function consultNotice(placeId: string, number: number, signal?: AbortSignal): Promise<Consulted> {
  const stop = new AbortController()
  const giveUp = () => stop.abort()
  const timer = setTimeout(giveUp, WAIT_MS)
  signal?.addEventListener('abort', giveUp)
  try {
    const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${number}/consult`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal })
    const data = (await response.json()) as Partial<ConsultData> & { error?: string }
    if (response.ok && Array.isArray(data.ideas) && data.ideas.length > 0) return { ok: true, ideas: data.ideas }
    return { ok: false, message: refusedMessage(response, data.error) ?? suggestMessages.failed }
  } catch {
    return { ok: false, message: suggestMessages.failed }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', giveUp)
  }
}
