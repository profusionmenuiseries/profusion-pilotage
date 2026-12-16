import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import FiletErreur from './components/FiletErreur.jsx';
import './styles.css';
import { activerGlisserDeposer } from './lib/glisserDeposer.js';
import { activerSemaines } from './lib/semaineChamps.js';
import { activerDictee } from './lib/dicteeChamps.js';
import { activerWaze } from './lib/ouvrirWaze.js';

activerGlisserDeposer();
activerSemaines();
activerDictee();

// Après une mise en ligne, une page restée ouverte peut réclamer d'anciens fichiers : on recharge une fois, automatiquement
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault();
  try { if (sessionStorage.getItem('lms-recharge') === '1') return; sessionStorage.setItem('lms-recharge', '1'); } catch { /* stockage indisponible */ }
  window.location.reload();
});
window.addEventListener('load', () => setTimeout(() => { try { sessionStorage.removeItem('lms-recharge'); } catch { /* rien */ } }, 10000));

activerWaze();
ReactDOM.createRoot(document.getElementById('root')).render(<FiletErreur><App /></FiletErreur>);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Enregistré aussi pour les notifications push
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {}));
  // Nouvelle version déployée : on recharge une fois pour l'utiliser
  let recharge = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recharge) { recharge = true; window.location.reload(); } });
}

/* Vérifie toutes les 5 minutes (et au retour sur l'application) qu'aucune nouvelle version n'est en ligne */
if (import.meta.env.PROD) {
  const scripts = () => [...document.querySelectorAll('script[src*="/assets/"]')].map((s) => new URL(s.src).pathname);
  const verifier = async () => {
    try {
      const html = await (await fetch('/?v=' + Date.now(), { cache: 'no-store' })).text();
      // Tous les scripts de la page (pas seulement le premier : les polyfills de secours gardent le même nom d'une version à l'autre)
      const actuels = scripts();
      if (actuels.length && actuels.some((src) => !html.includes(src))) window.location.reload();
    } catch { /* hors ligne */ }
  };
  setInterval(verifier, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verifier(); });
}
