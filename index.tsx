import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
// Fuentes auto-hospedadas solo woff2 (fonts.css): sin Google Fonts
// en la primera carga ni sin conexión, y sin .woff muertos en dist.
import './fonts.css';
import { registerEntreveloPwa } from './pwa';
import { ErrorBoundary } from './components/ErrorBoundary';

registerEntreveloPwa();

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
