import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// 夜の街のビルの形（src/pages/night-city.ts の SHAPES）に使う屋上の形と壁の濃淡には、CSS の規則がある（綴りの違いに気づけるように）

const ts = readFileSync(new URL('../src/pages/night-city.ts', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/pages/night-city.module.css', import.meta.url), 'utf8')

describe('夜の街の CSS', () => {
  it('SHAPES の屋上の形ごとに、屋上の規則がある', () => {
    const roofs = new Set([...ts.matchAll(/roof: '([a-z]+)'/g)].map((one) => one[1]))
    assert.ok(roofs.size >= 4)
    for (const roof of roofs) assert.ok(css.includes(`.building[data-roof='${roof}']::before`), roof)
  })

  it('SHAPES の壁の濃淡（0 以外）ごとに、規則がある', () => {
    const tones = new Set([...ts.matchAll(/tone: ([0-9])/g)].map((one) => one[1]).filter((one) => one !== '0'))
    assert.ok(tones.size >= 2)
    for (const tone of tones) assert.ok(css.includes(`.building[data-tone='${tone}']`), tone)
  })
})
