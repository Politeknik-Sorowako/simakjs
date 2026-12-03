import { Router } from '@solidjs/router';
import { render } from 'solid-js/web';
import App from './App';
import './index.css';

const root = document.getElementById('root');

// Aplikasi memakai autentikasi cookie httpOnly. Token JWT lama di localStorage
// (dari skema auth sebelumnya) dapat membayangi sesi cookie yang valid dan membuat
// halaman CBT memakai identitas pengguna yang salah. Bersihkan sekali saat boot.
try {
  localStorage.removeItem('token');
} catch {
  // Abaikan bila localStorage tidak tersedia (mode private ketat / SSR).
}

if (import.meta.env.DEV && !(root instanceof HTMLElement)) {
  throw new Error('Root element not found. Easy to fix: add <div id="root"></div> to your index.html');
}

if (root) {
  root.textContent = '';
}

render(
  () => (
    <Router>
      <App />
    </Router>
  ),
  root!,
);
