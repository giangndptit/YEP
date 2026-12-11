import { Routes, Route } from 'react-router-dom';
import HomePage from './pages/HomePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import DrawPage, { ProjectorPage } from './pages/DrawPage.jsx';
import BossPage from './pages/BossPage.jsx';
import { useMediaQuery } from './hooks/useMediaQuery.js';

export const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

// Same URL, two screens: a computer (the projector) gets the live draw screen,
// a phone gets the plain winners list.
export const DESKTOP_QUERY = '(min-width: 1024px)';
export function Home() {
  return useMediaQuery(DESKTOP_QUERY) ? <ProjectorPage /> : <HomePage />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/boss" element={<BossPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
      <Route path="/draw" element={<RequireAdmin><DrawPage /></RequireAdmin>} />
    </Routes>
  );
}
