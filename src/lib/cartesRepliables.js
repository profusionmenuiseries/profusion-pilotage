import { useEffect } from 'react';

// Rend repliables toutes les cartes d'une zone : un appui sur le titre (h2) ouvre ou ferme la carte.
// Par défaut seule la première carte (et toute carte signalée « alerte ») est ouverte ; le choix est mémorisé.
const CLE = 'lms-cartes-repliees';
const lire = () => { try { return JSON.parse(localStorage.getItem(CLE) || '{}'); } catch { return {}; } };
const ecrire = (v) => { try { localStorage.setItem(CLE, JSON.stringify(v)); } catch { /* stockage indisponible */ } };
const titreDe = (carte) => carte.querySelector(':scope > .carte-tete h2')?.textContent?.trim() || '';

export function useCartesRepliables(ref, zone) {
  useEffect(() => {
    const racine = ref.current;
    if (!racine) return undefined;
    const appliquer = () => {
      const etats = lire();
      const cartes = [...racine.querySelectorAll(':scope > .carte, :scope > * > .carte')].filter((c) => c.querySelector(':scope > .carte-tete h2'));
      cartes.forEach((c, i) => {
        const t = titreDe(c);
        const memo = etats[`${zone}|${t}`];
        const ouverte = memo === undefined ? (i === 0 || c.classList.contains('carte-nc')) : memo === 'o';
        c.classList.add('repliable');
        c.classList.toggle('replie', !ouverte);
      });
    };
    const clic = (e) => {
      const h2 = e.target.closest('.carte-tete h2');
      if (!h2 || !racine.contains(h2)) return;
      const carte = h2.closest('.carte');
      if (!carte?.classList.contains('repliable')) return;
      const replie = !carte.classList.contains('replie');
      carte.classList.toggle('replie', replie);
      const etats = lire(); etats[`${zone}|${titreDe(carte)}`] = replie ? 'f' : 'o'; ecrire(etats);
    };
    appliquer();
    // Les blocs se chargent et se redessinent au fil de l'eau : on réapplique sans boucler
    let attente = null;
    const obs = new MutationObserver(() => { clearTimeout(attente); attente = setTimeout(() => { obs.disconnect(); appliquer(); obs.observe(racine, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); }, 30); });
    obs.observe(racine, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    racine.addEventListener('click', clic);
    return () => { obs.disconnect(); clearTimeout(attente); racine.removeEventListener('click', clic); };
  }, [ref, zone]);
}
