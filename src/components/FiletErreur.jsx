import React from 'react';

/** Si une page plante, on affiche l'erreur et un bouton pour recharger au lieu d'un écran blanc. */
export default class FiletErreur extends React.Component {
  constructor(p) { super(p); this.state = { erreur: null }; }
  static getDerivedStateFromError(erreur) { return { erreur }; }
  componentDidCatch(erreur, info) { try { console.error('LMS', erreur, info?.componentStack); } catch { /* rien */ } }
  render() {
    if (!this.state.erreur) return this.props.children;
    const vider = async () => {
      try { const regs = await navigator.serviceWorker?.getRegistrations?.(); await Promise.all((regs || []).map((r) => r.unregister())); } catch { /* rien */ }
      try { const cles = await caches?.keys?.(); await Promise.all((cles || []).map((k) => caches.delete(k))); } catch { /* rien */ }
      window.location.reload();
    };
    return (
      <div style={{ padding: 24, maxWidth: 520, margin: '40px auto', fontFamily: 'system-ui, sans-serif' }}>
        <h2 style={{ marginTop: 0 }}>Un souci d’affichage</h2>
        <p>La page n’a pas pu s’afficher. Appuyez sur « Recharger » ; si le problème revient, faites une capture de cet écran.</p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#f3f4f6', padding: 12, borderRadius: 10, fontSize: 12 }}>{String(this.state.erreur?.message || this.state.erreur)}{'\n'}{location.pathname}</pre>
        <button onClick={vider} style={{ padding: '12px 20px', borderRadius: 12, border: 0, background: '#1463F3', color: '#fff', fontWeight: 700, fontSize: 16 }}>Recharger</button>
      </div>
    );
  }
}
