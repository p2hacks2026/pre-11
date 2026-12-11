import { Link } from 'react-router'
import guide from '../../design/guide.png'
import styles from './help-page.module.css'

// 画面「使い方」。仕様書の表の「見える物」（案内役のキャラクター、ボタンごとの使い方の説明、「閉じる」ボタン）を、仮の並びで置く。
// 案内役の絵は、design/guide.png を読む（いまは仮の絵。「案内役のキャラクターの絵」の Issue で、同じ名前の絵に差し替わる）。
// 「!」を足して明かりが点いた時に案内役を出すのは、気づきの詳細（決まり「案内役」）。

type Explanation = { button: string; text: string }
type Section = { screen: string; items: Explanation[] }

// 画面ごとの、ボタンの使い方（仕様書の「決まり」から）
const sections: Section[] = [
  {
    screen: 'はじめ',
    items: [
      { button: '新しく始める', text: '見てほしい画面を1つ選んで、新しいレビューの場を作ります。' },
      { button: '途中の場を開く', text: '場の合言葉を入れて押すと、前に作った場が開きます。' },
    ],
  },
  {
    screen: '新しく始める',
    items: [
      { button: '画像を選ぶ・HTML を選ぶ', text: '端末のファイルから、見てほしい画面を選びます。' },
      { button: 'GitHub から取り込む', text: 'GitHub のリポジトリの中の、画像か HTML のファイルを選びます。' },
      { button: '場を作る', text: '選んだ画面を1つ目の版にして、レビューの場を作ります。Discord の知らせ先を入れておくと、チームに知らせが出ます。' },
    ],
  },
  {
    screen: 'レビューの場',
    items: [
      { button: '気づきを追加', text: '押してから画面の上を押すと、案内役が、押した所まで電球を運びます。横に出るカードに気づいた事を書いて「のせる」を押すと、気づきになります。「やめる」を押すと、何も置かれません。' },
      { button: '電球とカード', text: '電球を押すと、その気づきのカードが開きます。もう一度押すと、しまいます。カードを押すと、その電球が目立ちます。' },
      { button: 'ぜんぶ開く・ぜんぶしまう', text: '全部の気づきのカードを、まとめて開いたり、しまったりします。' },
      { button: '画面', text: '「気づきを追加」を押していない時は、画面を送ったり、HTML のボタンを押したりできます。' },
      { button: '変更の履歴', text: 'いつ、誰が、何をしたかの一覧が開きます。' },
      { button: 'クラメちゃんの提案', text: '左下のクラメちゃんを押して「この画面の提案を聞く」を押すと、画面のデザインの提案が出ます。押した時だけ、画面と、気づきの一言（返信も）を、AI（Claude）に送ります。名前は送りません。提案は残りません。' },
    ],
  },
  {
    screen: '気づきの詳細',
    items: [
      { button: '「!」を足す', text: '「自分もそう思う」と伝えます。1つの気づきに、1人1つまで足せます。「!」が 2 つ以上になると、明かりが点きます。' },
      { button: '答えを描く・答えとして置く', text: '画面に線を描いたり、一言を入れたりして、気づきに答えを返します。' },
      { button: '直す!・「直す!」を外す', text: '解決したと思ったら、「直す!」を付けます。「直す!」が付いた気づきは、直した画面に付いてきません。外すと、元に戻ります。' },
    ],
  },
]

export default function HelpPage() {
  return (
    <main data-screen="help" className={styles.page}>
      <title>使い方</title>

      <header className={styles.header}>
        <h1 className={styles.heading}>使い方</h1>
        <Link to="/" className={styles.linkButton} data-part="close">
          閉じる
        </Link>
      </header>

      <figure className={styles.guide} data-part="guide">
        <img src={guide} alt="案内役のキャラクター" width={96} height={96} />
        <figcaption className={styles.bubble}>クラメちゃんです。ボタンの使い方を、画面ごとに案内します。</figcaption>
      </figure>

      <div className={styles.sections} data-part="explanations">
        {sections.map((section) => (
          <section key={section.screen} className={styles.section} aria-label={section.screen}>
            <h2>{section.screen}</h2>
            <dl>
              {section.items.map((item) => (
                <div key={item.button} className={styles.item} data-part="explanation">
                  <dt>{item.button}</dt>
                  <dd>{item.text}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </main>
  )
}
