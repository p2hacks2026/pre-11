import { useEffect, useState } from 'react'
import { GithubError } from '../api/github.ts'

/** GitHub から読む物の様子。failed の reason は、Worker が返した error の語（not_logged_in など） */
export type GithubLoad<T> = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; value: T } | { status: 'failed'; reason: string }

/**
 * key が変わるたびに、load で読み直す（決まり「ファイルを選ぶ」の、ブランチとファイル）。key が null の時は読まない（idle）。
 * 別の key へ移った直後は、前の key の物を出さない
 */
export function useGithubLoad<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): GithubLoad<T> {
  const [loaded, setLoaded] = useState<{ key: string; load: GithubLoad<T> } | null>(null)
  useEffect(() => {
    if (key === null) return
    const controller = new AbortController()
    load(controller.signal)
      .then((value) => setLoaded({ key, load: { status: 'ready', value } }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoaded({ key, load: { status: 'failed', reason: error instanceof GithubError ? error.reason : 'failed' } })
      })
    return () => controller.abort()
    // load は、key から決まる物なので、key だけを見る
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (key === null) return { status: 'idle' }
  return loaded && loaded.key === key ? loaded.load : { status: 'loading' }
}
