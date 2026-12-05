import { Routes, Route } from 'react-router-dom';
import CheckinPage from './pages/CheckinPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import DrawPage from './pages/DrawPage.jsx';

export const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<CheckinPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/admin" element={<RequireAdmin><AdminPage /></RequireAdmin>} />
      <Route path="/draw" element={<RequireAdmin><DrawPage /></RequireAdmin>} />
    </Routes>
  );
}
