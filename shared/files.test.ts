import { describe, expect, it } from 'vitest'
import { IMAGE_HEAD_BYTES, imageTypeOf } from './files.ts'

const pngHead = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const jpegHead = [0xff, 0xd8, 0xff]

describe('画像の種類を、先頭の並びから見分ける', () => {
  it('PNG と JPEG を見分ける', () => {
    expect(imageTypeOf(new Uint8Array([...pngHead, 1, 2, 3]))).toBe('image/png')
    expect(imageTypeOf(new Uint8Array([...jpegHead, 0xe0, 1, 2, 3]))).toBe('image/jpeg')
  })

  it('先頭の並びが、1つでも違えば、画像としない', () => {
    for (const head of [pngHead, jpegHead]) {
      for (let index = 0; index < head.length; index += 1) {
        const broken = new Uint8Array([...head, 1, 2, 3, 4, 5])
        broken[index] ^= 0x01
        expect(imageTypeOf(broken), `${index + 1} 番目を変えた時`).toBeNull()
      }
    }
  })

  it('先頭の並びより短い物と、空の物は、画像としない', () => {
    expect(imageTypeOf(new Uint8Array(pngHead.slice(0, 7)))).toBeNull()
    expect(imageTypeOf(new Uint8Array(jpegHead.slice(0, 2)))).toBeNull()
    expect(imageTypeOf(new Uint8Array())).toBeNull()
  })

  it('見分けに要るバイト数は、PNG の先頭の並びの長さ', () => {
    expect(IMAGE_HEAD_BYTES).toBe(pngHead.length)
  })
})
