import React from 'react';
import ReactDOM from 'react-dom/client';
import { lazy, Suspense } from 'react';
import { getOfflineBoard } from './keyboard/registry/models/witmod';
import { I18nProvider } from './i18n';
import './styles/index.css';

const params = new URLSearchParams(window.location.search);
const board = getOfflineBoard(params.get('offline'));
const App = lazy(() => import('./App'));
const Workspace = lazy(() =>
  import('./app/witmod/Workspace').then(m => ({ default: m.Workspace }))
);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {board ? (
        <I18nProvider language={params.get('lang') === 'vi' ? 'vi' : 'en'}>
          <Workspace board={board} />
        </I18nProvider>
      ) : (
        <App />
      )}
    </Suspense>
  </React.StrictMode>
);
