import { useEffect, useRef, useState } from 'react'
import { type Place, fetchPlace } from '../api/places.ts'
import { hasNewVersion, refreshIntervalMs, withVersions } from './review-refresh.ts'

/**
 * 決まり「更新」。開いた時に読んだ場（place）を、1分ごとに読み直す。
 * shown は、出す場（読み直した気づきなどと、並べてよい版だけ）。newVersion は、まだ並べていない版があるか。
 * showNewVersions を呼ぶと、新しい版も並べる。
 * 開き直した時と、自分で版を足して読み直した時（place が変わった時）は、その場を元にやり直す（自分で足した版は、すぐ並ぶ）。
 */
export function useRefresh(placeId: string | undefined, place: Place | null): { shown: Place | null; newVersion: boolean; showNewVersions: () => void; readAt: number | null } {
  // 読み直した場と、並べてよい版の数。どちらも、元にした place と組で持ち、place が変わったら使わない
  const [polled, setPolled] = useState<{ base: Place; place: Place; startedAt: number } | null>(null)
  const [accepted, setAccepted] = useState<{ base: Place; count: number } | null>(null)
  const current = useRef(place)
  useEffect(() => {
    current.current = place
  }, [place])

  useEffect(() => {
    if (!placeId) return
    const timer = setInterval(() => {
      const base = current.current
      if (!base) return
      const startedAt = Date.now()
      fetchPlace(placeId)
        .then((found) => {
          // 読み直している間に、開き直したり、自分で版を足したりした時は、使わない
          if (found && current.current === base) setPolled({ base, place: found, startedAt })
        })
        .catch(() => {
          // 読めなかった時は、次の1分で、もう一度読む
        })
    }, refreshIntervalMs)
    return () => clearInterval(timer)
  }, [placeId])

  const latest = place && polled?.base === place ? polled.place : place
  const count = place && accepted?.base === place ? accepted.count : (place?.versions.length ?? 0)
  return {
    // 読み直しを始めた時刻（読み直した場に無い気づきが、その後に置いた物か、取り下げられた物かを分ける。読み直していない時は null）
    readAt: place && polled?.base === place ? polled.startedAt : null,
    shown: latest ? withVersions(latest, count) : null,
    newVersion: hasNewVersion(latest, count),
    showNewVersions: () => {
      if (place && latest) setAccepted({ base: place, count: latest.versions.length })
    },
  }
}
