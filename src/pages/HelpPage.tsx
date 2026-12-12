import { Link } from 'react-router'
import guide from '../../design/guide-full.png'
import styles from './help-page.module.css'

// 画面「使い方」。仕様書の表の「見える物」（案内役のキャラクター、ボタンごとの使い方の説明、「閉じる」ボタン）を、仮の並びで置く。
// 案内役の絵は、立ち絵（design/guide-full.png。848×1200）を読む。
// 文は、仕様書の「決まり」から書く（仕様書に無い事は書かない）。くらめちゃんが話している口調（「〜だよ」「〜してね」。決まり「案内役」）で書く。

type Explanation = { button: string; text: string }
type Section = { screen: string; items: Explanation[] }

// 画面ごとの、ボタンの使い方（仕様書の「決まり」から）
const sections: Section[] = [
  {
    screen: 'はじめ',
    items: [
      { button: '新しく始める', text: '見てほしい画面を1つ選んで、新しいレビューの場を作るよ。' },
      { button: '途中の場を開く', text: '場の合言葉を入れて押すと、前に作った場が開くよ。' },
      { button: '前に入った場の一覧', text: 'この端末で入った事のある場が、最後に入った順に並ぶよ。押すと、その場が開くよ。覚えているのは、この端末の中だけだよ。' },
    ],
  },
  {
    screen: '新しく始める',
    items: [
      { button: '画像を選ぶ・HTML を選ぶ', text: '端末のファイルから、見てほしい画面を選んでね。' },
      { button: 'Kotlin を選ぶ', text: 'Jetpack Compose で作った画面を、zip（Android Studio のプロジェクトをそのまま zip にした物）か、.kt のファイル 1 つで選べるよ。' },
      { button: 'GitHub から取り込む', text: 'GitHub のリポジトリの中の、画像、HTML、Kotlin（.kt のファイルか、プロジェクトのフォルダ）、Web のアプリ（React など。公開のリポジトリだけ。組み立てに 1〜3 分かかるよ）を選べるよ。GitHub から選ぶ画面で URL を貼って「開く」を押すと、公開のリポジトリなら、ログインしなくても、ブランチとファイルを選んで取り込めるよ。' },
      { button: '場を作る', text: '選んだ画面を1つ目の版にして、レビューの場を作るよ。Discord の知らせ先を入れておくと、チームに知らせが出るよ。' },
    ],
  },
  {
    screen: 'レビューの場',
    items: [
      { button: '気づきを追加', text: '押してから画面の上を押すと、わたしが、押した所まで電球を運ぶよ。横に出るカードに気づいた事を書いて「のせる」を押すと、気づきになるよ。「やめる」を押すと、何も置かれないよ。' },
      { button: '電球とカード', text: '電球を押すと、その気づきのカードが開くよ。もう一度押すと、しまうよ。カードを押すと、その電球が目立つよ。' },
      { button: 'ぜんぶ開く・ぜんぶしまう', text: '全部の気づきのカードを、まとめて開いたり、しまったりするよ。' },
      { button: '画面', text: '「気づきを追加」を押していない時は、画面を送ったり、HTML のボタンを押したりできるよ。' },
      { button: '電球と線の切り替え', text: '下の画面だけを見たい時に使ってね。「電球」を押すと、電球と、電球とカードをつなぐ線が見えなくなるよ。「線」（幅が広い時だけ出るよ）を押すと、線だけが見えなくなるよ。もう一度押すと出るよ。押した人の画面だけが変わるよ。' },
      { button: 'タブと「＋」', text: 'タブ 1 つが場 1 つだよ。押すと、その場に替わるよ。「＋」を押すと、「新しく始める」の画面が開いて、場を作ると、つながった場がタブに足されるよ。' },
      { button: '変更の履歴', text: 'いつ、誰が、何をしたかの一覧が開くよ。' },
      { button: 'AI に渡す', text: '解決していない気づきを書き出した文が出るよ。「文をコピー」で、その文を AI に貼って、どこをどう直すかを頼めるよ。「JSON を保存」は、同じ中身をファイルにするよ。この道具が AI に送るんじゃなくて、貼るのは人だよ。' },
      { button: 'くらめちゃんの提案', text: '左下のわたしを押して「この画面の提案を聞く」を押すと、画面のデザインの提案が出るよ。押した時だけ、画面と、気づきの一言（返信も）を、AI（Claude）に送るよ。名前は送らないよ。提案は残らないよ。「コピー」で、出ている提案を写せるよ。' },
    ],
  },
  {
    screen: '気づきのカード',
    items: [
      { button: 'たしかに', text: '「自分もそう思う」と伝えるボタンだよ。同じ名前の人が、1 つの気づきに押せるのは 1 回だけだよ。' },
      { button: '返信', text: '一言を書いて「送信」を押すと、気づきに返信を置けるよ。「閉じる」で欄を閉じても、書きかけの一言は残るよ。' },
      { button: '描く', text: 'カードの下に、ミニメモが開くよ。絵を描き足して「のせる」を押すと、気づきの絵になるよ。' },
      { button: 'ほか N 件の返信を表示', text: '返信が 2 つ以上ある時に出るよ（N は、最初の返信を除いた数だよ）。押すと、カードが広がって、最初の一言、ミニメモの絵、全部の返信が出るよ。文は「たたむ」に変わって、押すと元の大きさに戻るよ。返信が 1 つ以下で、ミニメモの絵がある時は、「ミニメモの絵を表示」が出るよ。' },
      { button: '取り組む', text: '「取り組み中」の札が付いて、ボタンが「取り組みをやめる」に変わるよ。同じ気づきを、2 人が別々に直すのを防げるよ。「取り組みをやめる」を 1 回押すと、札が外れるよ（札は見せるだけだよ）。' },
      { button: '取り下げる', text: '間違えて置いた気づきや、要らなくなった気づきを、解決にせずに無くすよ。ボタンの並びの終わりにあるよ。押すと確かめが出て、そこで「取り下げる」を押すと無くなるよ。取り下げると、元に戻せないから気をつけてね。' },
      { button: '相談', text: 'カードの中に、相談の欄が開くよ。「この気づきの直し方を聞く」を押すと、わたしが、その気づき 1 つの直し方の案を、文で出すよ（3 つまで）。押した時だけ、画面と、この気づき 1 つ（一言、返信、位置、結び付いた部品）を、AI（Claude）に送るよ。ほかの気づきと、名前は送らないよ。案は、閉じると消えて、残らないよ。「コピー」で、出ている案を写せるよ。画面や、コードは、直さないよ。' },
      { button: '解決', text: '直した後の画面を選んで、解決にする気づきを選んで「解決にする」を押してね。解決にすると、取り消せないよ。' },
    ],
  },
  {
    screen: '解決した後',
    items: [
      { button: '夜の街の窓', text: '解決した数だけ、夜の街の窓が灯るよ。窓を押すと、その気づきを、直す前の画面と直した後の画面で、見比べられるよ。' },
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
        <figcaption className={styles.bubble}>くらめちゃんだよ。ここは、画面に電球を置いて、気づいた所を仲間と伝え合う道具だよ。ボタンの使い方を、画面ごとに案内するね。</figcaption>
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
