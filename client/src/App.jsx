import { Routes, Route } from 'react-router-dom';
import CheckinPage from './pages/CheckinPage.jsx';

export const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true };

// Placeholders: replaced by later tasks.
const Placeholder = ({ title }) => (
  <main className="page"><h1 className="title">{title}</h1></main>
);

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<CheckinPage />} />
      <Route path="/login" element={<Placeholder title="Đăng nhập" />} />
      <Route path="/admin" element={<Placeholder title="Quản trị" />} />
      <Route path="/draw" element={<Placeholder title="Quay thưởng" />} />
    </Routes>
  );
}
