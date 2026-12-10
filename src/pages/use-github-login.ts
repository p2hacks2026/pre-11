import { useEffect, useState } from 'react'
import { fetchGithubSession } from '../api/github.ts'

/**
 * GitHub でログインしているか（決まり「GitHub でログイン」）。
 * loading は読んでいる間、out はログインしていない、in はログインしている、unavailable は道具の鍵がまだ設定されていない
 */
export type GithubLogin = 'loading' | 'out' | 'in' | 'unavailable'

export function useGithubLogin(): GithubLogin {
  const [login, setLogin] = useState<GithubLogin>('loading')
  useEffect(() => {
    const controller = new AbortController()
    fetchGithubSession(controller.signal)
      .then((session) => setLogin(!session.configured ? 'unavailable' : session.loggedIn ? 'in' : 'out'))
      .catch(() => {
        // 読めなかった時は、ログインしていない時と同じ出し方（押せば、もう1度ログインを始められる）
        if (!controller.signal.aborted) setLogin('out')
      })
    return () => controller.abort()
  }, [])
  return login
}
