import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import CopyUrl from './CopyUrl.tsx'
import { copyMessageMs, copyMessages, copyUrl } from './copy-url.ts'

// 決まり「場の URL と合言葉」: 場の URL の隣の「コピー」

describe('copyUrl', () => {
  it('書けた時は true。書いた物は、渡した URL そのもの', async () => {
    const writeText = vi.fn(async () => {})
    expect(await copyUrl('https://example.test/review/abc12345', { writeText })).toBe(true)
    expect(writeText).toHaveBeenCalledExactlyOnceWith('https://example.test/review/abc12345')
  })

  it('書けなかった時（ブラウザが許さない時）は false', async () => {
    const writeText = vi.fn(async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    expect(await copyUrl('https://example.test/review/abc12345', { writeText })).toBe(false)
  })

  it('クリップボードの口が無い時（許されない所）も false', async () => {
    expect(await copyUrl('https://example.test/review/abc12345', undefined)).toBe(false)
  })

  it('文は、仕様書の文のとおり。出している長さは2秒', () => {
    expect(copyMessages.copied).toBe('コピーしました')
    expect(copyMessages.failed).toBe('コピーできませんでした')
    expect(copyMessageMs).toBe(2000)
  })
})

describe('CopyUrl の部品', () => {
  const html = renderToString(<CopyUrl url="https://example.test/review/abc12345" />)

  it('「コピー」ボタンがあり、押すまで、文は出ない（文の置き場所は、読み上げのために、いつもある）', () => {
    expect(html).toMatch(/<button type="button"[^>]*data-part="place-url-copy"[^>]*>コピー<\/button>/)
    expect(html).toMatch(/<span[^>]*role="status"[^>]*data-part="place-url-copy-message"[^>]*><\/span>/)
    expect(html).not.toContain(copyMessages.copied)
    expect(html).not.toContain(copyMessages.failed)
  })
})
