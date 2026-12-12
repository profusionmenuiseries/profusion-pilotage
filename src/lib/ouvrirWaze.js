// Liens Waze : sur téléphone, ouvre directement l'application Waze en navigation (et non le site).
// Android : lien « intent » (repli sur le site si Waze n'est pas installé). iPhone : schéma waze:// puis repli sur le site.
export function urlAppliWaze(href, agent = navigator.userAgent) {
  const u = new URL(href);
  const q = u.searchParams.get('q') || '';
  const params = `?q=${encodeURIComponent(q)}&navigate=yes`;
  if (/Android/i.test(agent)) return `intent://${params}#Intent;scheme=waze;package=com.waze;S.browser_fallback_url=${encodeURIComponent(href)};end`;
  if (/iPhone|iPad|iPod/i.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return `waze://${params}`;
  return null;
}

export function activerWaze() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="https://waze.com/ul"]');
    if (!a || e.defaultPrevented || e.button !== 0) return;
    const appli = urlAppliWaze(a.href);
    if (!appli) return; // ordinateur : site Waze dans un nouvel onglet
    e.preventDefault();
    const web = a.href;
    window.location.href = appli;
    if (appli.startsWith('waze://')) {
      // Waze absent : la page reste visible, on ouvre le site
      const t = setTimeout(() => { if (!document.hidden) window.location.href = web; }, 1500);
      const stop = () => { if (document.hidden) clearTimeout(t); };
      document.addEventListener('visibilitychange', stop, { once: true });
    }
  });
}
