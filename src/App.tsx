import { Route, Routes, useMatch } from 'react-router'
import DetailPage from './pages/DetailPage.tsx'
import GithubPage from './pages/GithubPage.tsx'
import HelpPage from './pages/HelpPage.tsx'
import HistoryPage from './pages/HistoryPage.tsx'
import HomePage from './pages/HomePage.tsx'
import NamePage from './pages/NamePage.tsx'
import NewPage from './pages/NewPage.tsx'
import ReviewPage from './pages/ReviewPage.tsx'
import RequireName from './RequireName.tsx'
// どの画面も、地は夜空（決まり「見た目」）。動く HTML（scripts/live/）も、ここから読む
import './night-sky.css'
import './text.css'
import './shape.css'

// レビューの場。気づきの詳細を直接開いた時は、今までどおり、開いた時には名前を聞かない
function ReviewRoute() {
  const onDetail = useMatch('/review/:placeId/detail/:noticeId') !== null
  return (
    <RequireName skip={onDetail}>
      <ReviewPage />
    </RequireName>
  )
}

// 8つの画面の行き先。画面の語は、絵のファイルの語（design/layout-<画面>-pc.png）に揃える。
// :placeId は場、:noticeId は気づき。
// はじめと場の URL（レビューの場）は、名前を入れていない端末では、名前を入れる画面へ移る（決まり「名前を入れる」）。
// レビューの場では、描いた後に名前を聞くと、描いた線が消えるため、開いた時に聞く。
export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <RequireName>
            <HomePage />
          </RequireName>
        }
      />
      <Route path="/name" element={<NamePage />} />
      <Route path="/new" element={<NewPage />} />
      <Route path="/github" element={<GithubPage />} />
      <Route path="/help" element={<HelpPage />} />
      {/* 気づきの詳細は、レビューの場の上に重ねて出す。閉じても、後ろの場は読み直さない（送った位置のまま） */}
      <Route path="/review/:placeId" element={<ReviewRoute />}>
        <Route path="detail/:noticeId" element={<DetailPage />} />
      </Route>
      <Route path="/review/:placeId/history" element={<HistoryPage />} />
    </Routes>
  )
}
