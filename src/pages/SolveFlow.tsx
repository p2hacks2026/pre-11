import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { HTML_TYPE, fileTypeOf } from '../../shared/files.ts'
import { type GithubSource, isFolderPath, isKotlinSource, sourceName } from '../../shared/github.ts'
import { BuildError, buildWebApps } from '../api/builds.ts'
import { githubKotlinToVersionFile } from '../kotlin/from-github.ts'
import { KotlinError, isKotlinFileName, kotlinToVersionFile } from '../kotlin/to-version.ts'
import { ProcessingError, isProcessingFileName, processingToVersionFile, zipIsProcessing } from '../processing/to-version.ts'
import { githubProcessingToVersionFile, isProcessingFolder } from '../processing/from-github.ts'
import { GITHUB_LOGIN_URL, GithubError, fetchGithubFile } from '../api/github.ts'
import { CreatePlaceError, type Place, type Version, addVersion, screenOfAfter, screenOfVersion } from '../api/places.ts'
import { readName } from '../name.ts'
import { BulbMark } from './Bulb.tsx'
import type { BulbOnScreen } from './review-bulbs.ts'
import { afterImportFailed, latestSource, messages as latestMessages } from './review-latest.ts'
import { afterSolveFailed, isChosen, sameBytes, solveMessages } from './review-solve.ts'
import { beforeAdd, htmlWidthFor } from './review-versions.ts'
import SolveScreen from './SolveScreen.tsx'
import styles from './solve.module.css'
import { afterBuildFailed, buildingText } from './web-build.ts'
import { useFileUrl } from './use-file-url.ts'
import { type AfterScreen, useSolveCompare } from './use-solve-compare.ts'

// 解決（決まり「解決」）。カードの「解決」を押すと、レビューの場の上に重ねて出る。
// 「修正後の画面を選ぶ」→「解決する気づきを選ぶ」→「解決にする」。どちらの所でも「やめる」を押すと、何も変わらない。
// 版ができるのは、「解決にする」を押した時だけ（それまで、修正後の画面は、端末の中にだけある）。
// Web のアプリの版の「GitHub の最新を取り込む」は、組み立てを待つ（決まり「Web のアプリの組み立て」）。「やめる」で、待つのをやめる。

/** 解決にできた時に、演出へ渡す物 */
export type Solved = {
  /** 前の画面の版 */
  before: Version
  after: AfterScreen
  /** できた版の番号 */
  number: number
  /** 解決にした気づきと、前の画面の上の電球の所 */
  solved: BulbOnScreen[]
}

type Props = {
  place: Place
  /** 「解決」を押したカードの気づきの番号 */
  pressed: number
  /** 解決していない気づきと、いちばん新しい版の上の所 */
  bulbs: BulbOnScreen[]
  /** 「やめる」。stale は、ほかの人が先に画面を新しくしていた時（場を読み直す） */
  onCancel: (stale: boolean) => void
  onSolved: (done: Solved) => void
}

/** 「解決にする」を押してから、解決の演出が出るまで出す文 */
export const SOLVING_NOTE = '解決にしています…'

export default function SolveFlow({ place, pressed, bulbs, onCancel, onSolved }: Props) {
  const navigate = useNavigate()
  const placePath = `/review/${encodeURIComponent(place.id)}`
  // 前の画面は、開いた時の、いちばん新しい版（開いている間に変わらない。変わった時は、送る所で断られる）
  const [before] = useState(() => place.versions[place.versions.length - 1])
  const [after, setAfter] = useState<AfterScreen | null>(null)
  const [message, setMessage] = useState('')
  const [login, setLogin] = useState(false)
  const [busy, setBusy] = useState(false)
  // 「解決にする」を送っている間
  const [solving, setSolving] = useState(false)
  // 組み立てを待つ間の文。待っていない時は ''
  const [building, setBuilding] = useState('')
  const busyNow = useRef(false)
  const stale = useRef(false)
  // 閉じた後に、読み込みが終わった時は、何もしない
  const open = useRef(true)
  // 読み込みや Kotlin の確かめの途中で閉じた時に、止める
  const converting = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const source = latestSource(place.versions)

  function cancel() {
    // 「解決にする」を送っている間は、やめられない（版ができたのに、やめた形に見えないように）
    if (busyNow.current && after) return
    open.current = false
    onCancel(stale.current)
  }
  useEffect(() => {
    open.current = true
    dialog.current?.focus({ preventScroll: true })
    return () => {
      open.current = false
      converting.current?.abort()
    }
  }, [after])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) cancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  /** 選んだファイルを、修正後の画面にする。受け取れない物は、文を出す */
  function choose(file: File, github: GithubSource | null, htmlWidth = htmlWidthFor(place.versions), build?: string) {
    const step = beforeAdd(file, readName() ?? '')
    if (step.do === 'show') return setMessage(step.message)
    if (step.do === 'go') return navigate(step.to, { state: { from: placePath } })
    const html = fileTypeOf(file) === HTML_TYPE
    setMessage('')
    setLogin(false)
    setAfter({ file, kind: html ? 'html' : 'image', htmlWidth: html ? htmlWidth : undefined, github, build, screen: github || !html ? undefined : place.versions[0]?.screen })
  }
  function chosenFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // 同じファイルを、もう一度選んでも、届くように
    event.target.value = ''
    if (!file) return
    if (isKotlinFileName(file.name) || isProcessingFileName(file.name)) void chooseKotlin(file)
    else choose(file, null)
  }
  /**
   * zip と .kt と .pde は、HTML 1つにまとめてから、修正後の画面にする。
   * Kotlin の出る幅は、スマホの幅（決まり「Kotlin の取り込み」）。Processing は、HTML の版と同じに、前の版の幅を引き継ぐ。
   * zip は、中に .kt が無く .pde がある時は Processing、ほかは Kotlin（決まり「Processing の取り込み」）
   */
  async function chooseKotlin(file: File) {
    if (busyNow.current) return
    busyNow.current = true
    setBusy(true)
    setMessage('')
    setLogin(false)
    const controller = new AbortController()
    converting.current = controller
    try {
      const processing = isProcessingFileName(file.name) || (await zipIsProcessing(file))
      const html = processing ? await processingToVersionFile(file, { signal: controller.signal }) : await kotlinToVersionFile(file, { signal: controller.signal })
      if (open.current) choose(html, null, processing ? undefined : 'phone')
    } catch (error) {
      if (open.current) setMessage(error instanceof KotlinError || error instanceof ProcessingError ? error.message : solveMessages.failed)
    } finally {
      busyNow.current = false
      setBusy(false)
    }
  }
  /** 「GitHub の最新を取り込む」（決まり「最新を取り込む」） */
  async function importLatest() {
    if (!source || busyNow.current) return
    // 組み立ては何分も待つので、名前が無い時は、待たせる前に、名前を入れる画面へ
    if (source.webApp && !(readName() ?? '').trim()) return navigate('/name', { state: { from: placePath } })
    busyNow.current = true
    setBusy(true)
    setMessage('')
    setLogin(false)
    const controller = new AbortController()
    converting.current = controller
    try {
      // Kotlin の版は、同じフォルダか .kt の、今のコードからまとめ直す。Web のアプリの版は、今のコミットで組み立て直す。
      // Processing の版も、同じフォルダの、今のコードからまとめ直す（版の出どころには種類が残らないので、フォルダの今の中身で見分ける）
      const processing = !source.webApp && isFolderPath(source.path) && (await isProcessingFolder(source, controller.signal))
      const target = processing ? { ...source, processing: true } : source
      const kotlin = isKotlinSource(target)
      let build: string | undefined
      let file: File
      if (source.webApp) {
        setBuilding(buildingText([sourceName(source)]))
        const [built] = await buildWebApps([source], { signal: controller.signal, placeId: place.id })
        file = built.file
        build = built.buildId
      } else {
        file = processing
          ? await githubProcessingToVersionFile(target, { signal: controller.signal })
          : kotlin
            ? await githubKotlinToVersionFile(source, { signal: controller.signal })
            : await fetchGithubFile(source, controller.signal)
      }
      // 前に取り込んだ版（いちばん新しい「GitHub から取り込んだ版」）と、中身が同じ時は、進まない
      const last = [...place.versions].reverse().find((version) => version.github)
      const kept = last ? await fetch(last.fileUrl) : null
      const same = kept?.ok ? sameBytes(await kept.arrayBuffer(), await file.arrayBuffer()) : false
      if (!open.current) return
      if (same) setMessage(latestMessages.unchanged)
      else choose(file, target, kotlin ? 'phone' : undefined, build)
    } catch (error) {
      if (!open.current) return
      if (error instanceof KotlinError || error instanceof ProcessingError) return setMessage(error.message)
      const failed = error instanceof BuildError ? afterBuildFailed(error) : afterImportFailed(error instanceof GithubError ? error.reason : 'failed')
      setMessage(failed.message)
      setLogin(failed.login)
    } finally {
      busyNow.current = false
      setBusy(false)
      setBuilding('')
    }
  }

  /** 「解決にする」 */
  async function solve(numbers: number[]) {
    if (!after || busyNow.current || numbers.length === 0) return
    const name = (readName() ?? '').trim()
    if (!name) return navigate('/name', { state: { from: placePath } })
    busyNow.current = true
    setBusy(true)
    setSolving(true)
    setMessage('')
    setLogin(false)
    try {
      const width = after.htmlWidth ?? htmlWidthFor(place.versions)
      const number = await addVersion(place.id, after.file, name, width, { numbers, base: before.number }, after.github, after.build ?? null, screenOfAfter(after) ?? null)
      onSolved({ before, after, number, solved: bulbs.filter((bulb) => numbers.includes(bulb.notice.number)) })
    } catch (error) {
      const reason = error instanceof CreatePlaceError ? error.reason : 'failed'
      const failed = afterSolveFailed(reason, after.github !== null)
      // 一度でも古いと分かったら、後で別の理由で失敗しても、閉じた時に読み直す
      stale.current ||= reason === 'stale_version'
      setMessage(failed.message)
      setLogin(failed.login)
    } finally {
      busyNow.current = false
      setBusy(false)
      setSolving(false)
    }
  }

  const notices = (
    <>
      {/* 「解決にする」を押してから、解決の演出が出るまで。空の時も、1 行ぶんの高さを空けて、出ても、ほかの物が動かない */}
      {after && (
        <p className={styles.working} role="status" data-part="solve-working">
          {solving ? SOLVING_NOTE : ''}
        </p>
      )}
      <p className={styles.message} role="alert" data-part="solve-message">
        {message}
      </p>
      {login && (
        <a href={GITHUB_LOGIN_URL} className={styles.sub} data-part="solve-login">
          GitHub でログイン
        </a>
      )}
    </>
  )

  return (
    <div className={styles.backdrop} data-part="solve-backdrop">
      <div
        ref={dialog}
        className={after ? styles.selectDialog : styles.pickDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="solve-heading"
        tabIndex={-1}
        data-part={after ? 'solve-select' : 'solve-pick'}
      >
        <h2 id="solve-heading" className={styles.heading}>
          {after ? '解決する気づきを選ぶ' : '修正後の画面を選ぶ'}
        </h2>
        {after ? (
          <SolveSelect before={before} after={after} bulbs={bulbs} pressed={pressed} busy={busy} onSolve={solve} onCancel={cancel}>
            {notices}
          </SolveSelect>
        ) : (
          <>
            <input ref={input} type="file" accept="image/png,image/jpeg,text/html,.html,.htm,.zip,.kt,.pde,application/zip,application/x-zip-compressed" hidden onChange={chosenFile} data-part="solve-input" />
            <button type="button" className={styles.main} data-part="solve-file" onClick={() => input.current?.click()} disabled={busy}>
              ファイルから選ぶ
            </button>
            {source && (
              <button type="button" className={styles.main} data-part="solve-latest" onClick={importLatest} disabled={busy}>
                GitHub の最新を取り込む
              </button>
            )}
            <p className={styles.building} role="status" data-part="solve-building">
              {building}
            </p>
            {notices}
            <button type="button" className={styles.sub} data-part="solve-cancel" onClick={cancel}>
              やめる
            </button>
          </>
        )}
      </div>
    </div>
  )
}

type SelectProps = {
  before: Version
  after: AfterScreen
  bulbs: BulbOnScreen[]
  pressed: number
  busy: boolean
  onSolve: (numbers: number[]) => void
  onCancel: () => void
  /** 一覧とボタンの間に出す物（失敗した時の文） */
  children?: ReactNode
}

/** 「解決する気づきを選ぶ」。前の画面と修正後の画面が並び、解決していない気づきの全部が、番号と一言の一覧で出る */
export function SolveSelect({ before, after, bulbs, pressed, busy, onSolve, onCancel, children }: SelectProps) {
  const url = useFileUrl(after.file, after.kind === 'html' ? HTML_TYPE : after.file.type)
  const compare = useSolveCompare({ before, after, bulbs })
  // 人が一覧で、選んだり外したりした物
  const [overrides, setOverrides] = useState<ReadonlyMap<number, boolean>>(new Map())
  const list = [...bulbs].sort((a, b) => a.notice.number - b.notice.number)
  const chosen = list.map((bulb) => bulb.notice.number).filter((number) => isChosen(number, overrides, pressed, compare.suggested))
  return (
    <>
      <div className={styles.pair}>
        <SolveScreen side="before" caption="前" src={before.fileUrl} kind={before.kind === 'html' ? 'html' : 'image'} htmlWidth={before.htmlWidth} screen={screenOfVersion(before)} touchable>
          {bulbs.map(({ notice, point: [x, y] }) => (
            <span key={notice.number} className={styles.bulb} style={{ left: `${x}%`, top: `${y}%` }} data-part="solve-bulb" data-chosen={chosen.includes(notice.number)}>
              <BulbMark lit={false} size={24} />
              <b>{notice.number}</b>
            </span>
          ))}
          {compare.beforeLayer}
        </SolveScreen>
        <SolveScreen side="after" caption="修正後" src={url} kind={after.kind} htmlWidth={after.htmlWidth} screen={screenOfAfter(after)} touchable overlay={compare.sweep} onShown={compare.onAfterShown}>
          {compare.afterLayer}
        </SolveScreen>
      </div>
      {compare.note}
      <ul className={styles.list} data-part="solve-list">
        {list.map(({ notice }) => (
          <li key={notice.number}>
            <label>
              <input
                type="checkbox"
                data-part="solve-check"
                data-notice={notice.number}
                checked={chosen.includes(notice.number)}
                disabled={busy}
                onChange={(event) => {
                  const checked = event.target.checked
                  setOverrides((now) => new Map(now).set(notice.number, checked))
                }}
              />
              <span className={styles.number}>{notice.number}</span>
              <span className={styles.word}>{notice.word}</span>
            </label>
          </li>
        ))}
      </ul>
      {children}
      <div className={styles.actions}>
        <button type="button" className={styles.sub} data-part="solve-cancel" onClick={onCancel} disabled={busy}>
          やめる
        </button>
        <button type="button" className={styles.main} data-part="solve-submit" onClick={() => onSolve(chosen)} disabled={busy || chosen.length === 0}>
          解決にする
        </button>
      </div>
    </>
  )
}
