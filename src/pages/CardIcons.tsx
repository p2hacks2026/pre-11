import type { ReactNode } from 'react'

// カードのボタンの、文字の前に付ける小さな絵（決まり「気づきのカード」）。SVG で描く。
// 16px 四方、線の太さは 1.8 でそろえ、色は文字と同じ（currentColor）。読み上げには出さない（aria-hidden）。ボタンの名前は、文字だけ。

type IconName = 'bang' | 'reply' | 'draw' | 'consult' | 'work' | 'solve' | 'withdraw'

/** 絵の中身（24 四方の座標。線だけで描く） */
const shapes: Record<IconName, ReactNode> = {
  // 親指を立てた手
  bang: (
    <>
      <path d="M7 11v9H4v-9z" />
      <path d="M7 11l4-7c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1 6.5A2 2 0 0 1 18 20H7" />
    </>
  ),
  // 吹き出し
  reply: <path d="M4 5h16v11H10l-5 4v-4H4z" />,
  // 鉛筆
  draw: (
    <>
      <path d="M4 20l1-4L16 5l3 3L8 19z" />
      <path d="M14 7l3 3" />
    </>
  ),
  // きらめき（星）
  consult: <path d="M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z" />,
  // スパナ
  work: <path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2zM5 19l2-2" />,
  // チェック
  solve: <path d="M4 12.5l5 5L20 6.5" />,
  // ×
  withdraw: <path d="M6 6l12 12M18 6L6 18" />,
}

/** 絵1つ。ボタンの文字の前に置く */
export default function CardIcon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-part="card-icon"
      data-icon={name}
    >
      {shapes[name]}
    </svg>
  )
}
