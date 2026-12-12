// 動く HTML の下ごしらえ。App を読み込む前に動かす（entry.jsx が、いちばん先に読み込む）。
// この道具は、HTML の版を閉じた枠（sandbox="allow-scripts"）で動かすので、枠の中では
// 端末の覚え書き（localStorage）に触れず、通信もできず、フォームも送れない。それぞれ、HTML の中の代わりの物にする。
import { createFakeApi } from './fake-api.js'

const live = window.__LIVE__

// この道具は、HTML を入れる時に、load の知らせで一度だけ部品の地図を測る（決まり「気づきが付いてくる」）。
// 画面は load の後に描き終わる事があるので、出そろうまで、知らせを待たせてから出し直す（長くても2秒）
const drawn = () => document.querySelector(live.ready) && [...document.images].every((image) => image.complete)
window.addEventListener(
  'load',
  (event) => {
    if (drawn()) return
    event.stopImmediatePropagation()
    const again = (tries) => (drawn() || tries >= 40 ? window.dispatchEvent(new Event('load')) : setTimeout(again, 50, tries + 1))
    again(0)
  },
  { once: true },
)

// 端末の覚え書き。開き直すと、最初に戻る。keepStorage の時（この道具自身を動かす時。src/live-self/）は、
// 型の差し替え（templates/screens/single-html.mjs の frameShim）が、もう開いている間だけの物にしているので、替えない
if (!live.keepStorage) {
  const memory = new Map(live.name ? [['pre-11:name', live.name]] : [])
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, String(value)),
      removeItem: (key) => void memory.delete(key),
    },
  })
}

// まだ動かせない所を押した時の文
let box
let hide
function say(text) {
  if (!box) {
    box = document.createElement('p')
    box.setAttribute('role', 'status')
    box.dataset.part = 'live-note'
    box.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;margin:0;max-width:calc(100% - 32px);padding:10px 20px;border-radius:999px;background:#282C4A;color:#fff;border:2px solid #ffe14d;font:14px/1.5 system-ui,sans-serif;text-align:center'
    document.body.append(box)
  }
  box.textContent = text
  box.hidden = false
  clearTimeout(hide)
  hide = setTimeout(() => (box.hidden = true), 4000)
}
const notMoving = (what) => `見本の画面なので、${what}は動きません`

// 通信は、/api/ の代わりが受ける。ほかは、HTML の中に入っている物（data: と blob:）だけ読める
const api = createFakeApi(live.sample, { unavailable: () => say(notMoving('この操作')) })
const realFetch = window.fetch.bind(window)
window.fetch = (input, init) => {
  const url = String(input?.url ?? input)
  if (url.startsWith('/api/')) return api(url, init)
  if (url.startsWith('data:') || url.startsWith('blob:')) return realFetch(input, init)
  return Promise.reject(new TypeError('この HTML は、通信しない'))
}

const blocked = [
  ['[data-part="card-solve"]', '解決'],
  ['[data-part="choose-kotlin"]', 'Kotlin の取り込み'],
  ['[data-part="choose-processing"]', 'Processing の取り込み'],
  ['[data-part="create-place"]', '場を作ること'],
  ['a[href^="/api/"]', 'GitHub'],
  ['[data-part="open-url"]', 'GitHub'],
]

// 枠の中では、ファイルを保存できない（直に開いた時は、保存できる）
if (window.parent !== window) blocked.push(['[data-part="handoff-save"]', 'JSON の保存'])

document.addEventListener(
  'click',
  (event) => {
    if (!(event.target instanceof Element)) return
    const found = blocked.find(([selector]) => event.target.closest(selector))
    if (found) {
      event.preventDefault()
      event.stopPropagation()
      say(notMoving(found[1]))
      return
    }
    // 閉じた枠では、フォームは送られず、submit の知らせも出ない。送るボタンを押した時に、知らせだけを出す
    const button = event.target.closest('button, input[type="submit"]')
    if (!button?.form || button.type !== 'submit') return
    event.preventDefault()
    if (!button.form.noValidate && !button.form.reportValidity()) return
    button.form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button }))
  },
  true,
)

// 入力の中で Enter を押した時も、閉じた枠では送るボタンが押されないので、ここで押す（日本語の変換を決める Enter は除く）
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented || !(event.target instanceof HTMLInputElement)) return
  const button = [...(event.target.form?.elements ?? [])].find((one) => one.type === 'submit')
  if (!button) return
  event.preventDefault()
  button.click()
})
