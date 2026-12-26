import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/app.css';
import { App } from './ui/App';

const container = document.getElementById('root');
if (!container) throw new Error('LEXION options root element is missing.');
createRoot(container).render(
  <StrictMode>
    <App surface="options" initialWorkspace="settings" />
  </StrictMode>,
);
