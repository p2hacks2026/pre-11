import { useEffect, useState } from 'react'
import { type Place, fetchPlace } from '../api/places.ts'

/**
 * 場を読む（決まり「場の作り方」）。場の URL を開けば、どの端末でも、置いてある版と気づきが出る。
 * place は、無い場と、読めなかった場と、読んでいる間は null。loading は、読んでいる間は true
 */
export function usePlace(placeId: string | undefined): { place: Place | null; loading: boolean } {
  const [loaded, setLoaded] = useState<{ placeId: string; place: Place | null } | null>(null)
  useEffect(() => {
    let current = true
    if (placeId) {
      fetchPlace(placeId)
        .then((found) => {
          if (current) setLoaded({ placeId, place: found })
        })
        .catch(() => {
          // 読めなかった時は、場が無い時と同じ出し方
          if (current) setLoaded({ placeId, place: null })
        })
    }
    return () => {
      current = false
    }
  }, [placeId])
  // 別の場へ移った直後は、前の場の物を出さない
  const place = loaded && loaded.placeId === placeId ? loaded.place : null
  const loading = typeof window !== 'undefined' && Boolean(placeId) && loaded?.placeId !== placeId
  return { place, loading }
}
