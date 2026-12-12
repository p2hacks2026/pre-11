import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { isKotlinPath } from '../../shared/github.ts'
import { type GithubUrl, listedPath, parseGithubUrl, splitBranch } from '../../shared/github-url.ts'
import { GITHUB_LOGIN_URL, type GithubList, fetchGithubBranches, fetchGithubFiles } from '../api/github.ts'
import Stage from '../Stage.tsx'
import { choiceKind, choiceLabel, chosenSources, fromBranchOf, matchingNames, refuseImport, shownNames } from './github-choice.ts'
import styles from './github-page.module.css'
import { NOT_GITHUB_URL, openFailedMessage } from './github-url-open.ts'
import GithubUrlForm from './GithubUrlForm.tsx'
import { fromPlaceOf, newPath } from './new-place.ts'
import { useFromSource } from './use-from-source.ts'
import { type GithubLoad, useGithubLoad } from './use-github-load.ts'
import { type GithubLogin, useGithubLogin } from './use-github-login.ts'
import { type GithubRepos, useGithubRepos } from './use-github-repos.ts'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// GitHub でログインしていない時は、「GitHub でログイン」ボタンが出て、一覧は出ない（決まり「GitHub でログイン」と、Issue #40 の AT-3）。
// ログインしていてもいなくても、GitHub の URL を貼って「開く」と、そのリポジトリ（とブランチ、ファイル）が選ばれる（決まり「URL で開く」）。
// 公開のリポジトリは、ログインしていなくても、ブランチとファイルが出る（読み方は src/api/github.ts）。
// ログインすると、この道具を入れたリポジトリの一覧が出る（決まり「リポジトリを選ぶ」）。
// リポジトリを選ぶと、ブランチ（最初は既定のブランチ）と、その中の PNG、JPEG、HTML のファイルと、Kotlin（.kt とプロジェクトのフォルダ）と、Web のアプリのフォルダと、Processing のスケッチのフォルダが出る。
// Web のアプリのフォルダは、一度に3つまで（決まり「Web のアプリの組み立て」）。
// ファイルは、いくつでも選べる。「取り込む」を押すと、選んだファイルの出どころ（一覧の順）を持って、新しく始める画面に戻る（決まり「ファイルを選ぶ」）。
// ファイルの中身は、ここでは読まない。場を作る時に読む（場を作る時の中身が版になる）。
// ブランチとファイルは、文字を打って絞り込める。「＋」から来た時は、元の場のリポジトリとブランチが、初めから選ばれている。

/** 非公開のリポジトリを選んだ時の、確かめの文（決まり「リポジトリを選ぶ」） */
export const PRIVATE_NOTE = 'この場の URL か合言葉を知っている人は、誰でもこの画面を見られます'
/** 非公開のリポジトリで Kotlin を選んでいる時に、上の文に続ける文（Kotlin の版は、コードを HTML の中に入れて動かすため） */
export const PRIVATE_CODE_NOTE = 'Kotlin のコードも、誰でも読めます'
/** 非公開のリポジトリで Processing のスケッチのフォルダを選んでいる時の文（Processing の版も、コードを HTML の中に入れて動かすため） */
export const PRIVATE_PROCESSING_NOTE = 'Processing のコードも、誰でも読めます'
/** この道具を入れたリポジトリが1つも無い時の文 */
export const NO_REPOS = 'この道具を、リポジトリに入れてください'
/** 選んだブランチに、取り込めるファイルが1つも無い時の文 */
export const NO_FILES = 'このブランチには、取り込めるファイル（PNG、JPEG、HTML、Kotlin、Web のアプリ）がありません'
/** 打った文字に合うブランチが無い時の文 */
export const NO_BRANCH_MATCH = '合うブランチがありません'
/** 打った文字に合うファイルが無い時の文 */
export const NO_FILE_MATCH = '合うファイルがありません'
/** この道具を入れたリポジトリがもうある時の、入れるための画面へのリンクの名前 */
export const INSTALL_MORE = 'ほかのリポジトリにも、この道具を入れる'

type Branches = { defaultBranch: string | null; branches: string[] }

export default function GithubPage() {
  const navigate = useNavigate()
  // レビューの場の「＋」から来た時の、元の場（決まり「タブ」）。新しく始める画面に戻る時に、持ったまま戻る
  const from = fromPlaceOf(useLocation().search)
  const back = newPath(from)
  const login = useGithubLogin()
  const repos = useGithubRepos(login === 'in')
  const [pickedRepoId, setSelectedRepoId] = useState<number | null>(null)
  const [chosenBranch, setChosenBranch] = useState<string | null>(null)
  // 選んだファイル。key は、選んだ時のリポジトリとブランチ（ほかのブランチを出している間は、選んでいないことにする）
  const [picked, setPicked] = useState<{ key: string; paths: string[] } | null>(null)
  const [branchQuery, setBranchQuery] = useState('')
  const [fileQuery, setFileQuery] = useState('')
  // 「開く」を押した URL。times は押した回数（同じ URL をもう一度開いた時も、読み直す）
  const [opened, setOpened] = useState<(GithubUrl & { times: number }) | null>(null)
  const [badUrl, setBadUrl] = useState(false)

  const list = repos.status === 'ready' ? repos.repos : []
  const inList = (name: string | undefined) => list.find((one) => one.fullName.toLowerCase() === name?.toLowerCase())
  // 自分で選ぶまでは、「＋」の元の場のリポジトリ（開いた人が見られない時は、何も選ばない）
  const fromSource = useFromSource(from)
  const chosenId = opened ? (inList(opened.repo)?.id ?? null) : (pickedRepoId ?? inList(fromSource?.repo)?.id ?? null)
  // 一覧に無いリポジトリ（公開の物）。URL で開いた物か、「＋」の元の場の物（一覧を読み終わるまでは、決めない）
  const listSettled = login !== 'loading' && (login !== 'in' || repos.status !== 'loading')
  const outsideRepo = chosenId !== null ? null : opened ? opened.repo : pickedRepoId === null && listSettled ? (fromSource?.repo ?? null) : null

  const repo = list.find((one) => one.id === chosenId)?.fullName ?? outsideRepo
  const branches = useGithubLoad<Branches>(repo ? JSON.stringify([repo, opened?.times ?? 0]) : null, (signal) => fetchGithubBranches(repo ?? '', signal))
  const names = branches.status === 'ready' ? branches.value.branches : []
  const defaultBranch = branches.status === 'ready' ? branches.value.defaultBranch : null
  // URL の中のブランチと、ファイルかフォルダの場所
  const target = opened?.rest ? splitBranch(opened.rest, defaultBranch ? [...names, defaultBranch] : names) : null
  // 選び直していない時は、URL のブランチ。URL で開いていなくて、元の場のリポジトリなら、元の場のブランチ。ほかは、既定のブランチ
  const branch = chosenBranch ?? (opened ? target?.branch : fromBranchOf(fromSource, repo, names)) ?? defaultBranch
  const filesKey = repo && branch ? JSON.stringify([repo, branch, opened?.times ?? 0]) : null
  const listing = useGithubLoad<GithubList>(filesKey, (signal) => fetchGithubFiles(repo ?? '', branch ?? '', signal))
  const files: GithubLoad<string[]> = listing.status === 'ready' ? { status: 'ready', value: listing.value.files } : listing
  const webApps = listing.status === 'ready' ? listing.value.webApps : []
  const processing = listing.status === 'ready' ? listing.value.processing : []
  // 取り込めないと断った時の選び方。選び直すと、文は消える
  const [refused, setRefused] = useState<string[] | null>(null)
  // 選び直していない時は、URL が指すファイルかフォルダ（一覧に無い時は、何も選ばない）
  const pointed = target && branch === target.branch && files.status === 'ready' ? listedPath(target.path, files.value) : null
  const selectedPaths = picked && picked.key === filesKey ? picked.paths : pointed ? [pointed] : []

  // GitHub がログインを受け付けなかった時（期限切れ・取り消し）は、ログインしていない時と同じ出し方
  const loggedOut = repos.status === 'logged_out' || [branches, files].some((load) => load.status === 'failed' && load.reason === 'not_logged_in')
  const failed = opened ? [branches, files].find((load) => load.status === 'failed') : undefined

  return (
    <GithubView
      login={loggedOut && login === 'in' ? 'out' : login}
      repos={repos}
      selectedRepoId={chosenId}
      // 開けなかったリポジトリは、出さない
      openedRepo={branches.status === 'failed' ? null : outsideRepo}
      onOpenUrl={(url) => {
        const next = parseGithubUrl(url)
        setBadUrl(next === null)
        if (!next) return
        setOpened({ ...next, times: (opened?.times ?? 0) + 1 })
        setSelectedRepoId(null)
        setChosenBranch(null)
        setPicked(null)
        setBranchQuery('')
        setFileQuery('')
      }}
      urlMessage={badUrl ? NOT_GITHUB_URL : failed?.status === 'failed' ? openFailedMessage(failed.reason) : ''}
      onSelectRepo={(repoId) => {
        setOpened(null)
        setBadUrl(false)
        setSelectedRepoId(repoId)
        setChosenBranch(null)
        setPicked(null)
        setBranchQuery('')
        setFileQuery('')
      }}
      branches={branches}
      branch={branch}
      onSelectBranch={(name) => {
        setChosenBranch(name)
        // ブランチを選び直した後は、URL の場所は使わない
        if (opened) setOpened({ ...opened, rest: null })
        setPicked(null)
        setFileQuery('')
      }}
      branchQuery={branchQuery}
      onBranchQuery={setBranchQuery}
      fileQuery={fileQuery}
      onFileQuery={setFileQuery}
      files={files}
      webApps={webApps}
      processing={processing}
      importMessage={refused && JSON.stringify(refused) === JSON.stringify(selectedPaths) ? refuseImport(selectedPaths, webApps) : ''}
      selectedPaths={selectedPaths}
      onTogglePath={(path) => {
        if (!filesKey) return
        const paths = selectedPaths.includes(path) ? selectedPaths.filter((one) => one !== path) : [...selectedPaths, path]
        setPicked({ key: filesKey, paths })
      }}
      onImport={() => {
        if (!repo || !branch || files.status !== 'ready') return
        if (refuseImport(selectedPaths, webApps)) return setRefused(selectedPaths)
        const github = chosenSources(repo, branch, files.value, selectedPaths, webApps, processing)
        if (github.length > 0) navigate(back, { state: { github } })
      }}
      back={back}
    />
  )
}

type ViewProps = {
  /** GitHub でログインしているか */
  login: GithubLogin
  /** この道具を入れたリポジトリの一覧 */
  repos: GithubRepos
  /** 選んだリポジトリの id。選んでいない時は null */
  selectedRepoId: number | null
  onSelectRepo: (repoId: number) => void
  /** 選んでいる、一覧に無いリポジトリ（URL で開いた公開の物など）。無い時は null */
  openedRepo?: string | null
  /** URL の欄で「開く」を押した時 */
  onOpenUrl?: (url: string) => void
  /** URL で開けなかった時の文 */
  urlMessage?: string
  /** 選んだリポジトリのブランチ */
  branches: GithubLoad<Branches>
  /** 選んでいるブランチ */
  branch: string | null
  onSelectBranch: (branch: string) => void
  /** ブランチの絞り込みに打った文字 */
  branchQuery?: string
  onBranchQuery?: (query: string) => void
  /** ファイルの絞り込みに打った文字 */
  fileQuery?: string
  onFileQuery?: (query: string) => void
  /** 選んだブランチの中の、取り込めるファイル（Kotlin はフォルダも）の場所 */
  files: GithubLoad<string[]>
  /** files のうちの、Web のアプリのフォルダ */
  webApps?: string[]
  /** files のうちの、Processing のスケッチのフォルダ */
  processing?: string[]
  /** 「取り込む」を押して、断った時の文 */
  importMessage?: string
  /** 選んだファイルの場所（いくつでも） */
  selectedPaths: string[]
  /** ファイルを、選ぶ・外す */
  onTogglePath: (path: string) => void
  /** 「取り込む」を押した時 */
  onImport: () => void
  /** 「閉じる」の行き先（新しく始める画面。「＋」から来た時は、元の場を持ったまま）。無い時は /new */
  back?: string
}

/** 画面の中身（テストから、それぞれの時の出方を見るため、分けてある） */
export function GithubView(props: ViewProps) {
  const { login, repos, selectedRepoId, openedRepo = null, onOpenUrl, urlMessage = '', selectedPaths, onImport, back = '/new', webApps = [], processing = [], importMessage = '' } = props
  const selected = repos.status === 'ready' ? repos.repos.find((repo) => repo.id === selectedRepoId) : undefined
  // 非公開かどうかは、一覧で分かる。読み終わる前に取り込むと、確かめの文が出ないままになる（URL で開いた時）
  const checking = login === 'loading' || (login === 'in' && (repos.status === 'idle' || repos.status === 'loading'))
  return (
    <main data-screen="github" className={styles.page}>
      <title>GitHub から選ぶ | くらメモ！</title>
      <Stage label="GitHub から選ぶ">
        {/* GitHub でログインしていない時だけ出る。押すと、ページごと GitHub の許可の画面へ移り、許可すると、この画面に戻る */}
        {login === 'out' && (
          <a href={GITHUB_LOGIN_URL} className={`${styles.linkButton} ${styles.login}`} data-part="login">
            GitHub でログイン
          </a>
        )}
        {/* 道具の鍵がまだ設定されていない時は、押しても GitHub へ移れないので、押せない形で出し、わけを添える */}
        {login === 'unavailable' && (
          <>
            <button type="button" className={styles.login} data-part="login" disabled>
              GitHub でログイン
            </button>
            <p className={styles.note} data-part="login-unavailable">
              GitHub でのログインは、まだ使えません（道具の鍵が設定されていません）
            </p>
          </>
        )}

        <GithubUrlForm onOpen={(url) => onOpenUrl?.(url)} message={urlMessage} />

        {login === 'in' && <Repos {...props} />}
        {openedRepo && (
          <p className={styles.note} data-part="opened-repo">
            リポジトリ: {openedRepo}
          </p>
        )}
        {(login === 'in' || openedRepo || selected) && <BranchAndFiles {...props} />}

        {/* 確かめの文。非公開のリポジトリを選んだ時だけ出る。Kotlin を選んでいる時は、コードの文が続く */}
        <p className={styles.note} role="status" data-part="private-note">
          {login === 'in' && selected?.private ? PRIVATE_NOTE : ''}
          {login === 'in' && selected?.private && selectedPaths.some((path) => isKotlinPath(path) && !webApps.includes(path) && !processing.includes(path)) && (
            <span className={styles.noteLine} data-part="private-code-note">
              {PRIVATE_CODE_NOTE}
            </span>
          )}
          {login === 'in' && selected?.private && selectedPaths.some((path) => processing.includes(path)) && (
            <span className={styles.noteLine} data-part="private-processing-note">
              {PRIVATE_PROCESSING_NOTE}
            </span>
          )}
        </p>

        <p className={styles.refused} role="alert" data-part="import-message">
          {importMessage}
        </p>

        <section className={styles.actions} aria-label="取り込む・閉じる">
          {/* ファイルを選ぶと、押せる。押すと、新しく始める画面に戻る */}
          <button type="button" data-part="import" disabled={checking || (!selected && !openedRepo) || selectedPaths.length === 0} onClick={onImport}>
            取り込む
          </button>
          <Link to={back} className={`${styles.linkButton} ${styles.close}`} data-part="close">
            閉じる
          </Link>
        </section>
      </Stage>
    </main>
  )
}

/** リポジトリの一覧（ログインした時だけ出る） */
function Repos({ repos, selectedRepoId, onSelectRepo }: ViewProps) {
  const list = useRef<HTMLUListElement>(null)
  // 初めから選ばれている物が、一覧の下の方にある時も見えるように、一覧の中だけを送る
  useEffect(() => {
    const box = list.current
    const item = box?.querySelector('input:checked')?.closest('li')
    if (!box || !item) return
    // 隠れている分だけを送る（下の端で半分見えている物を押した時に、一覧が大きく動かないように）
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top
    const below = top + item.offsetHeight - box.clientHeight
    if (top < 0) box.scrollTop += top
    else if (below > 0) box.scrollTop += below
  }, [selectedRepoId, repos.status])
  return (
    <fieldset className={styles.group} data-part="repos">
      <legend>リポジトリ</legend>
      {repos.status === 'ready' && repos.repos.length > 0 && (
        <ul className={styles.list} ref={list}>
          {repos.repos.map((repo) => (
            <li key={repo.id} data-part="repo">
              <label>
                <input type="radio" name="repo" value={repo.id} checked={repo.id === selectedRepoId} onChange={() => onSelectRepo(repo.id)} />
                {repo.fullName}
              </label>
            </li>
          ))}
        </ul>
      )}
      {/* ほかのリポジトリに入れに行く道。同じタブで移る */}
      {repos.status === 'ready' && repos.repos.length > 0 && repos.installUrl && (
        <a href={repos.installUrl} className={styles.more} data-part="install-more">
          {INSTALL_MORE}
        </a>
      )}
      {repos.status === 'ready' && repos.repos.length === 0 && (
        <div className={styles.empty}>
          <p data-part="no-repos">{NO_REPOS}</p>
          {/* 入れるための GitHub の画面。同じタブで移る（道具の設定で、入れた後にこの画面へ戻せる） */}
          {repos.installUrl && (
            <a href={repos.installUrl} className={styles.linkButton} data-part="install">
              GitHub で、この道具を入れる
            </a>
          )}
        </div>
      )}
      {repos.status === 'failed' && (
        <p className={styles.empty} data-part="repos-failed">
          リポジトリの一覧を読めませんでした
        </p>
      )}
    </fieldset>
  )
}

/** ブランチを選ぶ所と、ファイルを選ぶ所（リポジトリを選ぶと、選べる） */
function BranchAndFiles({ repos, selectedRepoId, openedRepo, branches, branch, onSelectBranch, files, webApps = [], processing = [], selectedPaths, onTogglePath, branchQuery = '', onBranchQuery, fileQuery = '', onFileQuery }: ViewProps) {
  const repo = openedRepo ?? (repos.status === 'ready' ? (repos.repos.find((one) => one.id === selectedRepoId)?.fullName ?? '') : '')
  const label = (path: string) => choiceLabel(path, repo)
  const names = branches.status === 'ready' ? branches.value.branches : []
  const defaultBranch = branches.status === 'ready' ? branches.value.defaultBranch : null
  // 既定のブランチと、選んでいるブランチが、一覧の上限の外にある時も、候補に出す
  const outside = [...new Set([defaultBranch, branch])].filter((name): name is string => name !== null && !names.includes(name))
  const all = [...outside, ...names]
  // 絞り込んでも、既定のブランチと、選んでいるブランチは残す
  const options = shownNames(all, branchQuery, [defaultBranch, branch])
  const branchMatches = matchingNames(all, branchQuery).length
  const paths = files.status === 'ready' ? files.value : []
  // 選んだファイルは、絞り込んでも隠さない（何を取り込むかが、見えるように）
  const shownPaths = shownNames(paths, fileQuery, selectedPaths, label)
  return (
    <>
      <div className={styles.field}>
        <label htmlFor="github-branch">ブランチ</label>
        <input
          type="search"
          className={styles.filter}
          data-part="branch-filter"
          aria-label="ブランチを絞り込む"
          placeholder="文字を打って絞り込む"
          value={branchQuery}
          disabled={branches.status !== 'ready'}
          onChange={(event) => onBranchQuery?.(event.target.value)}
        />
        <select
          id="github-branch"
          name="branch"
          data-part="branch"
          value={branch ?? ''}
          disabled={branches.status !== 'ready' || options.length === 0}
          onChange={(event) => onSelectBranch(event.target.value)}
        >
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {/* 選ぶ欄は閉じていて中が見えないので、絞り込んだ結果を文でも出す */}
        <p className={styles.count} role="status" data-part="branch-count">
          {branches.status !== 'ready' || !branchQuery.trim() ? '' : branchMatches === 0 ? NO_BRANCH_MATCH : `合うブランチ: ${branchMatches}件`}
        </p>
      </div>
      {branches.status === 'failed' && (
        <p className={styles.note} data-part="branches-failed">
          ブランチを読めませんでした
        </p>
      )}

      <fieldset className={styles.group} data-part="files">
        <legend>ファイル</legend>
        {files.status === 'ready' && files.value.length > 0 && (
          <>
            <input
              type="search"
              className={`${styles.filter} ${styles.fileFilter}`}
              data-part="file-filter"
              aria-label="ファイルを絞り込む"
              placeholder="文字を打って絞り込む"
              value={fileQuery}
              onChange={(event) => onFileQuery?.(event.target.value)}
            />
            {/* 置き場所は、いつも置いておく（後から作った物は、読み上げられないことがある） */}
            <p className={styles.count} role="status" data-part="no-file-match">
              {matchingNames(paths, fileQuery, label).length === 0 ? NO_FILE_MATCH : ''}
            </p>
            <ul className={styles.list}>
              {shownPaths.map((path) => (
                <li key={path} data-part="file">
                  <label>
                    <input type="checkbox" name="file" value={path} checked={selectedPaths.includes(path)} onChange={() => onTogglePath(path)} />
                    {label(path)}
                    {choiceKind(path, webApps, processing) && (
                      <span className={styles.kind} data-part="file-kind">
                        {choiceKind(path, webApps, processing)}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        {files.status === 'ready' && files.value.length === 0 && (
          <p className={styles.empty} data-part="no-files">
            {NO_FILES}
          </p>
        )}
        {files.status === 'failed' && (
          <p className={styles.empty} data-part="files-failed">
            ファイルを読めませんでした
          </p>
        )}
      </fieldset>
    </>
  )
}
