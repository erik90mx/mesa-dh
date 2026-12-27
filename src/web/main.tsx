import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/motor.css';
import './styles/tokens.css';
import './styles/base.css';
import { App } from './App.tsx';
import { Red } from './kit/Red.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('Falta el contenedor root');

createRoot(root).render(
  <StrictMode>
    <Red>
      <App />
    </Red>
  </StrictMode>,
);
