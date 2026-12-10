import { type ChangeEvent, type PointerEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useMatch, useNavigate, useParams } from 'react-router'
import { CreatePlaceError, type Notice, type Place, type Version, addBang, addVersion, placeNotice } from '../api/places.ts'
import guide from '../../design/guide.png'
import markOff from '../../design/mark-off.png'
import markOn from '../../design/mark-on.png'
import { readName } from '../name.ts'
import type { DetailContext } from './detail-context.ts'
import { bangMessages, beforeBang } from './detail-bang.ts'
import { guideShowMs, showsGuide } from './detail-guide.ts'
import { type CardSide, cardsByVersion } from './review-cards.ts'
import { wordMaxLength } from '../word.ts'
import { type DrawEvent, type Line, type Pen, canDrawOn, draw, pointsAttr, toPoint } from './review-lines.ts'
import { addNotice, beforePlace, messages } from './review-notices.ts'
import { type Pending, afterDraw, afterPlacedPending, noPending, scrollToShow, sketchSide, undoPending } from './review-sketch.ts'
import Sketch, { SketchLine } from './Sketch.tsx'
import { firstPen, penColors, penWidths, withColor, withWidth } from './review-pen.ts'
import styles from './review-page.module.css'
import { usePlace } from './use-place.ts'
import { useRefresh } from './use-refresh.ts'
import GlowLines from './GlowLines.tsx'
import VersionHtml from './VersionHtml.tsx'
import { HTML_SIZES, HTML_TYPE, IMAGE_TYPES } from '../../shared/files.ts'
import { type NoticeOnVersion, leftBehindCount, leftBehindMessage, noticesByVersion } from './review-follow.ts'
import { afterAddFailed, beforeAdd, htmlWidthFor, messages as addMessages } from './review-versions.ts'
import { versionSource } from './version-source.ts'
import { afterImportFailed, latestSource } from './review-latest.ts'
import { GITHUB_LOGIN_URL, GithubError, fetchGithubFile } from '../api/github.ts'
import { refuseReason } from './new-place.ts'

// 画面「レビューの場」。仕様書の表の「見える物」を、レイアウトの絵の並び（上の帯か左の欄、中央に版の面、下の中央に道具の帯）で置く。
// 動き（線を描く、気づきを置く、版を足す、数を数える、など）は、決まりごとの Issue で付ける。
// 下の見本の数と印と線は、場が無い時に、置き場所が見えるようにするための物。本物の場では、置いた気づきを出す。

// 見本の印（消えた見た目と、点いた見た目を1つずつ）。x と y は、版の画面の左上からの割合（%）
const sampleMarks = [
  { noticeId: 1, lit: false, fixed: false, bangs: 1, x: 34, y: 30 },
  { noticeId: 2, lit: true, fixed: true, bangs: 2, x: 70, y: 62 },
]

// 線1本。描き終えた線は変わらないので、なぞっている間に、作り直さない
export const DrawnLine = memo(function DrawnLine({ line }: { line: Line }) {
  return (
    <polyline
      data-part="line"
      points={pointsAttr(line.points)}
      fill="none"
      stroke={line.color}
      strokeWidth={line.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  )
})

// 場を読む所（ReviewPage）と、読んだ結果を描く所（ReviewView）を分ける。
// 描く所は、受け取った物を出すだけなので、「何が出るか」をテストで確かめられる。
export default function ReviewPage() {
  const { placeId } = useParams()
  // 場を読む（決まり「場の作り方」）。場の URL を開けば、どの端末でも、置いてある版と気づきが出る
  const { place, loading, reload } = usePlace(placeId)
  // 開いたままにしていると、1分ごとに読み直す（決まり「更新」）。ほかの人が足した版は、押すまで並べない
  const { shown, newVersion, showNewVersions } = useRefresh(placeId, place)

  // 場ごとに、描く所を作り直す（別の場へ移ったら、前の場の、置く前の線は出さない）
  return (
    <ReviewView
      key={placeId ?? ''}
      placeId={placeId}
      place={shown}
      loading={loading}
      onReload={reload}
      newVersion={newVersion}
      onShowNewVersion={showNewVersions}
    />
  )
}

type ReviewViewProps = {
  /** 場の番号（URL の :placeId） */
  placeId: string | undefined
  /** 読んだ場。無い場と、読めなかった場と、読んでいる間は null */
  place: Place | null
  /** 場を読んでいる間は true */
  loading: boolean
  /** 場を読み直す（直した画面を足した後）。読めなかった時は、エラーを投げる */
  onReload?: () => Promise<void>
  /** ほかの人が足した、まだ並べていない版があるか（決まり「更新」） */
  newVersion?: boolean
  /** 「新しい版があります」を押した時。新しい版を、いちばん右に並べる */
  onShowNewVersion?: () => void
}

// 見本のカード（場が無い時に、置き場所が見えるように出す。左に1つ、右に1つ）
const sampleCards: { side: CardSide; card: CardData }[] = [
  { side: 'left', card: { number: 1, word: '（気づきの一言）', createdBy: '（置いた人の名前）', lit: false, fixed: false, bangs: 1, sketch: [], notice: null } },
  { side: 'right', card: { number: 2, word: '（気づきの一言）', createdBy: '（置いた人の名前）', lit: true, fixed: true, bangs: 2, sketch: [], notice: null } },
]

/** カード1枚に出す物（決まり「気づきのカード」）。notice は、本物の気づき（見本の時は null） */
type CardData = { number: number; word: string; createdBy: string; lit: boolean; fixed: boolean; bangs: number; sketch: Line[]; notice: Notice | null }

/** 印1つ。x と y は、版の画面（HTML の版では、中身の高さいっぱいの層）の左上からの割合（%） */
type Mark = { noticeId: number; lit: boolean; fixed: boolean; bangs: number; x: number; y: number }

/** HTML の版の時は、その幅（決まり「HTML の置き方」）。画像の版では undefined */
const htmlWidthOf = (version: Version | undefined) => (version?.kind === 'html' ? (version.htmlWidth ?? 'phone') : undefined)

/** 場を読んだ結果を受け取って、レビューの場を描く */
export function ReviewView({ placeId, place, loading, onReload, newVersion = false, onShowNewVersion }: ReviewViewProps) {
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`
  const origin = typeof window === 'undefined' ? '' : window.location.origin

  const navigate = useNavigate()
  // 全部の版（古い順）。気づきを置けるのは、いちばん新しい版だけ（決まり「直した画面」）
  const versions = useMemo(() => place?.versions ?? [], [place])
  const latest = versions.at(-1)
  const htmlWidth = htmlWidthOf(latest)

  // 置いた気づき（決まり「気づきの置き方」）。開いた時に読んだ物に、この画面で置いた物を足す
  const [added, setAdded] = useState<Notice[]>([])
  // 上に重ねた気づきの詳細で変えた気づき（明かり、「!」、答え）。後ろの場は読み直さないので、返ってきた気づきで、この画面も変える。
  // 変えた時の場（base）と組で持ち、場を読み直したら（1分ごとの更新や、版を足した後）、読み直した物を使う
  const [changed, setChanged] = useState<{ base: Place | null; notices: Notice[] }>({ base: null, notices: [] })
  // 線をなぞるたびに描き直すので、置いた気づきが変わった時だけ、作り直す。気づきと印は、出ている版ごとに分ける。
  // 付いてきた気づきは、付いてきた版にも出る（決まり「気づきが付いてくる」。線と印は、その版の上の所に動かした物）
  const { allNotices, byVersion } = useMemo(() => {
    const placed = place ? added.reduce(addNotice, place.notices) : []
    const overrides = changed.base === place ? changed.notices : []
    const notices = placed.map((notice) => overrides.find((one) => one.number === notice.number) ?? notice)
    const grouped = new Map<number, { notices: NoticeOnVersion[]; marks: Mark[] }>()
    for (const [versionNumber, list] of noticesByVersion(notices)) {
      grouped.set(versionNumber, {
        notices: list,
        // 印は、線のそばに1つ。明かりは、気づきの明かり（決まり「明かり」。「!」の数が 2 以上で点く。どの版で見ても同じ）。
        // 「直す!」も、気づきの物（決まり「「直す!」」。どの版で見ても同じ）。
        // 「!」の数は、気づきの「!」の数（決まり「「!」を足す」。置いたばかりの気づきは 1）
        marks: list.map(({ notice, mark: [x, y] }) => ({ noticeId: notice.number, lit: notice.lit, fixed: notice.fixed === true, bangs: notice.bangs, x, y })),
      })
    }
    return { allNotices: notices, byVersion: grouped }
  }, [place, added, changed])
  // 気づきの詳細を重ねている間は、後ろの場に、キーボードでも触れない（inert）。見た目と送った位置は、そのまま
  const detailOpen = useMatch('/review/:placeId/detail/:noticeId') !== null
  // 送って変わった気づき（詳細やカードで「!」などを押した後）を、この画面に出す
  const applyChanged = useCallback(
    (notice: Notice) =>
      setChanged((now) => {
        const kept = now.base === place ? now.notices.filter((one) => one.number !== notice.number) : []
        return { base: place, notices: [...kept, notice] }
      }),
    [place],
  )
  // 上に重ねた気づきの詳細へ渡す物（detail-context.ts）。この画面で置いた気づきと、詳細で変えた気づきも入れる
  const detailContext = useMemo<DetailContext>(
    () => ({ place: place ? { ...place, notices: allNotices } : null, loading, onChanged: applyChanged }),
    [place, allNotices, loading, applyChanged],
  )
  // 気づきのカード（決まり「気づきのカード」）。並べている版のうち、その気づきが出ている、いちばん新しい版の横に出る
  const cards = useMemo(() => {
    const shownNumbers = new Set(versions.map((version) => version.number))
    return cardsByVersion(new Map([...byVersion].filter(([number]) => shownNumbers.has(number)).map(([number, group]) => [number, group.notices])))
  }, [byVersion, versions])

  // カードの「!」を足す（決まり「「!」を足す」）。押した時に何をするかの判断は、detail-bang.ts にある（詳細と同じ）
  const banging = useRef(false)
  // 足せなかった時の文。出した時の場（base）と組で持ち、場を読み直したら消す
  const [cardMessage, setCardMessage] = useState<{ number: number; text: string; base: Place | null } | null>(null)
  async function pressCardBang(notice: Notice) {
    const step = beforeBang({ name: readName() ?? '', hasNotice: Boolean(place), sending: banging.current })
    if (step.do === 'none' || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この場に戻る
      navigate(step.to, { state: { from: placePath } })
      return
    }
    banging.current = true
    setCardMessage(null)
    try {
      const after = await addBang(place.id, notice.number, step.name)
      applyChanged(after)
      // 足して明かりが点いた時だけ、足した人の画面に、案内役を出す（決まり「案内役」）
      if (showsGuide(notice.lit, after.lit)) showGuide()
    } catch {
      setCardMessage({ number: notice.number, text: bangMessages.failed, base: place })
    } finally {
      banging.current = false
    }
  }
  // 案内役（決まり「案内役」）。点いた時に出し、3秒で消す。続けて点いた時は、そこから3秒
  const [guideShown, setGuideShown] = useState(false)
  const guideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const alive = useRef(true)
  function showGuide() {
    // 送っている間に画面を離れた時は、出さない（離れた後に時計を作らない）
    if (!alive.current) return
    setGuideShown(true)
    clearTimeout(guideTimer.current)
    guideTimer.current = setTimeout(() => setGuideShown(false), guideShowMs)
  }
  // 画面を離れる時は、消す時計を止める
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clearTimeout(guideTimer.current)
    }
  }, [])
  // 付いてこなかった気づきの数（決まり「気づきが付いてくる」）
  const leftBehind = place ? leftBehindCount(allNotices, latest?.number) : 0
  // 見本（数と印と線）は、本物の場には出さない。読んでいる間も出さない（一瞬だけ見えるのを避ける）
  const sample = !loading && !place
  // 場の数は、その場の全部の版を合わせた数（決まり「数」）
  const allMarks: Mark[] = loading ? [] : place ? [...byVersion.values()].flatMap((group) => group.marks) : sampleMarks
  const noticeCount = place ? allNotices.length : allMarks.length
  // 付いてきた気づきは、いくつの版に出ていても、1つと数える（決まり「気づきが付いてくる」）
  const litCount = place ? allNotices.filter((notice) => notice.lit).length : allMarks.filter((mark) => mark.lit).length
  // 「直す!」が付いた数も、付いてきた気づきは1つと数える（決まり「数」）
  const fixedCount = place ? allNotices.filter((notice) => notice.fixed === true).length : allMarks.filter((mark) => mark.fixed).length

  // 線を描く（決まり「線の描き方」）。なぞった時に何が起きるかの判断は、review-lines.ts の draw にある。
  // 置く前の線は、この端末の中だけにある（ほかの端末には、出ない）。
  // 続けて届く指の動きを、取りこぼさないように、今の状態は ref に持ち、描くための写しを state に持つ。
  // ミニスペースの絵も、置く前は、この端末の中だけにある（決まり「ミニスペース」。判断は review-sketch.ts）
  const pending = useRef<Pending>(noPending)
  const [shown, setShown] = useState<Pending>(noPending)
  const lines = shown.screen.lines
  const current = shown.screen.stroke?.line ?? null
  const sketchLines = shown.sketch.lines
  const sketchCurrent = shown.sketch.stroke?.line ?? null
  // ミニスペースが出る側。画面の上に描き終えた線が無い時は、出ない
  const miniSide = sketchSide(shown.screen)
  function setPending(next: Pending) {
    pending.current = next
    setShown(next)
  }
  // 選んでいるペン（決まり「ペン」）。線は、描き始めた時のペンの色と太さを持つので、変えても前の線は変わらない
  const [pen, setPen] = useState<Pen>(firstPen)

  // 「描く」と「触る」（決まり「描くと触る」）。「触る」の時は、線は出ず、なぞると面が送られ、HTML の中を押せる。
  // 「触る」から「描く」に切り替えると、HTML を最初の状態に戻す（読み直す）。送った位置は、そのまま残る
  const [mode, setMode] = useState<'draw' | 'touch'>('draw')
  const [resetKey, setResetKey] = useState(0)
  function chooseMode(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value === 'touch' ? 'touch' : 'draw'
    if (next === mode) return
    // なぞっている途中の線は、そこでやめる（別の指で切り替えた時に、「触る」の間も線が伸びないように）
    for (const where of ['screen', 'sketch'] as const) {
      const stroke = pending.current[where].stroke
      if (stroke) send({ type: 'cancel', pointerId: stroke.pointerId }, where)
    }
    if (next === 'draw') {
      setResetKey((key) => key + 1)
      // HTML は、読み直し終わるまで描けない（最初の状態に戻る前の画面に、線を置かないように）
      if (htmlWidth) setShownImage('')
    }
    setMode(next)
  }

  // 版の画像が出るまでは、描けない
  const [shownImage, setShownImage] = useState('')
  // 直した画面を足した後、その版が出るまでは描けない（前の版の上に描いた線が、新しい版に付かないように）
  const [waitingFor, setWaitingFor] = useState(0)
  const canDraw = canDrawOn(loading, latest?.fileUrl, shownImage) && (latest?.number ?? 0) >= waitingFor

  /** 起きた事を draw に渡して、状態を進める。where は、画面の上（screen）か、ミニスペースの中（sketch）か。変わったかを返す */
  function send(event: DrawEvent, where: 'screen' | 'sketch' = 'screen'): boolean {
    const next = draw(pending.current[where], event)
    if (next === pending.current[where]) return false
    setPending(afterDraw(pending.current, where, next))
    return true
  }
  // 「1つ戻す」（決まり「描き直し」「ミニスペース」）。画面の上の線とミニスペースの絵のうち、最後に描いた1本を消す。
  // 画面の上の線が全部消えると、ミニスペースも消える。置いた気づきの線は、消えない
  function undo() {
    const next = undoPending(pending.current)
    if (next !== pending.current) setPending(next)
  }
  // 「気づきとして置く」。押した時に何をするかの判断は、review-notices.ts にある
  const [word, setWord] = useState('')
  const [message, setMessage] = useState('')
  const placing = useRef(false)
  async function putNotice() {
    const step = beforePlace({
      lines: pending.current.screen.lines,
      sketch: pending.current.sketch.lines,
      word,
      name: readName() ?? '',
      hasPlace: Boolean(latest),
      placing: placing.current,
    })
    if (step.do === 'none' || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この場に戻る
      navigate(step.to, { state: { from: placePath } })
      return
    }
    placing.current = true
    setMessage('')
    try {
      const notice = await placeNotice(place.id, step.notice, step.name, latest?.number)
      setAdded((list) => addNotice(list, notice))
      // 置いた線と絵は、置く前の物から除く。一言の欄は、送った時のままなら、空にする
      setPending(afterPlacedPending(pending.current, step.notice))
      setWord((current) => (current.trim() === step.notice.word ? '' : current))
    } catch (error) {
      // 置けなかった時は、線と一言を残して、もう一度押せるようにする。描いた後に版が足された時は、そう出す
      setMessage(error instanceof Error && error.message === 'stale_version' ? messages.stale : messages.failed)
    } finally {
      placing.current = false
    }
  }

  // HTML の版の、中身の高さいっぱいの層。線の位置は、この層の中の割合で決める（画像の版では、画面そのもの）
  const layer = useRef<HTMLDivElement>(null)
  const pointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, (layer.current ?? event.currentTarget).getBoundingClientRect())

  // ミニスペースの中をなぞる（決まり「ミニスペース」）。点は、ミニスペースの左上からの割合。画面の上と同じく、「描く」の時だけ
  const sketchPointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
  function startSketch(event: PointerEvent<HTMLDivElement>) {
    if (mode === 'touch') return
    const started = send(
      { type: 'down', pointerId: event.pointerId, point: sketchPointOf(event), pen, canDraw: true, mainButton: event.button === 0, onMark: false },
      'sketch',
    )
    if (!started) return
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      send({ type: 'captureFailed', pointerId: event.pointerId }, 'sketch')
    }
  }
  const sketchHandlers = {
    onPointerDown: startSketch,
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => send({ type: 'move', pointerId: event.pointerId, point: sketchPointOf(event) }, 'sketch'),
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => send({ type: 'up', pointerId: event.pointerId, point: sketchPointOf(event) }, 'sketch'),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => send({ type: 'cancel', pointerId: event.pointerId }, 'sketch'),
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => send({ type: 'leave', pointerId: event.pointerId, point: sketchPointOf(event) }, 'sketch'),
  }

  function startLine(event: PointerEvent<HTMLDivElement>) {
    // 「触る」の時は、線を出さない
    if (mode === 'touch') return
    const started = send({
      type: 'down',
      pointerId: event.pointerId,
      point: pointOf(event),
      pen,
      canDraw,
      mainButton: event.button === 0,
      onMark: event.target instanceof Element && event.target.closest('a') !== null,
    })
    if (!started) return
    try {
      // なぞっている間に、画面の外へ出ても、続きを受け取る
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // 受け取れない時は、画面の外へ出た所で、線を終える
      send({ type: 'captureFailed', pointerId: event.pointerId })
    }
  }

  // 場を開いた時と、版が増えた時は、いちばん新しい版（いちばん右）が見える位置にする（決まり「直した画面」）。
  const board = useRef<HTMLElement>(null)
  // いちばん新しい版の右にカードがあって、面の幅に収まらない時は、画面の左の端が見える所まで戻す（画面を先に見せる）
  useEffect(() => {
    const element = board.current
    if (!element || versions.length === 0) return
    element.scrollLeft = element.scrollWidth
    const screen = element.querySelector('[data-latest="true"] [data-part="version-screen"]')
    if (!screen) return
    const hidden = element.getBoundingClientRect().left - screen.getBoundingClientRect().left
    if (hidden > 0) element.scrollLeft -= hidden + 8
  }, [versions.length])
  // ミニスペースが出た時に、見えている範囲の外（スマホの幅で、面を送らないと見えない所）にあれば、見える所まで面を送る。
  // ミニスペースは、線を描き終えた後にだけ出るので、描いている途中には動かさない。もう見えている時（PC の幅など）は、送らない。
  // 線と印と光る線は、面の中の物なので、送っても、画面とカードからずれない
  useEffect(() => {
    const element = board.current
    const space = element?.querySelector('[data-part="mini-space"]')
    if (!element || !space || miniSide === null) return
    const view = element.getBoundingClientRect()
    const delta = scrollToShow({ left: view.left, right: view.left + element.clientWidth }, space.getBoundingClientRect())
    if (delta !== 0) element.scrollLeft += delta
  }, [miniSide])

  // 「直した画面を足す」（決まり「直した画面」）。選んだ時に何をするかの判断は、review-versions.ts にある
  const versionInput = useRef<HTMLInputElement>(null)
  const [adding, setAdding] = useState(false)
  const [addMessage, setAddMessage] = useState('')
  // この画面で足した版の番号（付いてこなかった気づきの文を、その版が出た時に出すため）
  const [justAdded, setJustAdded] = useState<number | null>(null)
  async function chooseVersion(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    // 同じファイルをもう一度選んでも、選んだことになるように、空にしておく
    event.target.value = ''
    if (!file || !place || adding) return
    const step = beforeAdd(file, readName() ?? '')
    if (step.do === 'show') {
      setAddMessage(step.message)
      return
    }
    if (step.do === 'go') {
      navigate(step.to, { state: { from: placePath } })
      return
    }
    setAdding(true)
    setAddMessage('')
    setNeedLogin(false)
    let number: number
    try {
      number = await addVersion(place.id, step.file, step.name, htmlWidthFor(versions))
    } catch (error) {
      setAddMessage(afterAddFailed(error instanceof CreatePlaceError ? error.reason : 'failed'))
      setAdding(false)
      return
    }
    await showAdded(number)
  }

  // 「最新を取り込む」（決まり「最新を取り込む」）。GitHub から取り込んだ版がある場だけに出る。
  // いちばん新しい「GitHub から取り込んだ版」と同じ所の、今の中身を読み、「直した画面を足す」と同じ道で送る
  const githubSource = latestSource(versions)
  // GitHub でログインしていない人が押した時に、「GitHub でログイン」ボタンを出す
  const [needLogin, setNeedLogin] = useState(false)
  async function importLatest() {
    if (!place || !githubSource || adding) return
    const name = (readName() ?? '').trim()
    if (!name) {
      navigate('/name', { state: { from: placePath } })
      return
    }
    setAdding(true)
    setAddMessage('')
    setNeedLogin(false)
    let number: number
    try {
      const file = await fetchGithubFile(githubSource)
      // 上限より大きい時と、種類が違う時は、送らずに文を出す
      const reason = refuseReason(file)
      if (reason) {
        setAddMessage(reason)
        setAdding(false)
        return
      }
      number = await addVersion(place.id, file, name, htmlWidthFor(versions), githubSource)
    } catch (error) {
      const failed = afterImportFailed(error instanceof CreatePlaceError || error instanceof GithubError ? error.reason : 'failed')
      setAddMessage(failed.message)
      setNeedLogin(failed.login)
      setAdding(false)
      return
    }
    await showAdded(number)
  }

  /** 版が増えた後。足した版が出るまで待ち、その版が見える位置で出す */
  async function showAdded(number: number) {
    // 足した版が出るまでは描けない。置く前の線は、前の版の上に描いた物なので、消す
    setWaitingFor(number)
    setJustAdded(number)
    setPending(noPending)
    try {
      await onReload?.()
    } catch {
      setAddMessage(addMessages.notShown)
    } finally {
      setAdding(false)
    }
  }

  /** カード1枚（決まり「気づきのカード」）。電球を押すと、気づきの詳細が、重ねて出る */
  function cardItem(card: CardData, side: CardSide) {
    const message = cardMessage?.number === card.number && cardMessage.base === place ? cardMessage.text : ''
    return (
      <li key={card.number} className={styles.card} data-part="card" data-side={side} data-notice={card.number}>
        <div className={styles.cardHead}>
          <Link
            to={`${placePath}/detail/${card.number}`}
            className={styles.cardBulb}
            data-part="card-bulb"
            data-lit={card.lit}
            aria-label={`気づき ${card.number} の詳細（${card.lit ? '明かりが点いている' : '明かりが消えている'}）`}
          >
            <img src={card.lit ? markOn : markOff} alt="" />
          </Link>
          <span className={styles.cardNumber} data-part="card-number">
            {card.number}
          </span>
          <span className={styles.cardBangs} data-part="card-bangs" aria-label={`「!」の数 ${card.bangs}`}>
            !{card.bangs}
          </span>
          {card.fixed && (
            <span className={styles.cardFix} data-part="card-fix">
              直す!
            </span>
          )}
        </div>
        {/* ミニスペースの絵（決まり「ミニスペース」）。付いてきた気づきでも、形を変えずに出る */}
        <Sketch lines={card.sketch} label={`気づき ${card.number} のミニスペースの絵`} />
        {card.word && (
          <p className={styles.cardWord} data-part="card-word">
            {card.word}
          </p>
        )}
        <span className={styles.cardAuthor} data-part="card-author">
          {card.createdBy}
        </span>
        {/* 見本のカード（場が無い時）は、押せない */}
        <button
          type="button"
          className={styles.cardBang}
          data-part="card-add-bang"
          disabled={!card.notice}
          onClick={() => card.notice && pressCardBang(card.notice)}
        >
          「!」を足す
        </button>
        <p className={styles.cardMessage} role="alert" data-part="card-message">
          {message}
        </p>
      </li>
    )
  }

  /** 版の片側のカードの列。カードが無い側は、出さない */
  /** ミニスペース（決まり「ミニスペース」）。絵を描く所と、その下の一言の欄 */
  function miniSpace() {
    return (
      <div className={styles.miniSpace} data-part="mini-space">
        <div
          className={mode === 'touch' ? `${styles.sketchArea} ${styles.touching}` : styles.sketchArea}
          data-part="sketch-area"
          role="group"
          aria-label="ミニスペース（絵を描く所）"
          {...sketchHandlers}
        >
          <svg className={styles.lines} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {sketchLines.map((line, index) => (
              <SketchLine key={index} line={line} />
            ))}
            {sketchCurrent && <SketchLine line={sketchCurrent} />}
          </svg>
        </div>
        <label className={styles.word}>
          一言
          <input type="text" name="word" data-part="word" maxLength={wordMaxLength} value={word} onChange={(event) => setWord(event.target.value)} />
        </label>
      </div>
    )
  }

  /** 版の片側の列。ミニスペース（いちばん新しい版の、出る側だけ）と、カード。どちらも無い側は、出さない */
  function sideColumn(list: { side: CardSide; card: CardData }[], side: CardSide, isLatest: boolean) {
    const here = list.filter((one) => one.side === side)
    // 見本では、置き場所が見えるように、左に出す
    const showsMini = isLatest && (sample ? side === 'left' : miniSide === side)
    if (here.length === 0 && !showsMini) return null
    return (
      <div className={styles.side} data-part="side" data-side={side}>
        {showsMini && miniSpace()}
        {here.length > 0 && (
          <ol className={styles.cards} data-part="cards" data-side={side} aria-label={side === 'left' ? '左のカード' : '右のカード'}>
            {here.map(({ card }) => cardItem(card, side))}
          </ol>
        )}
      </div>
    )
  }

  /** 版1つ分。いちばん新しい版の画面の上でだけ、線を描ける */
  function versionCard(version: Version | undefined, isLatest: boolean) {
    const width = htmlWidthOf(version)
    const label = `版 ${version?.number ?? 1}`
    const group = version ? byVersion.get(version.number) : undefined
    const marks = sample ? sampleMarks : (group?.marks ?? [])
    const lit = marks.filter((mark) => mark.lit).length
    const fixed = marks.filter((mark) => mark.fixed).length
    const source = versionSource(version)
    // この版の横に出るカード。左右それぞれ、線の位置が上の物から
    const onThis = version ? cards.get(version.number) : undefined
    const toCard = ({ notice }: { notice: Notice }): CardData => ({
      number: notice.number,
      word: notice.word,
      createdBy: notice.createdBy,
      lit: notice.lit,
      fixed: notice.fixed === true,
      bangs: notice.bangs,
      sketch: notice.sketch ?? [],
      notice,
    })
    const cardList: { side: CardSide; card: CardData }[] = sample
      ? sampleCards
      : [...(onThis?.left ?? []).map((one) => ({ side: 'left' as const, card: toCard(one) })), ...(onThis?.right ?? []).map((one) => ({ side: 'right' as const, card: toCard(one) }))]
    // 画面の上の線と印。HTML の版では、中身と一緒に動く層に置く（決まり「線と画面の位置」）
    const overlay = (
      <>
        <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="画面の上の線">
          {sample && <ellipse cx="22" cy="30" rx="9" ry="12" fill="none" stroke={penColors[0].color} strokeWidth="1" vectorEffect="non-scaling-stroke" />}
          {(group?.notices ?? []).flatMap(({ notice, lines: noticeLines }) => noticeLines.map((line, index) => <DrawnLine key={`${notice.number}-${index}`} line={line} />))}
          {isLatest && lines.map((line, index) => <DrawnLine key={index} line={line} />)}
          {isLatest && current && <DrawnLine line={current} />}
        </svg>
        {marks.map((mark) => (
          <Link
            key={mark.noticeId}
            to={`${placePath}/detail/${mark.noticeId}`}
            className={styles.mark}
            style={{ left: `${mark.x}%`, top: `${mark.y}%` }}
            data-part="mark"
            data-notice={mark.noticeId}
            data-lit={mark.lit}
            data-fixed={mark.fixed}
            aria-label={`気づき ${mark.noticeId}（${mark.lit ? '明かりが点いている' : '明かりが消えている'}、「!」の数 ${mark.bangs}${mark.fixed ? '、「直す!」が付いている' : ''}）`}
          >
            <img src={mark.lit ? markOn : markOff} alt="" />
            <span className={styles.markNumber} data-part="mark-number">
              {mark.noticeId}
            </span>
            <span className={styles.markBangs} data-part="mark-bangs">
              !{mark.bangs}
            </span>
            {/* 「直す!」の札（決まり「「直す!」」）。印のそばに出る */}
            {mark.fixed && (
              <span className={styles.markFix} data-part="mark-fix">
                直す!
              </span>
            )}
          </Link>
        ))}
      </>
    )
    // 前の版の画面では、線を描かない（指やマウスの動きを受け取らない）
    const drawHandlers = isLatest
      ? {
          onPointerDown: startLine,
          onPointerMove: (event: PointerEvent<HTMLDivElement>) => send({ type: 'move', pointerId: event.pointerId, point: pointOf(event) }),
          onPointerUp: (event: PointerEvent<HTMLDivElement>) => send({ type: 'up', pointerId: event.pointerId, point: pointOf(event) }),
          onPointerCancel: (event: PointerEvent<HTMLDivElement>) => send({ type: 'cancel', pointerId: event.pointerId }),
          onPointerLeave: (event: PointerEvent<HTMLDivElement>) => send({ type: 'leave', pointerId: event.pointerId, point: pointOf(event) }),
        }
      : {}
    return (
      <article
        key={version?.number ?? 0}
        className={isLatest && width === 'phone' ? `${styles.version} ${styles.phoneVersion}` : styles.version}
        data-part="version"
        data-latest={isLatest}
      >
        <h2 className={styles.versionHeading} data-part="version-heading">
          <span>{label}</span>
          <span>{`気づき ${marks.length}`}</span>
          <span>{`明かり ${lit}`}</span>
          <span>{`直す! ${fixed}`}</span>
        </h2>
        {source && (
          <p className={styles.versionSource} data-part="version-source">
            <span>GitHub</span>
            <span data-part="version-source-repo">{source.repo}</span>
            <span data-part="version-source-branch">{source.branch}</span>
            <span data-part="version-source-path">{source.path}</span>
            <span data-part="version-source-when">{source.when}</span>
          </p>
        )}
        {/* 画面と、その横のカード。版が並んだ面を送ると、カードも画面と一緒に動く */}
        <div className={styles.versionBody}>
          {sideColumn(cardList, 'left', isLatest)}
          <div className={styles.screenColumn}>
            <div
              className={[styles.screen, version ? styles.hasImage : '', mode === 'touch' ? styles.touching : '', isLatest ? '' : styles.past].filter(Boolean).join(' ')}
              data-mode={mode}
              // HTML は、選んだ幅より大きくはしない（スマホの幅の HTML を、PC で大きく伸ばさない）
              style={width ? { maxWidth: HTML_SIZES[width].width } : undefined}
              data-part="version-screen"
              role="group"
              aria-label={`${label} の画面`}
              {...drawHandlers}
            >
              {version && width && (
                <VersionHtml
                  src={version.fileUrl}
                  width={width}
                  title={`${label} の画面（${version.fileName}）`}
                  touchable={mode === 'touch'}
                  resetKey={resetKey}
                  onLoad={() => {
                    if (isLatest) setShownImage(version.fileUrl)
                  }}
                  layerRef={isLatest ? layer : undefined}
                  lazy={!isLatest}
                >
                  {overlay}
                </VersionHtml>
              )}
              {version && !width && (
                <img
                  className={styles.image}
                  src={version.fileUrl}
                  alt={`${label} の画面（${version.fileName}）`}
                  data-part="version-image"
                  draggable={false}
                  // 前の版は、見える所に近づくまで読まない（いちばん新しい版を先に出す）
                  loading={isLatest ? undefined : 'lazy'}
                  onLoad={() => {
                    if (isLatest) setShownImage(version.fileUrl)
                  }}
                />
              )}
              {!width && overlay}
            </div>
          </div>
          {sideColumn(cardList, 'right', isLatest)}
        </div>
      </article>
    )
  }

  return (
    <>
      <main data-screen="review" className={styles.page} inert={detailOpen}>
        <title>レビューの場</title>

        {/* 場の情報と、数と、場の上のボタン。PC とスマホは上の帯、タブレットは左の細い欄（レイアウトの絵の並び） */}
        <section className={styles.summary} aria-label="この場について">
          <dl className={styles.place}>
            <div>
              <dt>場の URL</dt>
              <dd data-part="place-url">{`${origin}${placePath}`}</dd>
            </div>
            <div>
              <dt>場の合言葉</dt>
              <dd data-part="place-password">{place?.password ?? '--------'}</dd>
            </div>
          </dl>
          <dl className={styles.counts}>
            <div>
              <dt>気づきの数</dt>
              <dd data-part="notice-count">{noticeCount}</dd>
            </div>
            <div>
              <dt>明かりが点いた数</dt>
              <dd data-part="lit-count">{litCount}</dd>
            </div>
            <div>
              <dt>「直す!」が付いた数</dt>
              <dd data-part="fixed-count">{fixedCount}</dd>
            </div>
            <div>
              <dt>付いてこなかった気づきの数</dt>
              <dd data-part="left-behind-count">{leftBehind}</dd>
            </div>
          </dl>
          <div className={styles.placeActions}>
            {/* ほかの人が版を足した時だけ出る（決まり「更新」）。見本の時は、置き場所が見えるように出す */}
            {(newVersion || (!loading && !place)) && (
              <button type="button" className={styles.newVersion} data-part="new-version-notice" onClick={onShowNewVersion}>
                新しい版があります
              </button>
            )}
            <Link to={`${placePath}/history`} className={styles.linkButton} data-part="history">
              変更の履歴
            </Link>
            <button type="button" data-part="add-version" onClick={() => versionInput.current?.click()} disabled={!place || adding}>
              直した画面を足す
            </button>
            <input ref={versionInput} type="file" accept={`${IMAGE_TYPES.join(',')},${HTML_TYPE},.html,.htm`} hidden data-part="version-file" onChange={chooseVersion} />
            {githubSource && (
              <button type="button" data-part="import-latest" onClick={importLatest} disabled={!place || adding}>
                最新を取り込む
              </button>
            )}
            {/* GitHub でログインしていない人が「最新を取り込む」を押した時だけ出る。押すと、GitHub の許可の画面へ移る */}
            {githubSource && needLogin && (
              <a href={GITHUB_LOGIN_URL} className={styles.linkButton} data-part="import-login">
                GitHub でログイン
              </a>
            )}
          </div>
          {/* 新しい版を足した時に、付いてこなかった気づきがあれば、その数を出す */}
          <p className={styles.addMessage} role="status" data-part="left-behind-message">
            {justAdded !== null && justAdded === latest?.number ? leftBehindMessage(leftBehind) : ''}
          </p>
          <p className={styles.addMessage} role="status" data-part="add-version-message">
            {addMessage}
          </p>
        </section>

        {/* 版が、古い順に、左から横に並ぶ面（決まり「直した画面」）。新しい版は、いちばん右 */}
        <section ref={board} className={styles.board} aria-label="版が並ぶ面" data-part="board">
          {place ? versions.map((version, index) => versionCard(version, index === versions.length - 1)) : versionCard(undefined, true)}
          {/* 画面の上の線とカードをつなぐ線、付いてきた気づきの線（決まり「光る線」） */}
          <GlowLines board={board} />
        </section>

        {/* 道具の帯。絵のとおり、下の中央に置き、面を送っても見える */}
        <section className={styles.toolbar} aria-label="描く道具と、気づきを置く">
          <div className={styles.tools}>
            <fieldset className={styles.group} data-part="mode">
              <legend>描くと触る</legend>
              <label>
                <input type="radio" name="mode" value="draw" checked={mode === 'draw'} onChange={chooseMode} />
                描く
              </label>
              <label>
                <input type="radio" name="mode" value="touch" checked={mode === 'touch'} onChange={chooseMode} />
                触る
              </label>
            </fieldset>
            <fieldset className={styles.group} data-part="pen-color">
              <legend>ペンの色</legend>
              {penColors.map(({ name, color }) => (
                <label key={color} className={styles.swatch} style={{ backgroundColor: color }}>
                  <input
                    type="radio"
                    name="pen-color"
                    value={color}
                    checked={pen.color === color}
                    onChange={() => setPen((now) => withColor(now, color))}
                    aria-label={name}
                  />
                </label>
              ))}
            </fieldset>
            <fieldset className={styles.group} data-part="pen-width">
              <legend>ペンの太さ</legend>
              {penWidths.map(({ name, width }) => (
                <label key={width}>
                  <input type="radio" name="pen-width" value={width} checked={pen.width === width} onChange={() => setPen((now) => withWidth(now, width))} />
                  {name}
                </label>
              ))}
            </fieldset>
            <button type="button" data-part="undo" onClick={undo}>
              1つ戻す
            </button>
          </div>
          <div className={styles.actions}>
            {/* 一言の欄は、ミニスペースの下にある（決まり「一言」） */}
            <button type="button" className={styles.placeNotice} data-part="place-notice" onClick={putNotice}>
              気づきとして置く
            </button>
          </div>
          <p className={styles.message} role="alert" data-part="notice-message">
            {message}
          </p>
        </section>
        {/* カードで「!」を足して明かりが点いた時の案内役。画面の右下の端に出て、3秒で消える（決まり「案内役」） */}
        {guideShown && (
          <figure className={styles.guide} data-part="light-guide" role="status" aria-label="明かりが点きました">
            <img src={guide} alt="案内役のキャラクター" width={96} height={96} />
          </figure>
        )}
      </main>
      {/* 気づきの詳細（行き先が detail/:noticeId の時だけ）。場の上に重ねて出る */}
      <Outlet context={detailContext} />
    </>
  )
}
