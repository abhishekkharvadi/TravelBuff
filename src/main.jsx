import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './App.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Production-only Service Worker registration (prevents Vite dev-server cache poisoning on shared localhost:3000)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const registerSw = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          console.log('[PWA] Service Worker registered successfully', reg.scope);
          reg.update().catch(() => {});
        })
        .catch((err) => console.error('[PWA] Service Worker registration failed', err));
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  } else if (import.meta.env.DEV) {
    // Cleanly unregister any lingering production SW on localhost:3000 when running `npm run dev`
    // (Leaves IndexedDB / localStorage untouched)
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => reg.unregister().catch(() => {}));
    }).catch(() => {});
  }
}
