import { useEffect, useState } from 'react'
import type { GithubSource } from '../../shared/github.ts'
import { fetchPlace } from '../api/places.ts'
import { latestGithubSource } from './github-choice.ts'

/**
 * 「＋」から来た時の、元の場のいちばん新しい「GitHub から取り込んだ版」の出どころ（リポジトリとブランチを、初めから選ぶ）。
 * 「＋」から来ていない時、GitHub の版が無い時、場を読めなかった時は null（何も選ばない）
 */
export function useFromSource(from: string | null): GithubSource | null {
  const [source, setSource] = useState<GithubSource | null>(null)
  useEffect(() => {
    if (!from) return
    let active = true
    fetchPlace(from)
      .then((place) => {
        if (active) setSource(place ? latestGithubSource(place.versions) : null)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [from])
  return from ? source : null
}
