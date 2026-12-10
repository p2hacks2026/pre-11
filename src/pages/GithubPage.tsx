import { Link } from 'react-router'
import Stage from '../Stage.tsx'
import styles from './github-page.module.css'

// 画面「GitHub から選ぶ」。仕様書の表の「見える物」を、レイアウトの絵の並び（src/Stage.tsx の吹き出しの枠の中）で置く。
// ログイン、リポジトリとファイルの一覧を出す動きは、決まり「GitHub でログイン」「リポジトリを選ぶ」「ファイルを選ぶ」の Issue で付ける。
// 下の見本は、一覧の置き場所が見えるようにするための物。本物は、それぞれの決まりの Issue で出す。
// 動きがまだ無い物は、押しても何も起きないので、押せない形（disabled）で出す。押せるのは「閉じる」だけ。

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
  return (
    <main data-screen="github" className={styles.page}>
      <title>GitHub から選ぶ</title>
      <Stage label="GitHub から選ぶ">
        {/* GitHub でログインしていない時だけ出る。押した時の動きは、決まり「GitHub でログイン」の Issue で付ける */}
        <button type="button" className={styles.login} data-part="login" disabled>
          GitHub でログイン
        </button>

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
