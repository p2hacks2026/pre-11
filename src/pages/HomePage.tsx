import { type FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { type PlaceCounts, fetchPlaceCounts, openPlace } from '../api/places.ts'
import { leaveReview, readRecentPlaces, removeRecentPlace } from '../recent-places.ts'
import Bulb from './Bulb.tsx'
import { afterFind, beforeOpen, openMessages } from './home-open.ts'
import styles from './home-page.module.css'
import RecentPlaces from './RecentPlaces.tsx'

// 画面「はじめ」。仕様書の表の「見える物」を、仮の並びで置く。
// 合言葉を入れて「途中の場を開く」を押すと、その合言葉の場のレビューの場へ（決まり「途中の場を開く」）。判断は home-open.ts にある。
export default function HomePage() {
  const navigate = useNavigate()
  const [passphrase, setPassphrase] = useState('')
  const [message, setMessage] = useState('')
  const [opening, setOpening] = useState(false)
  // 前に入った場（決まり「前に入った場」）。端末が覚えた物を出し、数は、この画面を開いた時にまとめて読む
  const [recent, setRecent] = useState(readRecentPlaces)
  const [counts, setCounts] = useState<Map<string, PlaceCounts> | null>(null)

  useEffect(() => {
    leaveReview()
    const placeIds = readRecentPlaces().map((place) => place.placeId)
    if (placeIds.length === 0) return
    let current = true
    fetchPlaceCounts(placeIds)
      .then((found) => {
        if (current) setCounts(new Map(found.map((one) => [one.placeId, one])))
      })
      .catch(() => {
        // 読めなかった時は、数を出さずに、名前だけの行を出す（押せば入れる）
      })
    return () => {
      current = false
    }
  }, [])

  // 「外す」。出ている行から、押した行だけを引く。端末を読み直すと、別のタブで入った場（数を読んでいない）が
  // 現れて、「開けません」に見えるため
  function remove(placeId: string) {
    removeRecentPlace(placeId)
    setRecent((shown) => shown.filter((place) => place.placeId !== placeId))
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
      <title>はじめ</title>

      <header className={styles.heading}>
        <h1 className={styles.name} data-part="app-name">
          <Bulb lit={false} size={26} />
          びっくりレビュー
        </h1>
        <p className={styles.tagline} data-part="tagline">
          {/* 折り返す時は、読点の後で折る（語の途中で切れないように） */}
          <span>画面に電球を置いて、</span>
          <span>気づいた所を仲間と伝え合う</span>
        </p>
      </header>

      <Link to="/new" className={styles.linkButton} data-part="start-new">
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
        <button type="submit" data-part="open-place" disabled={opening}>
          途中の場を開く
        </button>
        <p className={styles.message} role="alert" data-part="message">
          {message}
        </p>
      </form>

      <RecentPlaces places={recent} counts={counts} onRemove={remove} />

      <Link to="/help" className={styles.linkButton} data-part="help">
        使い方
      </Link>
    </main>
  )
}
