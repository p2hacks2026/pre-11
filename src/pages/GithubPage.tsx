import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import type { GithubSource } from '../../shared/github.ts'
import { GITHUB_LOGIN_URL, fetchGithubBranches, fetchGithubFiles } from '../api/github.ts'
import Stage from '../Stage.tsx'
import styles from './github-page.module.css'
import { fromPlaceOf, newPath } from './new-place.ts'
import { type GithubLoad, useGithubLoad } from './use-github-load.ts'
import { type GithubLogin, useGithubLogin } from './use-github-login.ts'
import { type GithubRepos, useGithubRepos } from './use-github-repos.ts'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// GitHub でログインしていない時は、「GitHub でログイン」ボタンが出て、一覧は出ない（決まり「GitHub でログイン」と、Issue #40 の AT-3）。
// ログインすると、この道具を入れたリポジトリの一覧が出る（決まり「リポジトリを選ぶ」）。
// リポジトリを選ぶと、ブランチ（最初は既定のブランチ）と、その中の PNG、JPEG、HTML のファイルが出る。
// 「取り込む」を押すと、選んだファイルの出どころを持って、新しく始める画面に戻る（決まり「ファイルを選ぶ」）。
// ファイルの中身は、ここでは読まない。場を作る時に読む（場を作る時の中身が版になる）。

/** 非公開のリポジトリを選んだ時の、確かめの文（決まり「リポジトリを選ぶ」） */
export const PRIVATE_NOTE = 'この場の URL か合言葉を知っている人は、誰でもこの画面を見られます'
/** この道具を入れたリポジトリが1つも無い時の文 */
export const NO_REPOS = 'この道具を、リポジトリに入れてください'
/** 選んだブランチに、取り込めるファイルが1つも無い時の文 */
export const NO_FILES = 'このブランチには、取り込めるファイル（PNG、JPEG、HTML）がありません'

type Branches = { defaultBranch: string | null; branches: string[] }

export default function GithubPage() {
  const navigate = useNavigate()
  // レビューの場の「＋」から来た時の、元の場（決まり「タブ」）。新しく始める画面に戻る時に、持ったまま戻る
  const back = newPath(fromPlaceOf(useLocation().search))
  const login = useGithubLogin()
  const repos = useGithubRepos(login === 'in')
  const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null)
  const [chosenBranch, setChosenBranch] = useState<string | null>(null)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)

  const repo = repos.status === 'ready' ? (repos.repos.find((one) => one.id === selectedRepoId)?.fullName ?? null) : null
  const branches = useGithubLoad<Branches>(repo, (signal) => fetchGithubBranches(repo ?? '', signal))
  // 選び直していない時は、既定のブランチ
  const branch = chosenBranch ?? (branches.status === 'ready' ? branches.value.defaultBranch : null)
  const filesKey = repo && branch ? JSON.stringify([repo, branch]) : null
  const files = useGithubLoad<string[]>(filesKey, (signal) => fetchGithubFiles(repo ?? '', branch ?? '', signal))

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
        setSelectedPath(null)
      }}
      branches={branches}
      branch={branch}
      onSelectBranch={(name) => {
        setChosenBranch(name)
        setSelectedPath(null)
      }}
      files={files}
      selectedPath={selectedPath}
      onSelectPath={setSelectedPath}
      onImport={() => {
        if (!repo || !branch || !selectedPath) return
        const github: GithubSource = { repo, branch, path: selectedPath }
        navigate(back, { state: { github } })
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
  /** 選んだブランチの中の、取り込めるファイルの場所 */
  files: GithubLoad<string[]>
  /** 選んだファイルの場所 */
  selectedPath: string | null
  onSelectPath: (path: string) => void
  /** 「取り込む」を押した時 */
  onImport: () => void
  /** 「閉じる」の行き先（新しく始める画面。「＋」から来た時は、元の場を持ったまま）。無い時は /new */
  back?: string
}

/** 画面の中身（テストから、それぞれの時の出方を見るため、分けてある） */
export function GithubView(props: ViewProps) {
  const { login, repos, selectedRepoId, selectedPath, onImport, back = '/new' } = props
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
          <button type="button" data-part="import" disabled={login !== 'in' || !selected || !selectedPath} onClick={onImport}>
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
  return (
    <fieldset className={styles.group} data-part="repos">
      <legend>リポジトリ</legend>
      {repos.status === 'ready' && repos.repos.length > 0 && (
        <ul className={styles.list}>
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
function BranchAndFiles({ branches, branch, onSelectBranch, files, selectedPath, onSelectPath }: ViewProps) {
  const names = branches.status === 'ready' ? branches.value.branches : []
  // 既定のブランチが、一覧の上限の外にある時も、選んでいる物として出す
  const options = branch && !names.includes(branch) ? [branch, ...names] : names
  return (
    <>
      <label className={styles.field}>
        ブランチ
        <select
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
      </label>
      {branches.status === 'failed' && (
        <p className={styles.note} data-part="branches-failed">
          ブランチを読めませんでした
        </p>
      )}

      <fieldset className={styles.group} data-part="files">
        <legend>ファイル</legend>
        {files.status === 'ready' && files.value.length > 0 && (
          <ul className={styles.list}>
            {files.value.map((path) => (
              <li key={path} data-part="file">
                <label>
                  <input type="radio" name="file" value={path} checked={path === selectedPath} onChange={() => onSelectPath(path)} />
                  {path}
                </label>
              </li>
            ))}
          </ul>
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
