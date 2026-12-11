import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import type { GithubSource } from '../../shared/github.ts'
import { GITHUB_LOGIN_URL, fetchGithubBranches, fetchGithubFiles } from '../api/github.ts'
import Stage from '../Stage.tsx'
import { choiceKind, choiceLabel, fromBranchOf, matchingNames, shownNames } from './github-choice.ts'
import styles from './github-page.module.css'
import { fromPlaceOf, newPath } from './new-place.ts'
import { useFromSource } from './use-from-source.ts'
import { type GithubLoad, useGithubLoad } from './use-github-load.ts'
import { type GithubLogin, useGithubLogin } from './use-github-login.ts'
import { type GithubRepos, useGithubRepos } from './use-github-repos.ts'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// GitHub でログインしていない時は、「GitHub でログイン」ボタンが出て、一覧は出ない（決まり「GitHub でログイン」と、Issue #40 の AT-3）。
// ログインすると、この道具を入れたリポジトリの一覧が出る（決まり「リポジトリを選ぶ」）。
// リポジトリを選ぶと、ブランチ（最初は既定のブランチ）と、その中の PNG、JPEG、HTML のファイルと、Kotlin（.kt とプロジェクトのフォルダ）が出る。
// ファイルは、いくつでも選べる。「取り込む」を押すと、選んだファイルの出どころ（一覧の順）を持って、新しく始める画面に戻る（決まり「ファイルを選ぶ」）。
// ファイルの中身は、ここでは読まない。場を作る時に読む（場を作る時の中身が版になる）。
// ブランチとファイルは、文字を打って絞り込める。「＋」から来た時は、元の場のリポジトリとブランチが、初めから選ばれている。

/** 非公開のリポジトリを選んだ時の、確かめの文（決まり「リポジトリを選ぶ」） */
export const PRIVATE_NOTE = 'この場の URL か合言葉を知っている人は、誰でもこの画面を見られます'
/** この道具を入れたリポジトリが1つも無い時の文 */
export const NO_REPOS = 'この道具を、リポジトリに入れてください'
/** 選んだブランチに、取り込めるファイルが1つも無い時の文 */
export const NO_FILES = 'このブランチには、取り込めるファイル（PNG、JPEG、HTML、Kotlin）がありません'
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

  // 自分で選ぶまでは、「＋」の元の場のリポジトリ（一覧に無い時は、何も選ばない）
  const fromSource = useFromSource(from)
  const fromRepo = fromSource?.repo.toLowerCase()
  const rememberedRepoId = repos.status === 'ready' ? (repos.repos.find((one) => one.fullName.toLowerCase() === fromRepo)?.id ?? null) : null
  const selectedRepoId = pickedRepoId ?? rememberedRepoId

  const repo = repos.status === 'ready' ? (repos.repos.find((one) => one.id === selectedRepoId)?.fullName ?? null) : null
  const branches = useGithubLoad<Branches>(repo, (signal) => fetchGithubBranches(repo ?? '', signal))
  // 選び直していない時は、元の場のリポジトリなら、元の場のブランチ（もう無い時と、ほかのリポジトリは、既定のブランチ）
  const fromBranch = fromBranchOf(fromSource, repo, branches.status === 'ready' ? branches.value.branches : [])
  const branch = chosenBranch ?? fromBranch ?? (branches.status === 'ready' ? branches.value.defaultBranch : null)
  const filesKey = repo && branch ? JSON.stringify([repo, branch]) : null
  const files = useGithubLoad<string[]>(filesKey, (signal) => fetchGithubFiles(repo ?? '', branch ?? '', signal))
  const selectedPaths = picked && picked.key === filesKey ? picked.paths : []

  // GitHub がログインを受け付けなかった時（期限切れ・取り消し）は、ログインしていない時と同じ出し方
  const loggedOut = repos.status === 'logged_out' || [branches, files].some((load) => load.status === 'failed' && load.reason === 'not_logged_in')

  return (
    <GithubView
      login={loggedOut ? 'out' : login}
      repos={repos}
      selectedRepoId={selectedRepoId}
      onSelectRepo={(repoId) => {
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
        setPicked(null)
        setFileQuery('')
      }}
      branchQuery={branchQuery}
      onBranchQuery={setBranchQuery}
      fileQuery={fileQuery}
      onFileQuery={setFileQuery}
      files={files}
      selectedPaths={selectedPaths}
      onTogglePath={(path) => {
        if (!filesKey) return
        const paths = selectedPaths.includes(path) ? selectedPaths.filter((one) => one !== path) : [...selectedPaths, path]
        setPicked({ key: filesKey, paths })
      }}
      onImport={() => {
        if (!repo || !branch || files.status !== 'ready') return
        // 選んだ順ではなく、一覧の順（タブの並びになる）
        const github: GithubSource[] = files.value.filter((path) => selectedPaths.includes(path)).map((path) => ({ repo, branch, path }))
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
  const { login, repos, selectedRepoId, selectedPaths, onImport, back = '/new' } = props
  const selected = repos.status === 'ready' ? repos.repos.find((repo) => repo.id === selectedRepoId) : undefined
  return (
    <main data-screen="github" className={styles.page}>
      <title>GitHub から選ぶ</title>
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

        {login === 'in' && (
          <>
            <Repos {...props} />
            <BranchAndFiles {...props} />
          </>
        )}

        {/* 確かめの文。非公開のリポジトリを選んだ時だけ出る */}
        <p className={styles.note} role="status" data-part="private-note">
          {login === 'in' && selected?.private ? PRIVATE_NOTE : ''}
        </p>

        <section className={styles.actions} aria-label="取り込む・閉じる">
          {/* ファイルを選ぶと、押せる。押すと、新しく始める画面に戻る */}
          <button type="button" data-part="import" disabled={login !== 'in' || !selected || selectedPaths.length === 0} onClick={onImport}>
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
function BranchAndFiles({ repos, selectedRepoId, branches, branch, onSelectBranch, files, selectedPaths, onTogglePath, branchQuery = '', onBranchQuery, fileQuery = '', onFileQuery }: ViewProps) {
  const repo = repos.status === 'ready' ? (repos.repos.find((one) => one.id === selectedRepoId)?.fullName ?? '') : ''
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
                    {choiceKind(path) && (
                      <span className={styles.kind} data-part="file-kind">
                        {choiceKind(path)}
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
