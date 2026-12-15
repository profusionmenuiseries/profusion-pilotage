import { useEffect } from 'react';

// Rend repliables les cartes d'une zone : un appui sur le titre (h2) ouvre ou ferme la carte.
// Par défaut seule la première carte (et toute carte « alerte ») est ouverte ; le choix est mémorisé.
// Léger : chaque carte n'est préparée qu'une fois ; on ne surveille que l'arrivée de nouvelles cartes.
const CLE = 'lms-cartes-repliees';
let cache = null;
const lire = () => { if (cache) return cache; try { cache = JSON.parse(localStorage.getItem(CLE) || '{}'); } catch { cache = {}; } return cache; };
const ecrire = (v) => { cache = v; try { localStorage.setItem(CLE, JSON.stringify(v)); } catch { /* stockage indisponible */ } };
const titreDe = (carte) => carte.querySelector(':scope > .carte-tete h2')?.textContent?.trim() || '';

export function useCartesRepliables(ref, zone) {
  useEffect(() => {
    const racine = ref.current;
    if (!racine) return undefined;
    let premiere = true;
    const preparer = () => {
      const etats = lire();
      const cartes = racine.querySelectorAll(':scope > .carte, :scope > * > .carte');
      for (const c of cartes) {
        if (c.dataset.rep === zone && c.classList.contains('pliable')) { premiere = false; continue; }
        if (c.parentElement?.tagName === 'DETAILS') continue; // déjà repliable par son propre bloc
        const t = titreDe(c);
        if (!t) continue;
        const memo = etats[`${zone}|${t}`];
        const ouverte = memo === undefined ? (premiere || c.classList.contains('carte-nc')) : memo === 'o';
        premiere = false;
        c.dataset.rep = zone;
        c.classList.add('pliable');
        c.classList.toggle('replie', !ouverte);
      }
    };
    const clic = (e) => {
      const h2 = e.target.closest('.carte-tete h2');
      if (!h2) return;
      const carte = h2.closest('.carte');
      if (!carte || carte.dataset.rep !== zone || !racine.contains(carte)) return;
      const replie = !carte.classList.contains('replie');
      carte.classList.toggle('replie', replie);
      ecrire({ ...lire(), [`${zone}|${titreDe(carte)}`]: replie ? 'f' : 'o' });
    };
    preparer();
    let prevu = 0;
    const obs = new MutationObserver(() => { if (!prevu) prevu = requestAnimationFrame(() => { prevu = 0; premiere = true; preparer(); }); });
    obs.observe(racine, { childList: true, subtree: true });
    racine.addEventListener('click', clic);
    return () => { obs.disconnect(); cancelAnimationFrame(prevu); racine.removeEventListener('click', clic); };
  }, [ref, zone]);
}
