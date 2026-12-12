import { Link } from 'react-router'
import guide from '../../design/guide-full.png'
import styles from './help-page.module.css'

// 画面「使い方」。仕様書の表の「見える物」（案内役のキャラクター、ボタンごとの使い方の説明、「閉じる」ボタン）を、仮の並びで置く。
// 案内役の絵は、立ち絵（design/guide-full.png。848×1200）を読む。
// 文は、仕様書の「決まり」から書く（仕様書に無い事は書かない）。

type Explanation = { button: string; text: string }
type Section = { screen: string; items: Explanation[] }

// 画面ごとの、ボタンの使い方（仕様書の「決まり」から）
const sections: Section[] = [
  {
    screen: 'はじめ',
    items: [
      { button: '新しく始める', text: '見てほしい画面を1つ選んで、新しいレビューの場を作ります。' },
      { button: '途中の場を開く', text: '場の合言葉を入れて押すと、前に作った場が開きます。' },
      { button: '前に入った場の一覧', text: 'この端末で入った事のある場が、最後に入った順に並びます。押すと、その場が開きます。覚えているのは、この端末の中だけです。' },
    ],
  },
  {
    screen: '新しく始める',
    items: [
      { button: '画像を選ぶ・HTML を選ぶ', text: '端末のファイルから、見てほしい画面を選びます。' },
      { button: 'Kotlin を選ぶ', text: 'Jetpack Compose で作った画面を、zip（Android Studio のプロジェクトをそのまま zip にした物）か、.kt のファイル 1 つで選びます。' },
      { button: 'GitHub から取り込む', text: 'GitHub のリポジトリの中の、画像、HTML、Kotlin（.kt のファイルか、プロジェクトのフォルダ）、Web のアプリ（React など。公開のリポジトリだけ。組み立てに 1〜3 分かかります）を選びます。GitHub から選ぶ画面で URL を貼って「開く」を押すと、公開のリポジトリなら、ログインしなくても、ブランチとファイルを選んで取り込めます。' },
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
      { button: '電球と線の切り替え', text: '下の画面だけを見たい時に使います。「電球」を押すと、電球と、電球とカードをつなぐ線が見えなくなります。「線」（幅が広い時だけ出ます）を押すと、線だけが見えなくなります。もう一度押すと出ます。押した人の画面だけが変わります。' },
      { button: 'タブと「＋」', text: 'タブ 1 つが場 1 つです。押すと、その場に替わります。「＋」を押すと、「新しく始める」の画面が開き、場を作ると、つながった場がタブに足されます。' },
      { button: '変更の履歴', text: 'いつ、誰が、何をしたかの一覧が開きます。' },
      { button: 'AI に渡す', text: '解決していない気づきを書き出した文が出ます。「文をコピー」で、その文を AI に貼って、どこをどう直すかを頼めます。「JSON を保存」は、同じ中身をファイルにします。この道具が AI に送るのではなく、貼るのは人です。' },
      { button: 'くらめちゃんの提案', text: '左下のくらめちゃんを押して「この画面の提案を聞く」を押すと、画面のデザインの提案が出ます。押した時だけ、画面と、気づきの一言（返信も）を、AI（Claude）に送ります。名前は送りません。提案は残りません。' },
    ],
  },
  {
    screen: '気づきのカード',
    items: [
      { button: 'たしかに', text: '「自分もそう思う」と伝えます。同じ名前の人が、1 つの気づきに押せるのは 1 回です。' },
      { button: '返信', text: '一言を書いて「送信」を押すと、気づきに返信を置けます。「閉じる」で欄を閉じても、書きかけの一言は残ります。' },
      { button: '描く', text: 'カードの下に、ミニメモが開きます。絵を描き足して「のせる」を押すと、気づきの絵になります。' },
      { button: 'ひろげる', text: 'カードが広がって、最初の一言、ミニメモの絵、全部の返信が出ます。「とじる」で元の大きさに戻ります。' },
      { button: '取り組む', text: '「取り組み中」の札が付き、ボタンが「取り組みをやめる」に変わります。同じ気づきを、2 人が別々に直すのを防ぎます。「取り組みをやめる」を 1 回押すと、札が外れます（札は見せるだけです）。' },
      { button: '取り下げる', text: '間違えて置いた気づきや、要らなくなった気づきを、解決にせずに無くします。ボタンの並びの終わりにあります。押すと確かめが出て、そこで「取り下げる」を押すと無くなります。取り下げると、元に戻せません。' },
      { button: '相談', text: 'カードの中に、相談の欄が開きます。「この気づきの直し方を聞く」を押すと、くらめちゃんが、その気づき 1 つの直し方の案を、文で出します（3 つまで）。押した時だけ、画面と、この気づき 1 つ（一言、返信、位置、結び付いた部品）を、AI（Claude）に送ります。ほかの気づきと、名前は送りません。案は、閉じると消え、残りません。画面や、コードは、直しません。' },
      { button: '解決', text: '直した後の画面を選び、解決にする気づきを選んで「解決にする」を押します。解決にすると、取り消せません。' },
    ],
  },
  {
    screen: '解決した後',
    items: [
      { button: '夜の街の窓', text: '解決した数だけ、夜の街の窓が灯ります。窓を押すと、その気づきを、直す前の画面と直した後の画面で、見比べられます。' },
    ],
  },
]

export default function HelpPage() {
  return (
    <main data-screen="help" className={styles.page}>
      <title>使い方 | くらメモ！</title>

      <header className={styles.header}>
        <h1 className={styles.heading}>使い方</h1>
        <Link to="/" className={styles.linkButton} data-part="close">
          閉じる
        </Link>
      </header>

      <figure className={styles.guide} data-part="guide">
        <img src={guide} alt="案内役のキャラクター" width={112} height={158} />
        <figcaption className={styles.bubble}>くらめちゃんです。ここは、画面に電球を置いて、気づいた所を仲間と伝え合う道具です。ボタンの使い方を、画面ごとに案内します。</figcaption>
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
