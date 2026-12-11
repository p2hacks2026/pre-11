import type { Suggestion, SuggestionsData } from '../../shared/suggestions.ts'

// Worker の /api/places/:placeId/suggestions を呼ぶ所（決まり「クラメちゃんの提案」）。呼ぶのは、人が「この画面の提案を聞く」を押した時だけ。

/** 断られた時の文（仕様書の通り） */
export const suggestMessages = {
  notConfigured: 'この置き場所では、クラメちゃんの提案を使えません',
  busy: 'クラメちゃんが混んでいます。しばらくしてから、もう一度押してください',
  tooLarge: '画面が大きすぎて、提案を聞けません',
  failed: 'クラメちゃんが、うまく答えられませんでした。もう一度押してください',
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
