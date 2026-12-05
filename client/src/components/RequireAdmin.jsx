import { Navigate, useLocation } from 'react-router-dom';

export default function RequireAdmin({ children }) {
  const location = useLocation();
  if (!localStorage.getItem('yep.adminToken')) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}
