import addNoticeImage from '../../design/add-notice.png'
import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useMatch, useNavigate, useParams } from 'react-router'
import carryOff from '../../design/guide-carry-off.png'
import { HTML_SIZES, HTML_TYPE } from '../../shared/files.ts'
import { anchorPart } from '../../shared/follow.ts'
import type { Layout, Part } from '../../shared/layout.ts'
import type { Line, Point } from '../../shared/notices.ts'
import { type Notice, type Place, type Version, addMemo, createPlace, placeNotice, screenOfVersion } from '../api/places.ts'
import { readName } from '../name.ts'
import AiHandoff, { handoffOpen } from './AiHandoff.tsx'
import Kurame from './Kurame.tsx'
import { BulbMark } from './Bulb.tsx'
import BulbLinks from './BulbLinks.tsx'
import { mergeTalk } from './card-talk.ts'
import { carryBounce, PLACE_CARRY_MS, reducedMotion } from './motion.ts'
import { BangButton, CardReplyForm, CardTalkBody, ReplyButton } from './CardTalk.tsx'
import CardWithdraw, { WithdrawButton } from './CardWithdraw.tsx'
import CopyUrl from './CopyUrl.tsx'
import CardButton from './CardButton.tsx'
import CardIcon, { CardBulb } from './CardIcons.tsx'
import CardTools from './CardTools.tsx'
import { ConsultButton, ConsultPanel, useConsult } from './CardConsult.tsx'
import CityCarry, { type CarriedBulb } from './CityCarry.tsx'
import SolveCheer from './SolveCheer.tsx'
import SoundToggle from './SoundToggle.tsx'
import { playSound } from '../sound.ts'
import type { DetailContext } from './detail-context.ts'
import DraftCard from './DraftCard.tsx'
import { type MoveReport, moveTarget } from './link-move.ts'
import { withPostedSketches } from './mini-memo.ts'
import MiniMemo from './MiniMemo.tsx'
import { reviewPath } from './new-place.ts'
import { addCarried } from './night-city.ts'
import NightCity from './NightCity.tsx'
import PlaceTabs from './PlaceTabs.tsx'
import { type BulbOnScreen, type Draft, beforePut, bulbLine, bulbMessages, bulbsOnLatest, countNotices, pointOn } from './review-bulbs.ts'
import { addNotice, stillThere, withoutGone } from './review-notices.ts'
import { addTarget, screenMessages, screenTarget } from './screen-move.ts'
import { type ImageSize, keptScroll, screenStyleOf } from './roomy-screen.ts'
import { tabsWithCount } from './review-tabs.ts'
import styles from './review-page.module.css'
import { solveMessages } from './review-solve.ts'
import SolveFlow, { type Solved } from './SolveFlow.tsx'
import SolveShow from './SolveShow.tsx'
import { useCardTalk } from './use-card-talk.ts'
import { useWork } from './use-work.ts'
import { usePlace } from './use-place.ts'
import { enterPlace } from '../recent-places.ts'
import { useRefresh } from './use-refresh.ts'
import { versionSource } from './version-source.ts'
import VersionHtml from './VersionHtml.tsx'
import { withWorking } from './work.ts'
import { switchInCardsPlace, useCardsBeside } from './use-cards-beside.ts'
import WorkTag, { WorkStartButton, WorkStopButton } from './WorkTag.tsx'

// 画面「レビューの場」（7版）。いちばん新しい版の画面1つと、その上の電球と、気づきごとのカードを出す。
// 並び（決まり「レビューの場の並び」）: 幅が広い時は、画面が左、カードが右で、電球とカードを線でつなぐ。幅が狭い時は、画面が上、カードが下で、線は出ない。
// 上の帯の下に、つながった場のタブ（決まり「タブ」。PlaceTabs.tsx）。カードのボタンが並ぶ所は card-tools、札の置き場所は card-tags。
// カードの「たしかに」「返信」「ほか N 件の返信を表示」は CardTalk.tsx。
// カードの「解決」を押すと、SolveFlow.tsx が上に重ねて出る。解決にできたら、SolveShow.tsx の演出が出る。
// 下には夜の街（NightCity.tsx）。演出の後、案内役が解決した電球を運んで（CityCarry.tsx）、窓が灯る。
// 計算（電球の所、カードの順、数、置く時の判断）は、review-bulbs.ts にある。

// 場を読む所（ReviewPage）と、読んだ結果を描く所（ReviewView）を分ける。
// 描く所は、受け取った物を出すだけなので、「何が出るか」をテストで確かめられる。
export default function ReviewPage() {
  const { placeId } = useParams()
  // 場を読む（決まり「場の作り方」）。場の URL を開けば、どの端末でも、置いてある版と気づきが出る
  const { place, loading, reload } = usePlace(placeId)
  // 開いたままにしていると、15秒ごとに読み直す（決まり「更新」。画面に出ていない間は読まない）。ほかの人が足した版は、押すまで差し替えない
  const { shown, newVersion, showNewVersions, readAt } = useRefresh(placeId, place)
  // 場が出たら、端末が覚える（決まり「前に入った場」。タブを替えて出た場は、覚えない）。
  // 読み直した場（shown）で呼ぶので、開いている間にほかの人が足したタブへ替えても、覚えない
  useEffect(() => {
    if (shown) enterPlace(shown)
  }, [shown])

  // 場ごとに、描く所を作り直す（別の場へ移ったら、前の場の、置く途中の電球は出さない）
  return (
    <ReviewView
      key={placeId ?? ''}
      placeId={placeId}
      place={shown}
      loading={loading}
      onReload={reload}
      newVersion={newVersion}
      onShowNewVersion={showNewVersions}
      readAt={readAt}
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
  /** 場を読み直す（解決にした後）。読めなかった時は、エラーを投げる */
  onReload?: () => Promise<void>
  /** ほかの人が足した、まだ出していない版があるか（決まり「更新」） */
  newVersion?: boolean
  /** 場を読み直し始めた時刻（読み直していない時は null）。決まり「取り下げる」で、この画面で置いた気づきが、ほかの人に取り下げられたかを分ける */
  readAt?: number | null
  /** 「画面が新しくなりました」を押した時。画面を、新しい版に差し替える */
  onShowNewVersion?: () => void
}

/** 見本の気づき（場が無い時に、電球とカードの置き場所が見えるように出す） */
const sampleNotice: Notice = {
  number: 1,
  versionNumber: 1,
  lines: [],
  word: '（気づきの一言）',
  createdAt: '',
  createdBy: '（置いた人の名前）',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
}
const sampleBulbs: BulbOnScreen[] = [{ notice: sampleNotice, point: [34, 30] }]

/** HTML の版の時は、その幅（決まり「HTML の置き方」）。画像の版では undefined */
const htmlWidthOf = (version: Version | undefined) => (version?.kind === 'html' ? (version.htmlWidth ?? 'phone') : undefined)

/** 電球を運ぶ動きの長さ（決まり「案内役」） */
const CARRY_MS = PLACE_CARRY_MS

/** 電球を抱えた絵（design/guide-carry-off.png。768 四方）の出す大きさと、その中で電球の真ん中にあたる所（画面の上の px）。
 * 電球の真ん中が、押した所に着く */
const CARRY_SIZE = 96
const CARRY_BULB: Point = [23, 60]

/** HTML が移ろうとした時の文を、出しておく長さ（決まり「リンクで移る」） */
const MOVE_NOTE_MS = 6000

/** 場を読んだ結果を受け取って、レビューの場を描く */
export function ReviewView({ placeId, place, loading, onReload, newVersion = false, onShowNewVersion, readAt = null }: ReviewViewProps) {
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const navigate = useNavigate()

  // レビューの場に出す画面は、いちばん新しい版の1つだけ（決まり「レビューの場の並び」）
  const latest = place?.versions.at(-1)
  const htmlWidth = htmlWidthOf(latest)

  // 置いた気づき。開いた時に読んだ物に、この画面で置いた物を足す
  const [added, setAdded] = useState<Notice[]>([])
  // この画面で置いた時刻（番号ごと）
  const placedAt = useRef(new Map<number, number>())
  // カードの「たしかに」「返信」「ほか N 件の返信を表示」（決まり「気づきのカード」「返信をひらく」）。この画面での変更を、読んだ気づきに重ねる
  const talk = useCardTalk(place?.id, placePath)
  // この画面で「のせる」を押して返ってきたミニメモの絵（カードにも、ひらいた所にも、詳細にも、これを重ねて出す）
  const [postedSketches, setPostedSketches] = useState<Record<number, Line[]>>({})
  // 「取り組む」の札（決まり「取り組む」）
  const working = useWork({ placeId: place?.id, placePath, read: place?.notices, say: talk.say })
  // 取り下げた気づき（決まり「取り下げる」）。この画面で取り下げた物の番号。ほかの人が取り下げた物は、15秒ごとの読み直しで、読んだ気づきから無くなる
  const [gone, setGone] = useState<ReadonlySet<number>>(() => new Set())
  const notices = useMemo(
    () =>
      place
        ? withoutGone(withWorking(withPostedSketches(mergeTalk(stillThere(added, place.notices, placedAt.current, readAt).reduce(addNotice, place.notices), talk.updates, readAt), postedSketches), working.changes, place.notices), gone)
        : [],
    [place, added, talk.updates, postedSketches, working.changes, gone, readAt],
  )
  // 気づきの詳細を重ねている間は、後ろの場に、キーボードでも触れない（inert）
  const detailOpen = useMatch('/review/:placeId/detail/:noticeId') !== null
  const detailContext = useMemo<DetailContext>(() => ({ place: place ? { ...place, notices } : null, loading }), [place, notices, loading])

  // 見本（電球とカード）は、本物の場には出さない。読んでいる間も出さない（一瞬だけ見えるのを避ける）
  const sample = !loading && !place
  // 電球とカード。並びは、電球が上にある気づきから（決まり「レビューの場の並び」）
  const bulbs = useMemo(() => (place ? bulbsOnLatest(notices, latest?.number) : sample ? sampleBulbs : []), [place, notices, latest, sample])
  // 数（決まり「数」）。見本の時は、見本の数
  const counts = place ? countNotices(notices) : { open: bulbs.length, lit: 0 }

  // 目立たせている気づき（電球かカードを押した物）
  const [hot, setHot] = useState<number | null>(null)
  const work = useRef<HTMLElement>(null)
  // 開いているカードの気づきの番号（決まり「気づきのカード」）。この画面だけの物。場を開いた時と、更新で出た気づきは、しまってある
  const [openCards, setOpenCards] = useState<ReadonlySet<number>>(() => new Set())
  const openCard = (number: number) => setOpenCards((now) => new Set(now).add(number))
  // カードのボタンの下の段を出しているカード（決まり「気づきのカード」の「ひろげる」）。この画面だけの物で、残さない。
  // しまうのは、「しまう」を押した時、そのカードをしまった時、タブを替えた時、場を開き直した時だけ（15 秒ごとの更新では、しまわない）
  const [moreCards, setMoreCards] = useState<ReadonlySet<number>>(() => new Set())
  const toggleMore = (number: number) =>
    setMoreCards((now) => {
      const next = new Set(now)
      if (!next.delete(number)) next.add(number)
      return next
    })
  useEffect(() => {
    setMoreCards((now) => {
      const next = new Set([...now].filter((one) => openCards.has(one)))
      return next.size === now.size ? now : next
    })
  }, [openCards])
  useEffect(() => setMoreCards(new Set()), [place?.id])
  function openAll() {
    // 触った後は、最初の画面に戻してから、全部開く（決まり「触った後」）
    if (htmlTouched) backToFirstScreen()
    keepY.current = null
    setOpenCards(new Set(bulbs.map(({ notice }) => notice.number)))
  }
  function closeAll() {
    keepY.current = null
    setOpenCards(new Set())
    setHot(null)
  }
  // くらめちゃんに相談（決まり「くらめちゃんに相談」）。カードをしまうと、相談の欄は消える
  const consult = useConsult(place?.id, openCards)
  // 部品の枠（決まり「部品の枠と透ける電球」）。置く状態の間、指した所の部品に枠を出す。部品の地図は、「気づきを追加」の後に、枠の中で1回測る
  const [partsLayout, setPartsLayout] = useState<Layout | null>(null)
  const [measureAt, setMeasureAt] = useState(0)
  const [hoverPart, setHoverPart] = useState<Part | null>(null)
  // 画像の版の枠の中で、大きさが変わっても同じ所に残す点（最後に押した電球か、置く所。画像の高さに対する割合）
  const keepY = useRef<number | null>(null)
  // 電球を押すと、そのカードが開き、もう一度押すと、しまう
  function pressBulb(number: number) {
    const pressed = bulbs.find((one) => one.notice.number === number)
    keepY.current = pressed ? pressed.point[1] / 100 : null
    if (openCards.has(number)) {
      setOpenCards((now) => new Set([...now].filter((one) => one !== number)))
      setHot((now) => (now === number ? null : now))
      return
    }
    openCard(number)
    setHot(number)
    // 開いた後の並びになってから、そのカードが見える位置に出る（幅が狭い時は、画面の下のカードへ送る）
    requestAnimationFrame(() => work.current?.querySelector(`[data-part="card"][data-notice="${number}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }))
  }
  // HTML の版で、カードを押した時に見せる電球の所（中身の高さの割合）
  const [reveal, setReveal] = useState<{ y: number; at: number } | null>(null)
  function pressCard(number: number) {
    setHot(number)
    // 電球が見えない時は、見える所まで送る。HTML の版は、枠の中の中身を送り、画面そのものも見える所へ出す
    if (htmlWidth) {
      const bulb = bulbs.find((one) => one.notice.number === number)
      if (bulb) setReveal((now) => ({ y: bulb.point[1], at: (now?.at ?? 0) + 1 }))
      work.current?.querySelector('[data-part="screen"]')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    } else {
      work.current?.querySelector(`[data-part="bulb"][data-notice="${number}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    }
  }

  // 気づきを置く（決まり「気づきの置き方」）。「気づきを追加」を押すと、置く状態になる
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  // くらめちゃんの提案の「電球にする」で置いている間の、一言に入れる文字（提案の題）。普通の「気づきを追加」の時は null。
  // 置く状態が終わる（置いた・やめた・版が替わった）と、null に戻り、吹き出しは同じ提案のまま、もう一度開く
  const [suggestedWord, setSuggestedWord] = useState<string | null>(null)
  useEffect(() => {
    if (!adding) setSuggestedWord(null)
  }, [adding])
  const [message, setMessage] = useState('')
  // HTML を最初の状態に戻す（読み直す）。送った位置は、そのまま残る（決まり「触る」）
  const [resetKey, setResetKey] = useState(0)
  // 触った状態（決まり「触った後」）。HTML の中を押した版のファイル。画面が別の版に差し替わると終わる（タブを替えた時は、この部品ごと作り直す）
  const [hereNotices, setHereNotices] = useState<number[]>([])
  const [touchedFile, setTouchedFile] = useState<string | null>(null)
  const htmlTouched = touchedFile !== null && touchedFile === latest?.fileUrl
  // Web のアプリの中で、別の画面へ移った時の、移った先の path（決まり「移った先の画面」）。触った状態の間だけ
  const [movedScreen, setMovedScreen] = useState<string | null>(null)
  const moved = htmlTouched ? movedScreen : null
  // 移った先の画面のタブを作っている間
  const [makingTab, setMakingTab] = useState(false)
  const [tabMessage, setTabMessage] = useState('')
  const makingNow = useRef(false)
  // この画面が開いている間だけ true（タブを作っている間に離れた時に、移らないため）
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const location = useLocation()
  // 移った先の画面のタブを作って来た時は、着いたら、すぐ置く状態にする
  const addAtOpen = useRef((location.state as { adding?: boolean } | null)?.adding === true)
  // 電球と線の表示（決まり「電球と線の表示」）。押した人の画面だけで、覚えない（場を開いた時とタブを替えた時は、どちらも出る）
  const [showBulbs, setShowBulbs] = useState(true)
  const [showLinks, setShowLinks] = useState(true)
  // 出ている画面のファイル。画面が出るまでは、電球を置けない（HTML は、読み直し終わるまで）
  const [readySrc, setReadySrc] = useState('')
  const ready = Boolean(latest) && readySrc === latest?.fileUrl
  // 読めた画像の大きさと、その画像の URL（枠を広げる時の、縦と横の割合に使う）
  const [imageSize, setImageSize] = useState<ImageSize | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  // 案内役が運んでいる電球。from と to は、画面の上の px。point は、運び終えた所に出す電球の割合
  const [carry, setCarry] = useState<{ from: Point; to: Point; point: Point } | null>(null)
  const carrier = useRef<HTMLDivElement>(null)
  const wordInput = useRef<HTMLTextAreaElement>(null)

  // 「のせる」で送っている間は、置く途中の電球と一言を変えられない（送った物と、画面の物が食い違わないように）
  const [putting, setPutting] = useState(false)
  const puttingNow = useRef(false)
  function startAdding() {
    if (!place || !latest || putting || makingTab) return
    // 置く状態で、もう一度押すと、やめる
    if (adding) return stopAdding()
    // Web のアプリの中で、別の画面へ移った後は、その画面のタブを作って、そこで置く状態になる（決まり「移った先の画面」）
    const target = addTarget(moved, latest.github?.webApp === true)
    if (target.kind === 'tab') return void makeScreenTab(target.path)
    setAdding(true)
    setDraft(null)
    // 置く電球を見せるため、電球は出る状態に戻る
    setShowBulbs(true)
    // 開いていたカードは、全部しまう（置く所を広く見せるため。「やめる」の後も、しまったまま。決まり「気づきの置き方」）
    keepY.current = null
    setOpenCards(new Set())
    setHot(null)
    setMessage('')
    setMoveNote(null)
    if (htmlWidth && target.kind === 'initial') backToFirstScreen()
  }
  // 提案の「電球にする」。吹き出しが引っ込み、「気づきを追加」を押した時と同じ、置く所を選ぶ形になる
  function placeSuggestion(word: string) {
    if (!place || !latest || putting || makingTab || moved || puttingNow.current) return
    if (adding) {
      // 置く状態の途中なら、置く途中の電球はやめて、選び直す
      setDraft(null)
      setCarry(null)
      setMessage('')
      setShowBulbs(true)
    } else startAdding()
    setSuggestedWord(word)
  }
  // 下のカードまで送ってから提案を選んでも、置き場所と案内が見えるようにする。
  // カードをしまって画面の広さが決まった後に、版の中のスクロール位置は変えずに戻す。
  useEffect(() => {
    if (suggestedWord === null) return
    work.current?.scrollTo({ top: 0 })
    work.current?.closest('main')?.querySelector('[data-part="notice-message"]')?.scrollIntoView({ block: 'start' })
  }, [suggestedWord])
  // 移った先の画面のタブを作る。元のタブのいちばん新しい版と同じ HTML を、その path から開いた物が、タブの1つ目の版になる
  async function makeScreenTab(path: string) {
    const github = latest?.github
    // Web のアプリの版は、GitHub の出どころで作る（X-Github-Screen）。Kotlin の版と、ふつうの HTML の版は、GitHub の出どころ無しで作る（X-Screen）。画像の版は、画面の移りを知らせないので、来ない
    if (!place || !latest || latest.kind !== 'html' || makingTab || makingNow.current) return
    const name = (readName() ?? '').trim()
    if (!name) return navigate('/name', { state: { from: placePath } })
    makingNow.current = true
    setMakingTab(true)
    setTabMessage(screenMessages.making)
    try {
      const response = await fetch(latest.fileUrl)
      if (!response.ok) throw new Error('read')
      const file = new File([await response.blob()], path, { type: HTML_TYPE })
      const id = github?.webApp
        ? await createPlace(file, name, undefined, htmlWidth ?? 'phone', '', { repo: github.repo, branch: github.branch, path: github.path, webApp: true, screen: path }, place.id, null, latest.number)
        : await createPlace(file, name, undefined, htmlWidth ?? 'phone', '', null, place.id, null, latest.number, path)
      // 作っている間に、この画面を離れていた時は、移らない
      if (alive.current) navigate(reviewPath(id), { state: { adding: true } })
    } catch {
      if (alive.current) setTabMessage(screenMessages.failed)
    } finally {
      makingNow.current = false
      if (alive.current) setMakingTab(false)
    }
  }
  // HTML を最初の状態に戻して、触った状態を終える
  function backToFirstScreen() {
    setMovedScreen(null)
    setTabMessage('')
    setHereNotices([])
    setTouchedFile(null)
    setResetKey((key) => key + 1)
    setReadySrc('')
  }
  // HTML の中を押した時。電球は最初の画面に付いているので、カードを全部しまい、電球と線を出さない
  function touchHtml() {
    if (adding || !latest) return
    if (htmlTouched) {
      if (hereNotices.length) {
        setHereNotices([])
        closeAll()
      }
      return
    }
    setMovedScreen(null)
    setTouchedFile(latest.fileUrl)
    closeAll()
  }
  // アプリの中の URL の path が変わった時（決まり「移った先の画面」。利用者が触った後だけ届く）。同じ path のタブがあれば替え、無ければ、触った状態にして文を出す。
  // 「気づきを追加」を押している間と、気づきの詳細や解決や「AI に渡す」を重ねている間は、何もしない
  function screenMoved(path: string) {
    if (!place || !placeId || adding || detailOpen || solving !== null || done !== null || handoffOpen()) return
    // Web のアプリのタブで、今の版が端末の HTML の時は、出どころ無しの道で作れないので、何もしない
    if (place.tabs?.find((tab) => tab.placeId === placeId)?.app && !latest?.github?.webApp) return
    const target = screenTarget(path, place.tabs ?? [], placeId)
    if (target.do === 'switch') return navigate(reviewPath(target.placeId))
    if (target.do !== 'ignore') setHereNotices([])
    if (target.do === 'stay') return setMovedScreen(null)
    if (target.do === 'moved') {
      touchHtml()
      setMovedScreen(path)
    }
  }
  function stopAdding() {
    if (puttingNow.current) return
    setAdding(false)
    setDraft(null)
    setCarry(null)
    setMessage('')
  }
  // 画面の上を押した時。押した所まで、案内役が電球を運ぶ。置く途中の電球がある時は、押した所へ移す
  function pressScreen(event: MouseEvent<HTMLDivElement>) {
    if (!adding || carry || putting || !ready || !layer.current) return
    const point = pointOn(event.clientX, event.clientY, layer.current.getBoundingClientRect())
    keepY.current = point[1] / 100
    if (draft) {
      setDraft({ ...draft, point })
      return
    }
    // 一言を書くカードは、運んでいる間にも出る（運び終わるのを待たずに、書ける。決まり「案内役」）
    setDraft({ point, word: suggestedWord ?? '' })
    // 動きを減らす設定の時は、運ばずに、すぐ電球を出す
    if (reducedMotion()) return
    const home = addButton.current?.getBoundingClientRect()
    setCarry({ from: home ? [home.left + home.width / 2, home.top + home.height / 2] : [event.clientX, event.clientY], to: [event.clientX, event.clientY], point })
  }
  // 置く状態になって、HTML が最初の状態で読み終わったら、部品の地図を測ってもらう。置く状態が終わったら、地図も枠も捨てる
  useEffect(() => {
    setPartsLayout(null)
    setHoverPart(null)
    if (adding && ready && htmlWidth) setMeasureAt((now) => now + 1)
  }, [adding, ready, htmlWidth])
  // マウスで指した所の部品（押した時に結び付く物と同じ。重なる部品のうち、いちばん小さい物）。マウスの無い端末では、出さない
  function hoverScreen(event: MouseEvent<HTMLDivElement>) {
    if (!adding || draft || carry || putting || !partsLayout || !layer.current || !window.matchMedia?.('(hover: hover)').matches) return setHoverPart(null)
    const part = anchorPart(partsLayout, [bulbLine(pointOn(event.clientX, event.clientY, layer.current.getBoundingClientRect()))])
    setHoverPart((now) => (now && part && now.x === part.x && now.y === part.y && now.w === part.w && now.h === part.h && now.tag === part.tag && now.text === part.text ? now : part))
  }
  // 運ぶ動き。運び終えたら、電球が出る（一言を書くカードは、運んでいる間から出ている）
  useEffect(() => {
    if (!carry) return
    const done = () => setCarry(null)
    const element = carrier.current
    if (!element || typeof element.animate !== 'function') return done()
    const at = ([x, y]: Point) => `translate(${x - CARRY_BULB[0]}px, ${y - CARRY_BULB[1]}px)`
    // 一言のカードが出て、画面の枠の大きさが変わることがあるので、運び先は、今の枠の上で測り直す
    const box = layer.current?.getBoundingClientRect()
    const to: Point = box && box.width > 0 && box.height > 0 ? [box.left + (box.width * carry.point[0]) / 100, box.top + (box.height * carry.point[1]) / 100] : carry.to
    const animation = element.animate([{ transform: at(carry.from) }, { transform: at(to) }], { duration: CARRY_MS, easing: 'ease-in-out', fill: 'forwards' })
    let live = true
    animation.finished.then(() => live && done()).catch(() => {})
    // 弾みながら進み、着く所で沈んで戻る（中の絵だけ。決まり「案内役」）
    const bounce = carryBounce(element.querySelector('img'), CARRY_MS)
    return () => {
      live = false
      animation.cancel()
      bounce?.cancel()
    }
  }, [carry])
  // カードが出たら、一言の欄へ（運んでいる間は、運び先がずれないように、送らない）
  useEffect(() => {
    if (draft && wordInput.current && document.activeElement !== wordInput.current) wordInput.current.focus({ preventScroll: true })
  }, [draft])
  useEffect(() => {
    // 一言のカード全体（のせる・やめる のボタンまで）が見える所へ。浮いている物の分は、カードの scroll-margin が空ける
    if (draft && !carry) (wordInput.current?.closest('[data-part="draft-card"]') ?? wordInput.current)?.scrollIntoView?.({ block: 'nearest' })
  }, [draft, carry])
  // Esc で、やめる
  useEffect(() => {
    if (!adding) return
    const onKey = (event: KeyboardEvent) => {
      // 日本語の変換を取り消す Esc では、やめない
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) stopAdding()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [adding])
  // 画面が差し替わったら（版が増えたら）、置く途中の電球はやめる（前の画面の上で押した所なので）
  const latestNumber = latest?.number
  useEffect(() => {
    if (puttingNow.current) return
    setAdding(false)
    setDraft(null)
    setCarry(null)
    setMessage('')
  }, [latestNumber])

  // 移った先の画面のタブで開いた時は、HTML が読めたら、置く状態になる（画面が差し替わった時に置く途中をやめる上の動きより、後に動かす）
  useEffect(() => {
    if (!addAtOpen.current || !place || !latest) return
    addAtOpen.current = false
    startAdding()
    navigate(placePath, { replace: true, state: null })
    // 開いた時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, latest])

  // 「のせる」。押した時に何をするかの判断は、review-bulbs.ts にある
  async function put() {
    if (!draft) return
    const step = beforePut({ draft, name: readName() ?? '', hasPlace: Boolean(place && latest), putting: puttingNow.current })
    if (step.do === 'none' || !place) return
    if (step.do === 'show') return setMessage(step.message)
    if (step.do === 'go') {
      // 名前を入れたら、この場に戻る
      navigate(step.to, { state: { from: placePath } })
      return
    }
    puttingNow.current = true
    setPutting(true)
    setMessage('')
    try {
      const notice = await placeNotice(place.id, step.notice, step.name, latest?.number)
      if (htmlTouched) setHereNotices((ids) => [...ids, notice.number])
      placedAt.current.set(notice.number, Date.now())
      playSound('put')
      setAdded((list) => addNotice(list, notice))
      setAdding(false)
      setDraft(null)
      setCarry(null)
      // 置いたばかりの気づきのカードは、開いて出る
      openCard(notice.number)
      setHot(notice.number)
      // 置いた電球を見せる（置いている途中に「電球」を隠していた時も）
      setShowBulbs(true)
    } catch (error) {
      // 置けなかった時は、電球と一言を残して、もう一度押せるようにする
      setMessage(error instanceof Error && error.message === 'stale_version' ? bulbMessages.stale : bulbMessages.failed)
    } finally {
      puttingNow.current = false
      setPutting(false)
    }
  }

  // 解決（決まり「解決」「解決した後」）。solving は、「解決」を押したカードの気づきの番号。done は、解決にできた後の演出に出す物
  const [solving, setSolving] = useState<number | null>(null)
  const [done, setDone] = useState<Solved | null>(null)
  const [solveNotice, setSolveNotice] = useState('')
  // 案内役が、夜の街へ運ぶ電球。運び終えるまで、その窓は灯らない
  const [delivery, setDelivery] = useState<CarriedBulb[] | null>(null)
  // 運び先に着いて、もう灯った窓の番号（案内役が、まだ留まっている間）。着いた時に出す、きらきらと吹き出し（SolveCheer.tsx）。いくつも同時でも、1つ
  const [landed, setLanded] = useState<number[]>([])
  const [cheer, setCheer] = useState<{ id: number; numbers: number[] } | null>(null)
  // 読み直した場に、解決が出てから、運び始める
  const delivering = delivery?.every((bulb) => notices.find((notice) => notice.number === bulb.number)?.fixed) ? delivery : null
  function arrived() {
    const numbers = delivering?.map((bulb) => bulb.number) ?? []
    setLanded(numbers)
    playSound('solved')
    setCheer((now) => ({ id: (now?.id ?? 0) + 1, numbers }))
  }
  function startSolve(number: number) {
    if (!place || !latest || putting) return
    stopAdding()
    setHot(number)
    setSolveNotice('')
    setSolving(number)
  }
  // 場を読み直す（解決の演出が消えた後と、ほかの人が先に画面を新しくしていた時）
  function reload() {
    onReload?.().catch(() => {
      setDelivery(null)
      setSolveNotice(solveMessages.notShown)
    })
  }
  function cancelSolve(stale: boolean) {
    setSolving(null)
    if (stale) reload()
  }
  function solved(result: Solved) {
    setSolving(null)
    setHot(null)
    setDone(result)
  }
  // 画面を修正後に差し替えて、解決した電球とカードを無くすのは、演出が消えた後（決まり「解決した後」）
  function closeShow() {
    // 差し替わる前に、解決した電球があった所を覚える
    const carried = (done?.solved ?? []).flatMap(({ notice }) => {
      const box = work.current?.querySelector(`[data-part="bulb"][data-notice="${notice.number}"]`)?.getBoundingClientRect()
      return box ? [{ number: notice.number, x: box.left + box.width / 2, y: box.top + box.height / 2 }] : []
    })
    setDelivery((now) => addCarried(now, carried))
    setDone(null)
    reload()
  }

  // ミニメモ（決まり「ミニメモ」）。openMemos は、ミニメモを出しているカード。
  // 閉じると、部品ごと無くす（まだ「のせる」を押していない線は、足されずに消える）
  const [openMemos, setOpenMemos] = useState<Record<number, boolean>>({})
  // 「のせる」を送っている間は閉じない（失敗した時に、線と文が、黙って消えないように）
  const sendingMemos = useRef(new Set<number>())
  function toggleMemo(number: number) {
    if (openMemos[number] && sendingMemos.current.has(number)) return
    setHot(number)
    setOpenMemos((now) => ({ ...now, [number]: !now[number] }))
    // 出した時は、ミニメモが見える所まで送る（下の方のカードでは、列の外に出るため）
    if (!openMemos[number]) {
      requestAnimationFrame(() =>
        work.current?.querySelector(`[data-part="card"][data-notice="${number}"] [data-part="mini-memo"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
      )
    }
  }
  async function postMemo(number: number, lines: Line[]) {
    if (!place) throw new Error('failed')
    const name = readName()
    if (!name) {
      // 名前を入れたら、この場に戻る
      navigate('/name', { state: { from: placePath } })
      throw new Error('no_name')
    }
    sendingMemos.current.add(number)
    try {
      const notice = await addMemo(place.id, number, lines, name)
      setPostedSketches((now) => ({ ...now, [number]: notice.sketch ?? [] }))
    } finally {
      sendingMemos.current.delete(number)
    }
  }

  // カードの並び。置く途中のカードも、電球の所の順に入れる
  type Row = { kind: 'card'; bulb: BulbOnScreen } | { kind: 'draft'; draft: Draft }
  const rows: Row[] = bulbs.map((bulb) => ({ kind: 'card', bulb }))
  if (draft) {
    const at = rows.findIndex((row) => row.kind === 'card' && (row.bulb.point[1] > draft.point[1] || (row.bulb.point[1] === draft.point[1] && row.bulb.point[0] > draft.point[0])))
    rows.splice(at === -1 ? rows.length : at, 0, { kind: 'draft', draft })
  }

  // 開いたカードが1つも無い時（置く途中のカードも無い時）は、カードの列を出さず、画面の枠を広げる（決まり「レビューの場の並び」）
  const anyOpen = bulbs.some(({ notice }) => openCards.has(notice.number))
  const roomy = !anyOpen && !draft

  // 「ぜんぶしまう」「ぜんぶ開く」の置き場所。カードの場所が出ている時（幅が広く、開いたカードか置く途中のカードがある時）は、カードの場所の上の端。それ以外は、画面の枠の上
  const cardsBeside = useCardsBeside()
  const switchInCards = switchInCardsPlace(cardsBeside, roomy, bulbs.length)
  // 押すと、ボタンの置き場所が替わる事がある（カードの場所の上 ⇔ 画面の枠の上）。押したボタンは消えるので、同じ名前のボタンに、キーボードの位置を移す
  function pressSwitch(change: () => void) {
    const active = document.activeElement
    const part = active instanceof HTMLElement ? active.dataset.part : undefined
    change()
    if (part === 'close-all' || part === 'open-all') requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-part="${part}"]`)?.focus())
  }
  const switchButtons = (
    <>
      <button type="button" data-part="close-all" onClick={() => pressSwitch(closeAll)}>
        ぜんぶしまう
      </button>
      <button type="button" data-part="open-all" onClick={() => pressSwitch(openAll)}>
        ぜんぶ開く
      </button>
    </>
  )

  /** 取り下げた気づきを、この画面から外す（電球もカードも無くなる。決まり「取り下げる」） */
  function withdrawn(number: number) {
    setGone((now) => new Set(now).add(number))
    setHot((now) => (now === number ? null : now))
  }

  /** カード1枚（決まり「気づきのカード」）。ボタンは card-tools に、札は card-tags に、1行ずつ足す */
  function card({ notice }: BulbOnScreen) {
    const isHot = hot === notice.number
    // しまっているカードは、隠すだけにする（書きかけの返信やミニメモの線が、消えないように）
    return (
      <li key={notice.number} className={styles.card} data-part="card" data-notice={notice.number} data-hot={isHot} hidden={!openCards.has(notice.number)}>
        {/* 「取り組み中」の札の置き場所 */}
        <div className={styles.cardTags} data-part="card-tags">
          {notice.workingBy && <WorkTag workingBy={notice.workingBy} />}
        </div>
        <button type="button" className={styles.cardBody} data-part="card-select" onClick={() => pressCard(notice.number)} aria-pressed={isHot}>
          <span className={styles.cardHead}>
            <span className={styles.cardNumber} data-part="card-number">
              {notice.number}
            </span>
            <span className={styles.cardAuthor} data-part="card-author">
              {notice.createdBy}
            </span>
          </span>
          <span className={styles.cardWord} data-part="card-word">
            {notice.word}
          </span>
        </button>
        <CardTalkBody notice={notice} talk={talk} disabled={!place || putting} />
        {/* カードのボタンが並ぶ所（主の色の帯）。2 段。上は「たしかに」「返信」「描く」と「ひろげる」「しまう」。下（「ひろげる」を押すと出る）は「取り組む」（取り組み中は「取り組みをやめる」）「相談」「解決」「取り下げる」 */}
        <CardTools
          className={styles.cardTools}
          top={
            <>
              <BangButton notice={notice} talk={talk} disabled={!place || putting} />
              <ReplyButton notice={notice} talk={talk} disabled={!place || putting} />
              <CardButton
                part="card-memo"
                name="描く"
                kana="かく"
                picture={<CardIcon name="draw" />}
                aria-expanded={openMemos[notice.number] === true}
                onClick={() => toggleMemo(notice.number)}
                disabled={!place}
              />
            </>
          }
          more={
            <CardButton
              part="card-more"
              name={moreCards.has(notice.number) ? 'しまう' : 'ひろげる'}
              kana={moreCards.has(notice.number) ? 'しまう' : 'ひろげる'}
              picture={<CardIcon name={moreCards.has(notice.number) ? 'less' : 'more'} />}
              edge
              aria-expanded={moreCards.has(notice.number)}
              onClick={() => toggleMore(notice.number)}
            />
          }
          moreOpen={moreCards.has(notice.number)}
          bottom={
            <>
              {notice.workingBy ? (
                <WorkStopButton onStop={() => void working.change(notice.number, false)} disabled={!place || putting || working.isBusy(notice.number)} />
              ) : (
                <WorkStartButton onStart={() => void working.change(notice.number, true)} disabled={!place || putting || working.isBusy(notice.number)} />
              )}
              <ConsultButton
                expanded={consult.talk(notice.number) !== undefined}
                disabled={!place || putting}
                onClick={() => {
                  // 相談の欄を開く時は、取り下げの確かめを閉じる
                  if (consult.talk(notice.number) === undefined) talk.cancelWithdraw(notice.number)
                  consult.toggle(notice.number)
                }}
              />
              <CardButton part="card-solve" name="解決" kana="かいけつ" picture={<CardBulb lit />} onClick={() => startSolve(notice.number)} disabled={!place || putting} />
              <WithdrawButton
                disabled={!place || putting}
                onAsk={() => {
                  // 確かめを出す時は、返信の欄と相談の欄を閉じる（書きかけの返信は消えない。相談の案は消える。ミニメモは開いたまま）
                  talk.askWithdraw(notice.number)
                  consult.close(notice.number)
                }}
              />
            </>
          }
        />
        {/* 取り下げの確かめ（カードのボタンの下） */}
        {talk.isWithdrawing(notice.number) && (
          <CardWithdraw
            placeId={place?.id}
            placePath={placePath}
            number={notice.number}
            onWithdrawn={withdrawn}
            onClose={() => talk.cancelWithdraw(notice.number)}
            onFailed={(message) => talk.say(notice.number, message)}
            onSending={(on) => talk.markWithdrawSending(notice.number, on)}
          />
        )}
        {/* 相談の欄（カードのボタンの下）。案は、ここを開いている間だけ出る */}
        {(() => {
          const talkNow = consult.talk(notice.number)
          return talkNow && <ConsultPanel talk={talkNow} onAsk={() => void consult.ask(notice.number)} onClose={() => consult.close(notice.number)} />
        })()}
        <CardReplyForm notice={notice} talk={talk} />
        {/* ミニメモ。「描く」を押すと、カードの下に出る。もう一度「描く」か、「とじる」で閉じる */}
        {openMemos[notice.number] && (
          <div className={styles.cardMemo}>
            <MiniMemo number={notice.number} sketch={notice.sketch ?? []} onPost={(lines) => postMemo(notice.number, lines)} onClose={() => toggleMemo(notice.number)} />
          </div>
        )}
      </li>
    )
  }

  // 画像の版は、枠の幅が変わると、画像の高さも変わる（カードの開け閉め、置く途中、ウインドウの大きさ）。
  // 枠の中の送り位置を合わせて、見ていた所と電球が、枠の外へ出ないようにする
  useEffect(() => {
    const canvas = layer.current
    const box = canvas?.parentElement
    if (htmlWidth || !canvas || !box) return
    let height = canvas.offsetHeight
    let top = box.scrollTop
    let view = box.clientHeight
    // 大きさが変わった事で動いた分は、覚えない
    const note = () => {
      if (canvas.offsetHeight !== height) return
      top = box.scrollTop
      view = box.clientHeight
    }
    const resized = new ResizeObserver(() => {
      const now = canvas.offsetHeight
      if (!now || now === height) return
      if (height) box.scrollTop = keptScroll(top, view, height, now, keepY.current)
      height = now
      top = box.scrollTop
      view = box.clientHeight
    })
    box.addEventListener('scroll', note)
    resized.observe(canvas)
    return () => {
      box.removeEventListener('scroll', note)
      resized.disconnect()
    }
  }, [htmlWidth])

  // HTML が別のファイルへ移ろうとした時（決まり「リンクで移る」）。同じ名前のタブがあれば替え、無ければ文を出す。
  // 「気づきを追加」を押している間と、気づきの詳細や解決や「AI に渡す」を重ねている間は、何もしない
  const [moveNote, setMoveNote] = useState<{ text: string } | null>(null)
  useEffect(() => {
    if (!moveNote) return
    const timer = window.setTimeout(() => setMoveNote(null), MOVE_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [moveNote])
  function move(report: MoveReport): boolean {
    if (!place || !placeId || adding || detailOpen || solving !== null || done !== null || handoffOpen()) return false
    const target = moveTarget(report, place.tabs ?? [], placeId, window.location.origin)
    if (target.do === 'switch') {
      navigate(reviewPath(target.placeId))
      return true
    }
    setMoveNote(target.do === 'show' ? { text: target.message } : null)
    return false
  }

  const touchedNote = (
    <>
      <span data-part={moved ? 'moved-note' : 'touched-note'}>{moved ? screenMessages.moved(moved) : latest?.github?.webApp ? 'この表示のまま追加できます。気づきは今のタブに保存され、再読み込み時は表示が戻ります' : '画面を触りました。電球は、最初の画面に付いています'}</span>
      <button type="button" data-part="reset-screen" disabled={adding} onClick={backToFirstScreen}>
        最初の画面に戻す
      </button>
    </>
  )

  // 画面の上の電球。HTML の版では、中身と一緒に動く層に置く（決まり「電球と画面の位置」）
  const overlay = (
    <>
      {showBulbs && bulbs.filter(({ notice }) => !htmlTouched || hereNotices.includes(notice.number)).map(({ notice, point: [x, y] }) => (
        <button
          key={notice.number}
          type="button"
          className={styles.bulb}
          style={{ left: `${x}%`, top: `${y}%` }}
          data-part="bulb"
          data-notice={notice.number}
          data-lit="false"
          data-hot={hot === notice.number}
          aria-label={`気づき ${notice.number}（明かりが消えている）`}
          aria-pressed={hot === notice.number}
          aria-expanded={openCards.has(notice.number)}
          onClick={(event) => {
            // 置く状態の時は、電球の上を押しても、そこに電球を置く
            if (adding) return
            event.stopPropagation()
            pressBulb(notice.number)
          }}
        >
          <BulbMark lit={false} />
          <span className={styles.bulbNumber} data-part="bulb-number" aria-hidden="true">
            {notice.number}
          </span>
        </button>
      ))}
      {adding && !draft && !carry && hoverPart && partsLayout && (
        <span
          className={styles.partFrame}
          data-part="part-frame"
          style={{
            left: `${(hoverPart.x / partsLayout.width) * 100}%`,
            top: `${(hoverPart.y / partsLayout.height) * 100}%`,
            width: `${(hoverPart.w / partsLayout.width) * 100}%`,
            height: `${(hoverPart.h / partsLayout.height) * 100}%`,
          }}
        />
      )}
      {draft && !carry && (
        <span className={`${styles.bulb} ${styles.draftBulb}`} style={{ left: `${draft.point[0]}%`, top: `${draft.point[1]}%` }} data-part="draft-bulb">
          <BulbMark lit={false} />
        </span>
      )}
    </>
  )

  const source = versionSource(latest)
  return (
    <>
      <main data-screen="review" className={styles.page} inert={detailOpen || solving !== null || done !== null}>
        <title>レビューの場 | くらメモ！</title>

        {/* 上の帯（主の色）。場の URL と合言葉、数、変更の履歴 */}
        <header className={styles.bar} data-part="bar">
          {/* 道具の名前は、はじめへ戻る（決まり「はじめに戻る」）。書きかけは、聞かずに消える。
              重ねて出る物が出ている間は、帯に触れない（main の inert と、AI に渡すの dialog） */}
          <Link to="/" className={styles.brand} data-part="brand" title="はじめに戻る">
            くらメモ！
          </Link>
          <dl className={styles.place}>
            <div>
              <dt>場の URL</dt>
              {/* 帯に入りきらない時は、終わりを省いて出る。重ねると、全部が読める */}
              <dd data-part="place-url" title={`${origin}${placePath}`}>{`${origin}${placePath}`}</dd>
              {/* 「コピー」は、場の URL だけを入れる（合言葉は入れない） */}
              <CopyUrl url={`${origin}${placePath}`} />
            </div>
            <div>
              <dt>場の合言葉</dt>
              <dd data-part="place-password">{place?.password ?? '--------'}</dd>
            </div>
          </dl>
          <dl className={styles.counts}>
            <div>
              <dt>気づきの数</dt>
              <dd data-part="notice-count">{counts.open}</dd>
            </div>
            <div>
              <dt>灯った明かりの数</dt>
              <dd data-part="lit-count">{counts.lit}</dd>
            </div>
          </dl>
          {/* 帯の右の端のボタン。1行に入らない時は、まとまったまま次の行へ移る */}
          <div className={styles.barActions}>
            {/* ほかの人が版を足した時だけ出る（決まり「更新」） */}
            {newVersion && (
              <button type="button" className={styles.newVersion} data-part="new-version-notice" onClick={onShowNewVersion}>
                画面が新しくなりました
              </button>
            )}
            {/* 決まり「効果音」。音の入・切 */}
            <SoundToggle className={styles.barButton} />
            <div className={styles.barLinks}>
              <Link to={`${placePath}/history`} className={styles.barButton} data-part="history">
                変更の履歴
              </Link>
              {/* 決まり「AI に渡す」。ボタンと、重ねて出る物は AiHandoff.tsx */}
              {place && <AiHandoff placeId={place.id} />}
            </div>
          </div>
        </header>
        {/* つながった場のタブ（決まり「タブ」）。今の場の数は、この画面で置いた気づきも入るように、手元の数を出す */}
        <div className={styles.tabsSlot} data-part="tabs-slot">
          {placeId && place && <PlaceTabs tabs={tabsWithCount(place.tabs, placeId, counts.open)} placeId={placeId} fileName={place.versions[0]?.fileName} />}
        </div>

        {/* 置く状態の時の案内（電球を置く所を押す前だけ） */}
        <p className={styles.message} role="status" data-part="notice-message" data-reserve={Boolean(latest)}>
          {adding && !draft && !carry ? bulbMessages.hint : solveNotice}
        </p>

        {/* HTML が移ろうとして、替わらなかった時の文（決まり「リンクで移る」） */}
        <p className={styles.moveNote} role="status" data-part="move-note">
          {moveNote?.text ?? ''}
        </p>

        {/* 触った状態の文と「最初の画面に戻す」。Web のアプリの中で別の画面へ移った後は、移った先の文（決まり「触った後」「移った先の画面」） */}
        {/* 移った先の画面のタブを作っている間と、作れなかった時の文 */}
        {tabMessage && (
          <p className={styles.moveNote} role={makingTab ? 'status' : 'alert'} data-part="screen-tab-message">
            {tabMessage}
          </p>
        )}

        {/* カードをまとめて開く・しまう（決まり「気づきのカード」）。解決していない気づきが無い時は、出さない */}
        {bulbs.length === 0 && (moved || (htmlTouched && latest?.github?.webApp)) && (
          <div className={styles.cardSwitch} data-part="card-switch">
            {touchedNote}
          </div>
        )}
        {bulbs.length > 0 && (
          <div className={styles.cardSwitch} data-part="card-switch">
            {!switchInCards && switchButtons}
            {htmlTouched ? touchedNote : (
              roomy && <span data-part="cards-hint">電球を押すと、気づきが開きます</span>
            )}
            {/* 電球と線の切り替え（決まり「電球と線の表示」）。押すと、出る・消えるが替わる。「線」は、線が出る幅の広い時だけ */}
            <span className={styles.viewSwitch} data-part="view-switch">
              <button type="button" data-part="toggle-bulbs" aria-pressed={showBulbs} title={showBulbs ? '電球と線を隠す' : '電球と線を出す'} onClick={() => setShowBulbs((now) => !now)}>
                電球
              </button>
              <button type="button" className={styles.linksToggle} data-part="toggle-links" aria-pressed={showBulbs && showLinks} title={showLinks ? '線を隠す' : '線を出す'} onClick={() => setShowLinks((now) => !now)}>
                線
              </button>
            </span>
          </div>
        )}

        {/* 作業の面。画面と、カードの列と、電球とカードをつなぐ線 */}
        <section ref={work} className={styles.work} aria-label="画面と気づき" data-part="work" data-roomy={roomy} style={screenStyleOf(htmlWidth, imageSize, latest?.fileUrl)}>
          <div className={styles.screenColumn} style={htmlWidth ? { maxWidth: HTML_SIZES[htmlWidth].width } : undefined}>
            <div
              className={styles.screen}
              data-part="screen"
              data-adding={adding}
              data-kind={htmlWidth ? 'html' : 'image'}
              role="group"
              aria-label={latest ? `画面（${latest.fileName}）` : '画面'}
              onClick={pressScreen}
              onMouseMove={hoverScreen}
              onMouseLeave={() => setHoverPart(null)}
            >
              {latest && htmlWidth && (
                <VersionHtml
                  key={latest.fileUrl}
                  src={latest.fileUrl}
                  reveal={reveal}
                  width={htmlWidth}
                  title={`画面（${latest.fileName}）`}
                  touchable={!adding}
                  resetKey={resetKey}
                  onLoad={() => {
                    setReadySrc(latest.fileUrl)
                    // 枠が読み直されると、アプリは最初の画面に戻っている
                    setHereNotices([])
                    setMovedScreen(null)
                  }}
                  layerRef={layer}
                  onMove={move}
                  onPress={touchHtml}
                  screen={screenOfVersion(latest) ?? null}
                  onScreen={screenMoved}
                  measureAt={measureAt}
                  onMeasured={setPartsLayout}
                >
                  {overlay}
                </VersionHtml>
              )}
              {!htmlWidth && (
                <div ref={layer} className={styles.canvas} data-part="canvas">
                  {latest ? (
                    <img
                      className={styles.image}
                      src={latest.fileUrl}
                      alt={`画面（${latest.fileName}）`}
                      data-part="version-image"
                      draggable={false}
                      onLoad={(event) => {
                        setReadySrc(latest.fileUrl)
                        setImageSize({ src: latest.fileUrl, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })
                      }}
                    />
                  ) : (
                    <div className={styles.emptyScreen} />
                  )}
                  {overlay}
                </div>
              )}
            </div>
            {/* 版の出どころ（GitHub から取り込んだ版だけ） */}
            {source && (
              <p className={styles.versionSource} data-part="version-source">
                <span>GitHub</span>
                <span data-part="version-source-repo">{source.repo}</span>
                <span data-part="version-source-branch">{source.branch}</span>
                <span data-part="version-source-path">{source.path}</span>
                {source.screen && <span data-part="version-source-screen">{source.screen}</span>}
                <span data-part="version-source-when">{source.when}</span>
              </p>
            )}
          </div>

          {/* カードの場所。幅が広く、カードの場所が出ている時は、上の端に「ぜんぶしまう」「ぜんぶ開く」が付く */}
          <div className={styles.cardsPlace} data-part="cards-place">
            {switchInCards && (
              <div className={styles.cardsSwitch} data-part="card-switch-cards">
                {switchButtons}
              </div>
            )}
            <ol className={styles.cards} data-part="cards" aria-label="気づきのカード">
              {rows.map((row) => (
                row.kind === 'card' ? (
                  card(row.bulb)
                ) : (
                  <DraftCard
                    key="draft"
                    word={row.draft.word}
                    message={message}
                    inputRef={wordInput}
                    onWord={(word) => setDraft((now) => (now ? { ...now, word } : now))}
                    onPut={put}
                    onCancel={stopAdding}
                    busy={putting}
                  />
                )
              ))}
            </ol>
          </div>

          {showBulbs && showLinks && <BulbLinks work={work} hot={hot} />}
        </section>

        {/* 夜の街（決まり「夜の街」）。灯った窓の数は、解決した気づきの数 */}
        <NightCity notices={notices} placePath={placePath} waiting={delivery?.map((bulb) => bulb.number).filter((number) => !landed.includes(number))} />

        {/* 「気づきを追加」。大きく、右下に置く */}
        <button ref={addButton} type="button" className={styles.addNotice} data-part="add-notice" aria-pressed={adding} onClick={startAdding} disabled={!place || !latest || putting || makingTab}>
          <img src={addNoticeImage} alt="気づきを追加" draggable={false} />
        </button>

        {/* 決まり「くらめちゃんの提案」。右端の立ち絵と吹き出し（Kurame.tsx）。場（タブ）が替わると、提案は消える */}
        {place && <Kurame key={place.id} placeId={place.id} onOpen={closeAll} placing={suggestedWord !== null} onPlace={moved ? undefined : placeSuggestion} />}

        {/* 電球を運ぶ案内役（決まり「案内役」）。運び終えると消える */}
        {carry && (
          <div ref={carrier} className={styles.carrier} data-part="carrier" aria-hidden="true" style={{ transform: `translate(${carry.from[0] - CARRY_BULB[0]}px, ${carry.from[1] - CARRY_BULB[1]}px)` }}>
            <img src={carryOff} alt="" width={CARRY_SIZE} height={CARRY_SIZE} />
          </div>
        )}
        {/* 窓が灯った時の、きらきらと「おめでとう！」（決まり「夜の街」） */}
        {cheer && <SolveCheer key={cheer.id} numbers={cheer.numbers} onEnd={() => setCheer((now) => (now?.id === cheer.id ? null : now))} />}
      </main>
      {solving !== null && place && <SolveFlow place={place} pressed={solving} bulbs={bulbs} onCancel={cancelSolve} onSolved={solved} />}
      {done && <SolveShow done={done} onClose={closeShow} />}
      {delivering && (
        <CityCarry
          bulbs={delivering}
          onArrive={arrived}
          onDone={() => {
            setDelivery(null)
            setLanded([])
          }}
        />
      )}
      {/* 気づきの詳細（行き先が detail/:noticeId の時だけ）。場の上に重ねて出る */}
      <Outlet context={detailContext} />
    </>
  )
}
