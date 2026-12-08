import { Route, Routes } from 'react-router'
import DetailPage from './pages/DetailPage.tsx'
import GithubPage from './pages/GithubPage.tsx'
import HelpPage from './pages/HelpPage.tsx'
import HistoryPage from './pages/HistoryPage.tsx'
import HomePage from './pages/HomePage.tsx'
import NamePage from './pages/NamePage.tsx'
import NewPage from './pages/NewPage.tsx'
import ReviewPage from './pages/ReviewPage.tsx'

// 8つの画面の行き先。画面の語は、絵のファイルの語（design/layout-<画面>-pc.png）に揃える。
// :placeId は場、:noticeId は気づき。
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/name" element={<NamePage />} />
      <Route path="/new" element={<NewPage />} />
      <Route path="/github" element={<GithubPage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/review/:placeId" element={<ReviewPage />} />
      <Route path="/review/:placeId/detail/:noticeId" element={<DetailPage />} />
      <Route path="/review/:placeId/history" element={<HistoryPage />} />
    </Routes>
  )
}
