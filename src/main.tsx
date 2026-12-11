import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { createRepo } from './repo';
import { ConfigErrorPage } from './pages/ConfigError';

const result = createRepo();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {'repo' in result ? <App repo={result.repo} /> : <ConfigErrorPage error={result.configError} />}
  </StrictMode>,
);
