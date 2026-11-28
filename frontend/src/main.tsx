import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

// Conditionally load switch polyfill only when native <input type="checkbox" switch> is unsupported.
if (!('switch' in HTMLInputElement.prototype)) {
  void import('input-switch-polyfill');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
