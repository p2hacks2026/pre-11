import { expect, it } from 'vitest'
import { checkMemo, type Line } from '../../shared/notices.ts'
import { resizeSelection, selectionSize, selectLines, translate } from './memo-edit.ts'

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

it('選んだ画像と線だけを共通の中心から拡大・縮小し、元の絵を残す', () => {
  const lines: Line[] = [image, { ...line, points: [[12, 14], [18, 20]] }, line]
  const larger = resizeSelection(lines, [0, 1], 1.25)
  expect(larger[0]).toEqual({ ...image, points: [[7.5, 7.5], [32.5, 32.5]] })
  expect(larger[1]).toEqual({ ...line, width: 3.75, points: [[10, 12.5], [17.5, 20]] })
  expect(larger[2]).toBe(line)
  expect(lines[1].points).toEqual([[12, 14], [18, 20]])
  expect(resizeSelection(larger, [0, 1], .8)).toEqual(lines)
  expect(checkMemo({ lines: larger }).ok).toBe(true)
})

it('紙の端では画像の縦横比を保って内側に寄せ、紙いっぱいで拡大を止める', () => {
  const corner = translate([{ ...image, points: [[10, 10], [30, 20]] }], [0], 70, -10)
  const larger = resizeSelection(corner, [0], 2)
  expect(larger[0].points).toEqual([[60, 0], [100, 20]])
  const full = resizeSelection(larger, [0], 10)
  expect(full[0].points).toEqual([[0, 0], [100, 50]])
  expect(resizeSelection(full, [0], 1.25)).toBe(full)
  expect(checkMemo({ lines: full }).ok).toBe(true)
})

it('端の縦線は太さも紙に収め、太い線の拡大は投稿できる太さで止める', () => {
  const edge: Line = { ...line, points: [[0, 20], [0, 80]] }
  const larger = resizeSelection([edge], [0], 3)
  const box = selectionSize(larger, [0])!
  expect(box.x - box.width / 2).toBeCloseTo(0)
  expect(box.height).toBeCloseTo(100)
  expect(box.y).toBeCloseTo(50)
  const thick = resizeSelection([{ ...line, width: 24 }], [0], 4)
  expect(thick[0].width).toBeCloseTo(50)
  expect(checkMemo({ lines: thick }).ok).toBe(true)
  expect(resizeSelection(thick, [0], 1.25)).toBe(thick)
})

it('縮小を繰り返しても画像はつぶれず、選択なしや無効な倍率では変えない', () => {
  let lines: Line[] = [image]
  for (let i = 0; i < 100; i++) lines = resizeSelection(lines, [0], .8)
  expect(lines[0].points).toEqual([[19, 19], [21, 21]])
  expect(checkMemo({ lines }).ok).toBe(true)
  expect(resizeSelection(lines, [0], .8)).toBe(lines)
  expect(resizeSelection(lines, [], 2)).toBe(lines)
  for (const factor of [0, -1, NaN, Infinity]) expect(resizeSelection(lines, [0], factor)).toBe(lines)
})
