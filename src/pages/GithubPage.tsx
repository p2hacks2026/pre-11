import { useState } from 'react'
import { Link } from 'react-router'
import { GITHUB_LOGIN_URL } from '../api/github.ts'
import Stage from '../Stage.tsx'
import styles from './github-page.module.css'
import { type GithubLogin, useGithubLogin } from './use-github-login.ts'
import { type GithubRepos, useGithubRepos } from './use-github-repos.ts'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// GitHub でログインしていない時は、「GitHub でログイン」ボタンが出て、一覧は出ない（決まり「GitHub でログイン」と、Issue #40 の AT-3）。
// ログインすると、この道具を入れたリポジトリの一覧が出る（決まり「リポジトリを選ぶ」）。
// ブランチとファイルを選ぶ動きは、決まり「ファイルを選ぶ」の Issue で付ける。下の見本は、その置き場所が見えるようにするための物。
// 動きがまだ無い物は、押しても何も起きないので、押せない形（disabled）で出す。

const sampleBranches = ['（ブランチ）']
const sampleFiles = [
  { fileId: 1, path: '（ファイル 1）' },
  { fileId: 2, path: '（ファイル 2）' },
]

/** 非公開のリポジトリを選んだ時の、確かめの文（決まり「リポジトリを選ぶ」） */
export const PRIVATE_NOTE = 'この場の URL か合言葉を知っている人は、誰でもこの画面を見られます'
/** この道具を入れたリポジトリが1つも無い時の文 */
export const NO_REPOS = 'この道具を、リポジトリに入れてください'

export default function GithubPage() {
  const login = useGithubLogin()
  const repos = useGithubRepos(login === 'in')
  const [selectedRepoId, setSelectedRepoId] = useState<number | null>(null)
  return (
    <GithubView
      // 一覧を読む時に、GitHub がログインを受け付けなかった時（期限切れ・取り消し）は、ログインしていない時と同じ出し方
      login={repos.status === 'logged_out' ? 'out' : login}
      repos={repos}
      selectedRepoId={selectedRepoId}
      onSelectRepo={setSelectedRepoId}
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
}

/** 画面の中身（テストから、それぞれの時の出方を見るため、分けてある） */
export function GithubView({ login, repos, selectedRepoId, onSelectRepo }: ViewProps) {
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
            <Repos repos={repos} selectedRepoId={selectedRepoId} onSelectRepo={onSelectRepo} />
            <BranchAndFiles />
          </>
        )}

        {/* 確かめの文。非公開のリポジトリを選んだ時だけ出る */}
        <p className={styles.note} role="status" data-part="private-note">
          {login === 'in' && selected?.private ? PRIVATE_NOTE : ''}
        </p>

        <section className={styles.actions} aria-label="取り込む・閉じる">
          {/* 押した時の動きは、決まり「ファイルを選ぶ」の Issue で付ける */}
          <button type="button" data-part="import" disabled>
            取り込む
          </button>
          <Link to="/new" className={`${styles.linkButton} ${styles.close}`} data-part="close">
            閉じる
          </Link>
        </section>
      </Stage>
    </main>
  )
}

/** リポジトリの一覧（ログインした時だけ出る） */
function Repos({ repos, selectedRepoId, onSelectRepo }: Pick<ViewProps, 'repos' | 'selectedRepoId' | 'onSelectRepo'>) {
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

/** ブランチとファイルの置き場所（今は見本。決まり「ファイルを選ぶ」の Issue で付ける） */
function BranchAndFiles() {
  return (
    <>
      <label className={styles.field}>
        ブランチ
        <select name="branch" data-part="branch" disabled>
          {sampleBranches.map((branch) => (
            <option key={branch}>{branch}</option>
          ))}
        </select>
      </label>

      <fieldset className={styles.group} data-part="files" disabled>
        <legend>ファイル</legend>
        <ul className={styles.list}>
          {sampleFiles.map((file) => (
            <li key={file.fileId} data-part="file">
              <label>
                <input type="radio" name="file" value={file.fileId} />
                {file.path}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    </>
  )
}
