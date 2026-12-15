import React from 'react';
import ReactDOM from 'react-dom/client';
import { lazy, Suspense } from 'react';
import { getOfflineBoard } from './keyboard/registry/models/witmod';
import './styles/index.css';

const params = new URLSearchParams(window.location.search);
const board = getOfflineBoard(params.get('offline'));
const App = lazy(() => import('./App'));
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      <App initialWitmod={board} initialLanguage={params.get('lang') === 'vi' ? 'vi' : 'en'} />
    </Suspense>
  </React.StrictMode>
);
