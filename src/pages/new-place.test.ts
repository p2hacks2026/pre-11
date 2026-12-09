import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { refuseReason } from './new-place.ts'

describe('選んだファイルの確かめ（決まり「場の作り方」）', () => {
  it('何も選んでいない時は、「画像か HTML を選んでください」', () => {
    expect(refuseReason(null)).toBe('画像か HTML を選んでください')
  })

  it('上限より大きいファイルは、「ファイルが大きすぎます」', () => {
    expect(refuseReason({ size: MAX_FILE_BYTES + 1, type: 'image/png' })).toBe('ファイルが大きすぎます')
  })

  it('上限は 75MB。ちょうどの大きさは、受け取る', () => {
    expect(MAX_FILE_BYTES).toBe(75 * 1024 * 1024)
    expect(refuseReason({ size: MAX_FILE_BYTES, type: 'image/png' })).toBeNull()
  })

  it('PNG と JPEG は、受け取る', () => {
    expect(refuseReason({ size: 10, type: 'image/png' })).toBeNull()
    expect(refuseReason({ size: 10, type: 'image/jpeg' })).toBeNull()
  })

  it('画像でない物は、選んでいない時と同じ文', () => {
    expect(refuseReason({ size: 10, type: 'application/pdf' })).toBe('画像か HTML を選んでください')
  })
})
