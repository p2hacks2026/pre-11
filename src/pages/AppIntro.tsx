import Bulb from './Bulb.tsx'
import styles from './app-intro.module.css'

// 道具の名前と一行の説明（画面「はじめ」と、画面「名前を入れる」で使う。夜の地の上に、紙の色の文字で出る）。
// 説明の文は、仕様書（決まり「見た目」と画面「はじめ」）の通り。ここだけに置く。
export default function AppIntro() {
  return (
    <header className={styles.heading}>
      <h1 className={styles.name} data-part="app-name">
        <Bulb lit={false} size={26} />
        びっくりレビュー
      </h1>
      <p className={styles.tagline} data-part="tagline">
        {/* 折り返す時は、読点の後で折る（語の途中で切れないように） */}
        <span>画面に電球を置いて、</span>
        <span>気づいた所を仲間と伝え合う</span>
      </p>
    </header>
  )
}
