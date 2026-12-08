// 画面（src/）のファイルは、Cloudflare が先に返す。ここに来るのは、それ以外（/api/ など）。
// データの出し入れは、決まりごとの Issue で作る。D1 は env.DB、R2 は env.FILES で使う。
export default {
  fetch() {
    return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
