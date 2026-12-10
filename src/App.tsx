import { Route, Routes } from 'react-router'
import DetailPage from './pages/DetailPage.tsx'
import GithubPage from './pages/GithubPage.tsx'
import HelpPage from './pages/HelpPage.tsx'
import HistoryPage from './pages/HistoryPage.tsx'
import HomePage from './pages/HomePage.tsx'
import NamePage from './pages/NamePage.tsx'
import NewPage from './pages/NewPage.tsx'
import ReviewPage from './pages/ReviewPage.tsx'
import RequireName from './RequireName.tsx'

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
      <Route
        path="/review/:placeId"
        element={
          <RequireName>
            <ReviewPage />
          </RequireName>
        }
      />
      <Route path="/review/:placeId/detail/:noticeId" element={<DetailPage />} />
      <Route path="/review/:placeId/history" element={<HistoryPage />} />
    </Routes>
  )
}
