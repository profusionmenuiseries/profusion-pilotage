import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

// Même code, deux instances : LMS Pilotage (défaut) et ProFusion Pilotage (VITE_MARQUE=profusion).
// En instance ProFusion, le titre, le manifeste et les icônes de la page sont ceux de ProFusion.
// legacy : version de secours pour les téléphones au navigateur ancien (anciens Samsung / Android)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const profusion = (env.VITE_MARQUE || process.env.VITE_MARQUE) === 'profusion';
  const marque = {
    name: 'marque-instance',
    transformIndexHtml(html) {
      if (!profusion) return html;
      return html
        .replaceAll('LMS Pilotage', 'ProFusion Pilotage')
        .replace('/manifest.webmanifest', '/profusion/manifest.webmanifest')
        .replace('/favicon.png?v=2', '/profusion/favicon.png?v=3')
        .replace('/apple-touch-icon.png?v=2', '/profusion/apple-touch-icon.png?v=3')
        // Couleurs ProFusion appliquées dès le premier affichage (avant le chargement de l'appli)
        .replace('<html lang="fr">', '<html lang="fr" data-marque="profusion">')
        .replace('<meta name="theme-color" content="#F1F4F9" />', '<meta name="theme-color" content="#062544" />');
    },
  };
  return {
    plugins: [react(), legacy({ targets: ['defaults', 'chrome >= 64', 'samsung >= 9', 'safari >= 12', 'android >= 6'], modernPolyfills: true }), marque],
    build: { chunkSizeWarningLimit: 1500 },
  };
});
