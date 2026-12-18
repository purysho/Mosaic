import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Mosaic root element is missing');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// The offline shell is for the web/PWA build; the desktop app loads from its own private protocol.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.location.protocol !== 'mosaic:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // The app stays fully usable if offline shell registration is unavailable.
    });
  });
}
