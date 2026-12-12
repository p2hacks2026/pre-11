// 動く立ち絵（src/kurame-rig/kurame.js。利用者が用意した試作）の、形の検査。Node だけで動く（DOM は要らない）。
// 作った人の検査（check-rig.mjs）を、この道具の kurame.js を読む形にした物。
// 目の形（両目を、頭の平行移動と回転を引いた相対位置で比べる）、首と手足の関節が離れない事、肌の三角形が裏返らない事、
// 上まぶたが閉じる向きにだけ動く事を確かめる。あわせて、通信・保存・eval が無い事（決まり「案内役」: 何も残さず、通信もしない）を確かめる。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../src/kurame-rig/kurame.js', import.meta.url), 'utf8')

describe('動く立ち絵 kurame.js: 通信・保存・eval が無い', () => {
  it('fetch・XMLHttpRequest・WebSocket・sendBeacon・保存・eval・new Function・import() を使っていない', () => {
    for (const word of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'eval(', 'new Function', 'import(', 'importScripts', 'postMessage', '.src=']) {
      assert.equal(source.includes(word), false, `kurame.js に「${word}」がある`)
    }
  })

  it('window.Kurame だけを置く', () => {
    assert.match(source, /window\.Kurame=\{mount\}/)
    assert.equal((source.match(/\bwindow\.\w+\s*=/g) ?? []).length, 1)
  })

  it('オプション pad・input・track・reach を持つ（箱より広い canvas に重ね、押す・なでるは箱が受ける）', () => {
    assert.match(source, /pad=0,input=canvas,track=input,reach=1/)
  })
})

describe('動く立ち絵 kurame.js: 形の検査', () => {
  const { mesh, lids, lidAt, offset } = runInNewContext(
    source.slice(source.indexOf('const W='), source.indexOf('function makeExpression')) + '\n;({mesh:rig(),lids,lidAt,offset:HEAD_OFFSET})',
  )
  const { vertices, indices, headStart, pose } = mesh

  it('目の形と、関節と、三角形と、上まぶた', () => {
    const eyes = []
    for (let i = headStart * 4; i < vertices.length; i += 4) {
      const x = Math.round(vertices[i + 2] * 2480) + offset
      const y = Math.round(vertices[i + 3] * 3508)
      if (
        [
          [1168, 651],
          [1372, 574],
        ].some(([a, b]) => {
          const dx = x - a
          const dy = y - b
          return Math.abs(0.932 * dx - 0.362 * dy) < 91 && Math.abs(0.362 * dx + 0.932 * dy) < 67
        })
      )
        eyes.push({ i, x, y })
    }
    assert.ok(eyes.length > 400)
    const base = eyes[0]
    let maxError = 0
    let worstPivot = 0
    let folds = 0
    let frames = 0
    for (const pan of [-1, -0.5, 0, 0.5, 1])
      for (const tilt of [-1, 0, 1])
        for (const roll of [-0.09, 0, 0.08, 0.15]) {
          const sway = pan * 0.01
          const bones = pose({
            yaw: 0.152 * pan, pitch: 0.106 * tilt, roll, sway, shift: 4 * pan,
            lift: -8 * tilt, happy: Math.max(0, tilt), arm: 0.075, hair: 0.03, tip: 0.018, tassel: 0.03,
            chest: 0.015 * pan, hips: -0.008 * pan, shoulders: 0.017 * tilt, elbow: 0.072 * pan,
            wrist: 0.12 * pan, thigh: 0.05 * tilt, knee: -0.07 * tilt, ankle: 0.094 * pan,
          })
          const { a: c, b: s } = bones.skull
          for (const { i, x, y } of eyes) {
            const dx = x - base.x
            const dy = y - base.y
            const xError = vertices[i] - vertices[base.i] - (dx * c - dy * s)
            const yError = vertices[i + 1] - vertices[base.i + 1] - (dx * s + dy * c)
            maxError = Math.max(maxError, Math.hypot(xError, yError))
          }
          for (const [a, b, x, y] of [
            ['neck', 'chest', 1348, 829], ['skull', 'neck', 1340, 716],
            ['armL', 'clavicleL', 1060, 971], ['armR', 'clavicleR', 1543, 1015],
            ['foreL', 'armL', 705, 1188], ['foreR', 'armR', 1710, 1386],
            ['handL', 'foreL', 355, 1248], ['handR', 'foreR', 1955, 1704],
            ['thighL', 'pelvis', 970, 1760], ['thighR', 'pelvis', 1252, 1760],
            ['shinL', 'thighL', 1030, 2340], ['shinR', 'thighR', 1378, 2300],
            ['footL', 'shinL', 1180, 2980], ['footR', 'shinR', 1590, 2960],
          ]) {
            const p = bones[a]
            const q = bones[b]
            worstPivot = Math.max(worstPivot, Math.hypot((p.a - q.a) * x - (p.b - q.b) * y + p.x - q.x, (p.b - q.b) * x + (p.a - q.a) * y + p.y - q.y))
          }
          for (let j = 0; j < indices.length; j += 3) {
            const a = indices[j] * 4
            const b = indices[j + 1] * 4
            const d = indices[j + 2] * 4
            const cross = (vertices[b] - vertices[a]) * (vertices[d + 1] - vertices[a + 1]) - (vertices[b + 1] - vertices[a + 1]) * (vertices[d] - vertices[a])
            if (!(cross > 0)) folds++
          }
          frames++
        }
    for (const eye of lids) {
      let last = lidAt(eye, 0)
      for (let step = 1; step <= 48; step++) {
        const next = lidAt(eye, step / 48)
        assert.ok(
          next.every((value, j) => value > last[j]),
          '上まぶたが、閉じる時に上がった',
        )
        last = next
      }
    }
    assert.equal(frames, 60)
    assert.ok(maxError < 0.001, `目の形が、頭の枠から変わった（${maxError}）`)
    assert.ok(worstPivot < 1e-8, `関節が離れた（${worstPivot}）`)
    assert.equal(folds, 0, '肌の三角形が裏返った')
  })
})
