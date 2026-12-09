import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { needsName } from './name.ts'

// 名前を入れていない端末で開くと、名前を入れる画面へ移す。開こうとした画面は、from として渡す。
// 「入る」を押すと、NamePage が from の画面へ戻す。
export default function RequireName({ children }: { children: ReactNode }) {
  const location = useLocation()
  if (needsName()) {
    const from = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to="/name" replace state={{ from }} />
  }
  return children
}
