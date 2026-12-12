// この道具自身を、HTML 1枚にして動かす時だけ使う入り口（main.tsx が、組み立ての印 VITE_SCREENS がある時だけ読む）。
// 閉じた枠の中の HTML は通信できないので、/api/ の代わり（scripts/live/）と、見本のデータ（sample.ts）で動かす。
// ふつうの組み立て（npm run build・npm run deploy）には、入らない。
import { saveName } from '../name.ts'
import { SAMPLE_PLACE_ID, sampleHistory, samplePlace } from './sample.ts'
import { SAMPLE_NAME, isKnownScreen, screenOfFrameName } from './screen.ts'

export async function startLiveSelf(): Promise<void> {
  // 代わりの物（scripts/live/setup.js）は、読み込まれる時に、この値を使う。名前は入れておかない（名前の画面から始める）。
  // 端末の覚え書きは、枠の中（blob:）では、型の差し替え（frameShim）が、開いている間だけの物にしている。
  // 枠の外（直に開いた時）は、本物の覚え書きなので、代わりの物に替えて、本物を上書きしない
  const inFrame = location.protocol === 'blob:'
  Object.assign(window, {
    __LIVE__: { start: '/', ready: '[data-screen]', name: '', keepStorage: inFrame, sample: { place: samplePlace, history: sampleHistory } },
  })
  await import('../../scripts/live/setup.js')
  // はじめの「前に入った場」に、見本の場を出す（合言葉 sample01 でも入れる）
  try {
    window.localStorage.setItem('pre-11:recent-places', JSON.stringify([{ placeId: SAMPLE_PLACE_ID, fileName: samplePlace.versions[0].fileName, repo: null }]))
  } catch {
    // 覚えられない時は、前に入った場が出ないだけ
  }
  startOnScreen(inFrame)
}

// 移った先の画面のタブ（枠の名前が pre-11:screen:/path。決まり「移った先の画面」）は、枠の中の覚え書きが空で始まるので、
// そのままだと名前を入れる画面へ移ってしまう。見本の名前を入れて、その path の画面を出す。
// この道具に無い path の時は、はじめの画面から始める（何も出ない画面にしない）。ふつうに開いた時（名前の無い枠）は、何も変えない
function startOnScreen(inFrame: boolean): void {
  const screen = inFrame ? screenOfFrameName(String(window.name ?? '')) : null
  if (screen === null) return
  saveName(SAMPLE_NAME)
  // 枠の中の URL と履歴は、frameShim の物（document.defaultView の方）。React Router は、こちらを読む
  const view = document.defaultView
  if (view && !isKnownScreen(new URL(screen, 'http://app.invalid').pathname)) view.history.replaceState(null, '', '/')
}
