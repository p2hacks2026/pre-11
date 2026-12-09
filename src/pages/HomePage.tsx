import { Link } from 'react-router'
import styles from './home-page.module.css'

// 画面「はじめ」。仕様書の表の「見える物」を、仮の並びで置く。
// 合言葉で場を開く動き（「途中の場を開く」を押した後）は、決まり「途中の場を開く」の Issue で付ける。
export default function HomePage() {
  return (
    <main data-screen="home" className={styles.page}>
      <title>はじめ</title>

      <Link to="/new" className={styles.linkButton} data-part="start-new">
        新しく始める
      </Link>

      <section className={styles.open} aria-label="途中の場を開く">
        <label className={styles.field}>
          合言葉
          <input type="text" name="passphrase" data-part="passphrase" />
        </label>
        <button type="button" data-part="open-place">
          途中の場を開く
        </button>
      </section>

      <Link to="/help" className={styles.linkButton} data-part="help">
        使い方
      </Link>
    </main>
  )
}
