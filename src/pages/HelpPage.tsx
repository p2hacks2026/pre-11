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
      { button: '描く・触る', text: '「描く」の時は、画面をなぞると線が出ます。「触る」の時は、面を送ったり、HTML のボタンを押したりできます。' },
      { button: 'ペンの色と太さ', text: '線の色を6つ、太さを3つから選べます。' },
      { button: '1つ戻す', text: '気づきとして置く前の線のうち、最後に描いた1本がなくなります。' },
      { button: '気づきとして置く', text: '描いた線と一言を、気づきとして置きます。線のそばに「!」の印が付きます。' },
      { button: '「!」の印', text: '押すと、その気づきの詳細が開きます。明かりが点いた印は、解決したと思われた気づきです。' },
      { button: '直した画面を足す', text: '直した画面を選ぶと、新しい版になって、いちばん右に並びます。' },
      { button: '最新を取り込む', text: 'GitHub から取り込んだ場で、そのファイルの今の中身を、新しい版にします。' },
      { button: '変更の履歴', text: 'いつ、誰が、何をしたかの一覧が開きます。' },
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
        <figcaption className={styles.bubble}>ボタンの使い方を、画面ごとに案内します。</figcaption>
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
