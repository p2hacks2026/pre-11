import { expect, it } from 'vitest'
import { checkMemo, type Line } from '../../shared/notices.ts'
import { selectLines, translate } from './memo-edit.ts'

const line: Line = {color:'#000000', width:3, points:[[10,10],[30,30]]}
const image = {...line, image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
it('囲った線と画像を一緒に紙の端まで動かし、元の絵を残す', () => {
  const lines = [line, image, {...line, points:[[60,60],[70,70]]} as Line]
  const selected = selectLines(lines, [[0,0],[40,0],[40,40],[0,40]])
  expect(selected).toEqual([0,1])
  const moved = translate(lines,selected,-20,100)
  expect(moved[0].points).toEqual([[0,80],[20,100]])
  expect(moved[1].image).toBe(image.image)
  expect(moved[2]).toBe(lines[2])
  expect(line.points[0]).toEqual([10,10])
})
it('挿入画像を保存用に残し、外部 URL や不正な領域を拒む', () => {
  expect(checkMemo({lines:[image]})).toEqual({ok:true,lines:[image]})
  for (const bad of [{...image,image:'https://example.org'}, {...image,points:[[0,0],[0,0]]}]) {
    expect(checkMemo({lines:[bad]}).ok).toBe(false)
  }
})
