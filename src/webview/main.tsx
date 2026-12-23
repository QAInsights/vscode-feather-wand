import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/h3-theme.css';
import { App } from './App';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
