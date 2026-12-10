// Discord の知らせ先の形（決まり「Discord への知らせ」）。画面と Worker の両方で使う。

/** 受け付ける知らせ先（Discord の Webhook の URL）の形。ほかの所へは、送らない */
const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d{1,30}\/[A-Za-z0-9_-]{1,200}$/

/** 知らせ先として受け付けるか。空は「入れていない」 */
export function isDiscordWebhook(value: string): boolean {
  return WEBHOOK.test(value)
}
