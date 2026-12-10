import { isDiscordWebhook } from '../shared/discord.ts'

// Discord に知らせを出す（決まり「Discord への知らせ」）。
// 知らせ先を入れて作った場で、場を作った時、気づきを置いた時、答えを置いた時、「直す!」を付けた時、直した画面を足した時、最新を取り込んで版が増えた時に出す。
// 「!」を足した時と、「直す!」を外した時は、出さない。知らせ先を入れていない場では、出さない。
// 知らせが出せなくても、やった事（気づきを置くなど）は、そのまま成り立たせる。知らせ先は秘密なので、記録にも書かない。

/** 知らせる出来事 */
export type DiscordEvent =
  | { kind: 'place_created'; by: string }
  | { kind: 'notice_placed'; by: string; notice: number }
  | { kind: 'answer_placed'; by: string; notice: number }
  | { kind: 'fix_added'; by: string; notice: number }
  | { kind: 'version_added'; by: string; version: number }
  | { kind: 'latest_imported'; by: string; version: number }

/** 何をしたか */
function whatOf(event: DiscordEvent): string {
  switch (event.kind) {
    case 'place_created':
      return '場を作りました（版 1）'
    case 'notice_placed':
      return `気づき ${event.notice} を置きました`
    case 'answer_placed':
      return `気づき ${event.notice} に答えを置きました`
    case 'fix_added':
      return `気づき ${event.notice} に「直す!」を付けました`
    case 'version_added':
      return `直した画面を足しました（版 ${event.version}）`
    case 'latest_imported':
      return `最新を取り込みました（版 ${event.version}）`
  }
}

/** 知らせの文。やった人の名前、何をしたか、場の URL が入る */
export function discordMessage(event: DiscordEvent, placeUrl: string): string {
  return `${event.by} さんが、${whatOf(event)}\n${placeUrl}`
}

/** 場の URL（例: https://…/review/abc）。受けた URL の頭（https://…）を使う */
export function placeUrlOf(request: Request, placeId: string): string {
  return `${new URL(request.url).origin}/review/${encodeURIComponent(placeId)}`
}

/** 知らせを出す。知らせ先を入れていない場では、何もしない。出せなかった時も、エラーは投げない */
export async function notifyDiscord(env: Env, request: Request, placeId: string, event: DiscordEvent): Promise<void> {
  try {
    const place = await env.DB.prepare('SELECT discord_webhook FROM places WHERE id = ?').bind(placeId).first<{ discord_webhook: string | null }>()
    const webhook = place?.discord_webhook
    // 表に入っている物も、形を確かめてから送る（ほかの所へは送らない）
    if (!webhook || !isDiscordWebhook(webhook)) return
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // 名前に @everyone などが入っていても、誰も呼び出さない
      body: JSON.stringify({ content: discordMessage(event, placeUrlOf(request, placeId)), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) console.error(`Discord に知らせを出せなかった（${response.status}）`)
  } catch {
    console.error('Discord に知らせを出せなかった')
  }
}
