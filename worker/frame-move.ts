import { FRAME_MESSAGE } from '../shared/frame.ts'

// 決まり「リンクで移る」: HTML のスクリプトが行き先を変えた時（location.href = … など）は、枠の中では止められない。
// 枠の中の HTML には、相対の行き先が /api/frame-move/ の下になるように <base> を足してある（src/pages/html-frame.ts）。
// 移った先のここで、移った先の URL を、枠の外（レビューの場）へ知らせる。外は、それを見て、タブを替えるか、元の画面に戻す。
// 返す物は、いつも同じ（URL の中身を、ページに書き込まない）。HTML と同じく、閉じた所（sandbox）で動かす。

const page = `<!doctype html><meta charset="utf-8"><title>-</title><script>parent.postMessage({kind:'${FRAME_MESSAGE}',moved:location.href},'*')</script>`

/** GET /api/frame-move/…（どの場所でも、同じ物を返す） */
export function frameMove(request: Request): Response {
  if (request.method !== 'GET') return Response.json({ error: 'not_found' }, { status: 404 })
  return new Response(page, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // 閉じた所で動かし、このページの中の、短いスクリプト1つだけを動かす。ほかの物は読ませない
      'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'",
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
