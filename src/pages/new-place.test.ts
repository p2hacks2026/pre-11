import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { afterChoose, afterFailed, beforeCreate, keptWidthOf, latestWidthOf, refuseNewReason, reviewPath } from './new-place.ts'

describe('選んだファイルの確かめ（決まり「場の作り方」）', () => {
  it('何も選んでいない時は、「画像か HTML か Kotlin か Processing を選んでください」', () => {
    expect(refuseNewReason(null)).toBe('画像か HTML か Kotlin か Processing を選んでください')
  })

  it('上限より大きいファイルは、「ファイルが大きすぎます」', () => {
    expect(refuseNewReason({ size: MAX_FILE_BYTES + 1, type: 'image/png' })).toBe('ファイルが大きすぎます')
  })

  it('上限は 75MB。ちょうどの大きさは、受け取る', () => {
    expect(MAX_FILE_BYTES).toBe(75 * 1024 * 1024)
    expect(refuseNewReason({ size: MAX_FILE_BYTES, type: 'image/png' })).toBeNull()
  })

  it('PNG と JPEG は、受け取る', () => {
    expect(refuseNewReason({ size: 10, type: 'image/png' })).toBeNull()
    expect(refuseNewReason({ size: 10, type: 'image/jpeg' })).toBeNull()
  })

  it('画像でない物は、選んでいない時と同じ文', () => {
    expect(refuseNewReason({ size: 10, type: 'application/pdf' })).toBe('画像か HTML か Kotlin か Processing を選んでください')
  })
})

const png = { size: 10, type: 'image/png', name: '画面.png' }
const tooLarge = { size: MAX_FILE_BYTES + 1, type: 'image/png', name: '大きい.png' }
const pdf = { size: 10, type: 'application/pdf', name: '資料.pdf' }

describe('ファイルを選んだ時（決まり「場の作り方」）', () => {
  it('受け取れるファイルは、選んだ物になり、文は出ない', () => {
    expect(afterChoose(png)).toEqual({ file: png, message: '' })
  })

  it('上限より大きいファイルは、選んだ物にならず、「ファイルが大きすぎます」と出る', () => {
    expect(afterChoose(tooLarge)).toEqual({ file: null, message: 'ファイルが大きすぎます' })
  })

  it('画像でない物は、選んだ物にならず、「画像か HTML か Kotlin か Processing を選んでください」と出る', () => {
    expect(afterChoose(pdf)).toEqual({ file: null, message: '画像か HTML か Kotlin か Processing を選んでください' })
  })
})

describe('「場を作る」を押した時（決まり「場の作り方」）', () => {
  it('何も選んでいない時は、送らずに、「画像か HTML か Kotlin か Processing を選んでください」と出す', () => {
    expect(beforeCreate(null, '見る人')).toEqual({ do: 'show', message: '画像か HTML か Kotlin か Processing を選んでください' })
  })

  it('受け取れないファイルを持っていた時も、送らずに、文を出す', () => {
    expect(beforeCreate(tooLarge, '見る人')).toEqual({ do: 'show', message: 'ファイルが大きすぎます' })
    expect(beforeCreate(pdf, '見る人')).toEqual({ do: 'show', message: '画像か HTML か Kotlin か Processing を選んでください' })
  })

  it('名前を入れていない端末は、送らずに、名前を入れる画面へ移る', () => {
    expect(beforeCreate(png, '')).toEqual({ do: 'go', to: '/name' })
    expect(beforeCreate(png, '   ')).toEqual({ do: 'go', to: '/name' })
  })

  it('何も選んでいない時は、名前が無くても、先に文を出す', () => {
    expect(beforeCreate(null, '')).toEqual({ do: 'show', message: '画像か HTML か Kotlin か Processing を選んでください' })
  })

  it('画像を選んでいて、名前がある時は、その画像と名前を送る', () => {
    expect(beforeCreate(png, ' 見る人 ')).toEqual({ do: 'send', file: png, name: '見る人' })
  })
})

describe('場を作った後（決まり「場の作り方」）', () => {
  it('場ができた時の行き先は、その場の、レビューの場', () => {
    expect(reviewPath('abc123')).toBe('/review/abc123')
  })

  it('場の番号に # や / が入っていても、行き先が壊れない', () => {
    expect(reviewPath('a#b/c')).toBe('/review/a%23b%2Fc')
  })

  it('上限より大きいと断られた時は、「ファイルが大きすぎます」と出す', () => {
    expect(afterFailed('too_large')).toEqual({ message: 'ファイルが大きすぎます', keepFile: true })
  })

  it('中身が画像でないと断られた時は、選んでいない形に戻して、「画像か HTML か Kotlin か Processing を選んでください」と出す', () => {
    expect(afterFailed('unsupported_type')).toEqual({ message: '画像か HTML か Kotlin か Processing を選んでください', keepFile: false })
  })

  it('ほかの失敗は、選んだ物を覚えたまま、「場を作れませんでした」と出す', () => {
    for (const reason of ['failed', 'no_file', '']) {
      expect(afterFailed(reason), reason).toEqual({ message: '場を作れませんでした', keepFile: true })
    }
  })
})

describe('Discord の知らせ先（決まり「Discord への知らせ」）', () => {
  const hook = 'https://discord.com/api/webhooks/123/test-token'

  it('入れていない時と、Discord の Webhook の形の時は、そのまま場を作る', () => {
    expect(beforeCreate(png, '見る人', '')).toEqual({ do: 'send', file: png, name: '見る人' })
    expect(beforeCreate(png, '見る人', `  ${hook} `)).toEqual({ do: 'send', file: png, name: '見る人' })
  })

  it('形が違う時は、送らずに、文を出す。Worker に断られた時も、同じ文を出し、選んだ物は残す', () => {
    const shown = beforeCreate(png, '見る人', 'https://example.com/hook')
    expect(shown).toEqual({ do: 'show', message: expect.stringContaining('Webhook') })
    expect(afterFailed('bad_discord')).toEqual({ message: expect.stringContaining('Webhook'), keepFile: true })
  })
})

describe('名前を入れる画面をはさんで戻った時と、「＋」の幅', () => {
  it('持って戻った幅を読む。形が違う物は使わない', () => {
    expect(keptWidthOf({ htmlWidth: 'pc' })).toBe('pc')
    expect(keptWidthOf(null)).toBeNull()
    expect(keptWidthOf({ htmlWidth: 'wide' })).toBeNull()
  })

  it('元の場のいちばん新しい版の幅を使う', () => {
    expect(latestWidthOf({ versions: [{ htmlWidth: 'phone' }, { htmlWidth: 'pc' }] })).toBe('pc')
    expect(latestWidthOf({ versions: [{ htmlWidth: 'pc' }, {}] })).toBeNull()
    expect(latestWidthOf(null)).toBeNull()
  })
})
