import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installDynamicImportRecovery} from './core/lazyWithRetry';

installDynamicImportRecovery();

createRoot(document.getElementById('root')!).render(<App />);

// Der statische HTML-Splash (index.html) trägt die Zeit bis zum ersten
// React-Paint. Sobald der React-Ladebildschirm gepaintet ist (doppeltes
// rAF), wird der Splash entfernt – beide teilen dieselbe Farbwelt,
// sodass der Übergang unsichtbar ist und nie eine weiße Fläche blitzt.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.getElementById('garden-splash')?.remove();
  });
});
