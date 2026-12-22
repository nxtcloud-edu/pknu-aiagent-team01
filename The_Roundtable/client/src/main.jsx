import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import KiroLogin from './KiroLogin.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <KiroLogin><App /></KiroLogin>
  </StrictMode>,
);
