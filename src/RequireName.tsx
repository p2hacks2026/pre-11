import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { needsName } from './name.ts'

// 名前を入れていない端末で開くと、名前を入れる画面へ移す。開こうとした画面は、from として渡す。
// 「入る」を押すと、NamePage が from の画面へ戻す。
// skip が true の時は、名前を聞かずに出す（気づきの詳細を直接開いた時。名前は、明かりなどを押した時に聞く）。
// skip で分けても、子は同じ所に置くので、skip が変わっても、子は作り直されない。
export default function RequireName({ children, skip = false }: { children: ReactNode; skip?: boolean }) {
  const location = useLocation()
  if (!skip && needsName()) {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/name" replace state={{ from }} />
  }
  return children
}
