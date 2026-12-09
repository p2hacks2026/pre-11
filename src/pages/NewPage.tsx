import { Link } from 'react-router'
import styles from './new-page.module.css'

// 画面「新しく始める」。仕様書の表の「見える物」を、仮の並びで置く。
// ファイルを選んで場を作る動き、選んだ HTML を出す動き、知らせを出す動きは、決まりごとの Issue で付ける。
export default function NewPage() {
  return (
    <main data-screen="new" className={styles.page}>
      <title>新しく始める</title>

      <section className={styles.choose} aria-label="画面を選ぶ">
        <button type="button" data-part="choose-image">
          画像を選ぶ
        </button>
        <button type="button" data-part="choose-html">
          HTML を選ぶ
        </button>
        <Link to="/github" className={styles.linkButton} data-part="choose-github">
          GitHub から取り込む
        </Link>
      </section>

      <dl className={styles.chosen}>
        <dt>選んだ物の名前</dt>
        {/* 選ぶ前は、空。選んだ物の名前を出すのは、決まり「場の作り方」の Issue */}
        <dd data-part="chosen-name" />
      </dl>

      <p className={styles.note} data-part="html-note">
        ほかのファイルを読む HTML は、崩れて出ることがあります
      </p>

      <fieldset className={styles.group} data-part="html-width">
        <legend>HTML の幅</legend>
        <label>
          <input type="radio" name="html-width" value="phone" defaultChecked />
          スマホの幅
        </label>
        <label>
          <input type="radio" name="html-width" value="pc" />
          PC の幅
        </label>
      </fieldset>

      <label className={styles.field}>
        Discord の知らせ先
        <input type="text" name="discord" data-part="discord" />
      </label>

      <section className={styles.actions} aria-label="進む・戻る">
        <button type="button" data-part="create-place">
          場を作る
        </button>
        <Link to="/" className={styles.linkButton} data-part="back">
          戻る
        </Link>
      </section>
    </main>
  )
}
