import styles from './name-page.module.css'

// 画面「名前を入れる」。仕様書の表の「見える物」を、仮の並びで置く。
// 名前を覚える、空の時に断る、20文字で止める、「入る」の後の行き先は、決まり「名前を入れる」の Issue で付ける。
export default function NamePage() {
  return (
    <main data-screen="name" className={styles.page}>
      <title>名前を入れる</title>

      <label className={styles.field}>
        名前
        <input type="text" name="name" data-part="name" />
      </label>

      <button type="button" data-part="enter">
        入る
      </button>
    </main>
  )
}
