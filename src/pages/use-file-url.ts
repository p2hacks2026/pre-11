import { useEffect, useState } from 'react'

/** 端末のファイルを、画面に出すための、端末の中だけの URL（blob:）にする。作れるまでは空。使い終わると、片付ける */
export function useFileUrl(file: Blob, type: string): string {
  const [made, setMade] = useState<{ file: Blob; url: string } | null>(null)
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([file], { type }))
    // 端末の中の URL は、作ったら片付ける物なので、effect で作って state に入れる
    // oxlint-disable-next-line react/set-state-in-effect
    setMade({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file, type])
  return made?.file === file ? made.url : ''
}
