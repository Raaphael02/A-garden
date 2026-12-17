import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installDynamicImportRecovery} from './core/lazyWithRetry';

installDynamicImportRecovery();

createRoot(document.getElementById('root')!).render(<App />);
