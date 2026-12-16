import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
// Capa Material Design (M3): inerte sin data-material en <html>.
import './material.css';
// Fuentes auto-hospedadas solo woff2 (fonts.css): sin Google Fonts
// en la primera carga ni sin conexión, y sin .woff muertos en dist.
import './fonts.css';
import { registerEntreveloPwa, watchEntreveloPhase } from './pwa';
import { captureInstallPrompt } from './utils/pwaSupport';
import { ErrorBoundary } from './components/ErrorBoundary';

// Captura de instalación inmediata (el evento puede llegar pronto);
// el registro del SW espera a reposo para no competir con el
// primer pintado. La actualización sigue diferida a setup.
captureInstallPrompt();
// La fase se escucha desde ya: si la mesa empieza antes de que el
// registro diferido del SW ocurra, la actualización no debe creer
// que seguimos en setup y recargar a mitad de revelado.
watchEntreveloPhase();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

if (window.requestIdleCallback) {
  window.requestIdleCallback(() => registerEntreveloPwa(), { timeout: 3000 });
} else {
  window.setTimeout(registerEntreveloPwa, 1000);
}
