import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import carryOn from '../../design/guide-carry-on.png'
import { fetchPlaceCounts, openPlace } from '../api/places.ts'
import { leaveReview, readRecentPlaces, removeRecentPlace } from '../recent-places.ts'
import AppIntro from './AppIntro.tsx'
import { afterFind, beforeOpen, openMessages } from './home-open.ts'
import styles from './home-page.module.css'
import PlaceBox from './PlaceBox.tsx'
import RecentPlaces from './RecentPlaces.tsx'
import { type CountsState, neighborAfterRemove, placeInfo, placeLabel, toggleSelected } from './recent-city.ts'
import { reducedMotion } from './motion.ts'
import ShootingStars from './ShootingStars.tsx'

// 画面「はじめ」。左に、道具の名前・ボタン・合言葉の箱・くらめちゃん。右に、前に入った場の夜の街（決まり「前に入った場」）。
// 合言葉を入れて「途中の場を開く」を押すと、その合言葉の場のレビューの場へ（決まり「途中の場を開く」）。判断は home-open.ts にある。
// ビルを押すと、左の「新しく始める」と合言葉の箱が、その場の箱に替わる。「×」か Esc で戻る。
export default function HomePage() {
  const navigate = useNavigate()
  const [passphrase, setPassphrase] = useState('')
  const [message, setMessage] = useState('')
  const [opening, setOpening] = useState(false)
  // 前に入った場。端末が覚えた物を出し、数は、この画面を開いた時にまとめて読む
  const [recent, setRecent] = useState(readRecentPlaces)
  const [counts, setCounts] = useState<CountsState>({ state: 'loading' })
  const [selected, setSelected] = useState<string | null>(null)
  // 次に焦点を置く所。ビル（場の番号）か、街の枠（null の時は街）
  const focusNext = useRef<{ placeId: string | null } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    leaveReview()
    const placeIds = readRecentPlaces().map((place) => place.placeId)
    if (placeIds.length === 0) return
    let current = true
    fetchPlaceCounts(placeIds)
      .then((found) => {
        if (current) setCounts({ state: 'loaded', byId: new Map(found.map((one) => [one.placeId, one])) })
      })
      .catch(() => {
        // 読めなかった時は、ビルに窓を出さず、箱の数の所に文を出す（「途中の場を開く」は使える）
        if (current) setCounts({ state: 'failed' })
      })
    return () => {
      current = false
    }
  }, [])

  const place = recent.find((one) => one.placeId === selected) ?? null

  // Esc で、箱を閉じる（焦点は、そのビルに戻る）
  useEffect(() => {
    if (!place) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      focusNext.current = { placeId: place.placeId }
      setSelected(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [place])

  // 焦点の移し先（閉じた後、「外す」の後）
  useEffect(() => {
    const next = focusNext.current
    if (!next) return
    focusNext.current = null
    const found = next.placeId === null ? null : document.querySelector<HTMLElement>(`[data-part="recent-building"][data-place-id="${CSS.escape(next.placeId)}"]`)
    ;(found ?? document.querySelector<HTMLElement>('[data-part="recent-places"]') ?? document.querySelector<HTMLElement>('[data-part="start-new"]'))?.focus()
  })

  // ビルを選んだら、焦点を箱へ移す（キーボードで、箱のボタンへ Tab で届くように）。閉じる時は、そのビルへ戻る
  const selectedId = place?.placeId ?? null
  useEffect(() => {
    if (selectedId) box.current?.querySelector<HTMLElement>('[data-part="place-box"]')?.focus({ preventScroll: true })
  }, [selectedId])

  // 狭い画面（左が上、街が下）で、ビルを押して、箱が画面の外にある時は、箱が見える所まで送る
  useEffect(() => {
    if (!place) return
    const element = box.current
    if (!element || typeof element.scrollIntoView !== 'function') return
    if (!window.matchMedia?.('(width <= 720px)').matches) return
    const { top, bottom } = element.getBoundingClientRect()
    if (top >= 0 && bottom <= window.innerHeight) return
    element.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [place])

  // 「外す」。出ているビルから、押したビルだけを引く。端末を読み直すと、別のタブで入った場（数を読んでいない）が
  // 現れて、「開けません」に見えるため
  function remove(placeId: string) {
    focusNext.current = { placeId: neighborAfterRemove(recent, placeId) }
    removeRecentPlace(placeId)
    setRecent((shown) => shown.filter((one) => one.placeId !== placeId))
    setSelected(null)
  }

  // 欄で Enter を押した時も、ボタンを押した時と同じ
  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (opening) return
    const step = beforeOpen(passphrase)
    if (step.do === 'show') {
      setMessage(step.message)
      return
    }
    setOpening(true)
    setMessage('')
    try {
      const next = afterFind(await openPlace(step.password))
      if (next.do === 'go') {
        navigate(next.to)
        return
      }
      setMessage(next.message)
    } catch {
      setMessage(openMessages.failed)
    }
    setOpening(false)
  }

  return (
    <main data-screen="home" className={styles.page}>
      <title>はじめ | くらメモ！</title>

      <ShootingStars />

      <Link to="/help" className={styles.help} data-part="help">
        使い方
      </Link>

      <div className={styles.left}>
        <AppIntro />

        {/* ビルを選んだ時は、箱が替わった事を読み上げる道具に伝える（名前と2つの数） */}
        <p className={styles.srOnly} role="status" data-part="place-status">
          {place ? placeLabel(place, placeInfo(counts, place.placeId)) : ''}
        </p>

        {place ? (
          <div ref={box} className={styles.boxSlot}>
            <PlaceBox
              place={place}
              info={placeInfo(counts, place.placeId)}
              onClose={() => {
                focusNext.current = { placeId: place.placeId }
                setSelected(null)
              }}
              onRemove={() => remove(place.placeId)}
            />
          </div>
        ) : (
          <>
            <Link to="/new" className={styles.primary} data-part="start-new">
              新しく始める
            </Link>

            <form className={styles.open} aria-label="途中の場を開く" onSubmit={open}>
              <label className={styles.field}>
                合言葉
                <input
                  type="text"
                  name="passphrase"
                  data-part="passphrase"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={passphrase}
                  onChange={(event) => setPassphrase(event.target.value)}
                />
              </label>
              <button type="submit" className={styles.primary} data-part="open-place" disabled={opening}>
                途中の場を開く
              </button>
              <p className={styles.message} role="alert" data-part="message">
                {message}
              </p>
            </form>
          </>
        )}

        {/* くらめちゃんの絵（動かない）。覚えた場がある時だけ、ひと言 */}
        <div className={styles.guide} data-part="home-guide">
          <img src={carryOn} alt="" width={768} height={768} />
          {recent.length > 0 && (
            <p data-part="home-guide-text">
              ビルから参加中の
              <wbr />
              プロジェクトを
              <wbr />
              見れるよ！
            </p>
          )}
        </div>
      </div>

      <RecentPlaces places={recent} counts={counts} selected={place?.placeId ?? null} onSelect={(placeId) => setSelected((now) => toggleSelected(now, placeId))} />
    </main>
  )
}
