import { Link } from 'react-router'
import { GITHUB_LOGIN_URL } from '../api/github.ts'
import Stage from '../Stage.tsx'
import styles from './github-page.module.css'
import { type GithubLogin, useGithubLogin } from './use-github-login.ts'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// GitHub でログインしていない時は、「GitHub でログイン」ボタンが出て、一覧は出ない（決まり「GitHub でログイン」と、Issue #40 の AT-3）。
// リポジトリとファイルの一覧を出す動きは、決まり「リポジトリを選ぶ」「ファイルを選ぶ」の Issue で付ける。
// 下の見本は、ログインした時に、一覧の置き場所が見えるようにするための物。本物は、それぞれの決まりの Issue で出す。
// 動きがまだ無い物は、押しても何も起きないので、押せない形（disabled）で出す。

const sampleRepos = [
  { repoId: 1, name: '（リポジトリ 1）' },
  { repoId: 2, name: '（リポジトリ 2）' },
]
const sampleBranches = ['（ブランチ）']
const sampleFiles = [
  { fileId: 1, path: '（ファイル 1）' },
  { fileId: 2, path: '（ファイル 2）' },
]

export default function GithubPage() {
  return <GithubView login={useGithubLogin()} />
}

/** 画面の中身。login は、GitHub でログインしているか（テストから、それぞれの時の出方を見るため、分けてある） */
export function GithubView({ login }: { login: GithubLogin }) {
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

        {login === 'in' && <RepoAndFiles />}

        {/* 確かめの文の置き場所。非公開のリポジトリを選んだ時に、決まり「リポジトリを選ぶ」の Issue で文を出す */}
        <p className={styles.note} role="status" data-part="private-note" />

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

/** リポジトリ、ブランチ、ファイルの一覧（ログインした時だけ出る）。今は見本 */
function RepoAndFiles() {
  return (
    <>
      <fieldset className={styles.group} data-part="repos" disabled>
        <legend>リポジトリ</legend>
        <ul className={styles.list}>
          {sampleRepos.map((repo) => (
            <li key={repo.repoId} data-part="repo">
              <label>
                <input type="radio" name="repo" value={repo.repoId} />
                {repo.name}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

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
