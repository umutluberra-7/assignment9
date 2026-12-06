import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';

// Visitors without a session go to /login. The page they asked for is passed
// along in the router state, so LoginPage can send them back there afterwards.
export default function ProtectedRoute({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return children;
}