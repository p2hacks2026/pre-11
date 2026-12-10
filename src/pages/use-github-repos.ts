import { useEffect, useState } from 'react'
import { type GithubRepo, fetchGithubRepos } from '../api/github.ts'

/**
 * この道具を入れたリポジトリの一覧（決まり「リポジトリを選ぶ」）。
 * idle は読まない時（ログインしていない時）、logged_out は GitHub がログインを受け付けなかった時、failed は読めなかった時
 */
export type GithubRepos =
  | { status: 'idle' | 'loading' | 'failed' | 'logged_out' }
  | { status: 'ready'; repos: GithubRepo[]; installUrl: string | null }

/** enabled は、GitHub でログインしているか。ログインしている時だけ読む */
export function useGithubRepos(enabled: boolean): GithubRepos {
  const [repos, setRepos] = useState<GithubRepos>({ status: 'loading' })
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    fetchGithubRepos(controller.signal)
      .then((list) => setRepos(list ? { status: 'ready', ...list } : { status: 'logged_out' }))
      .catch(() => {
        if (!controller.signal.aborted) setRepos({ status: 'failed' })
      })
    return () => controller.abort()
  }, [enabled])
  return enabled ? repos : { status: 'idle' }
}
