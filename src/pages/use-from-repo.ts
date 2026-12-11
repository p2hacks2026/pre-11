import { useEffect, useState } from 'react'
import { fetchPlace } from '../api/places.ts'
import { latestGithubRepo } from './github-choice.ts'

/**
 * 「＋」から来た時の、元の場のいちばん新しい「GitHub から取り込んだ版」のリポジトリ。
 * 「＋」から来ていない時、GitHub の版が無い時、場を読めなかった時は null（何も選ばない）
 */
export function useFromRepo(from: string | null): string | null {
  const [repo, setRepo] = useState<string | null>(null)
  useEffect(() => {
    if (!from) return
    let active = true
    fetchPlace(from)
      .then((place) => {
        if (active) setRepo(place ? latestGithubRepo(place.versions) : null)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [from])
  return from ? repo : null
}
