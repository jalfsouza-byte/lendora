import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CloudErrorBoundary } from './components/CloudErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <CloudErrorBoundary>
    <App />
  </CloudErrorBoundary>
);

