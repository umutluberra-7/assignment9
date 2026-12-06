import { Navigate, Route, Routes } from 'react-router';
import LoginPage from './pages/LoginPage.jsx';
import BooksPage from './pages/BooksPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<BooksPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}