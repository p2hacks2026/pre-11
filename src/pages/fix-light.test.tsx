import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

// 決まり「明かり」（7版）。明かりを、手で点けたり消したりするボタンは無い

describe('明かりを手で点ける・消すボタンは、どの画面にも無い（AT-3）', () => {
  const paths = ['/', '/new', '/github', '/help', '/review/abc123', '/review/abc123/detail/1', '/review/abc123/history']
  it.each(paths)('%s', (path) => {
    const html = renderToString(
      <StaticRouter location={path}>
        <App />
      </StaticRouter>,
    )
    expect(html).not.toContain('明かりを点ける')
    expect(html).not.toContain('明かりを消す')
    expect(html).not.toMatch(/data-part="light-(on|off)"/)
  })
})
