import { euro } from './format.js';

/** Écarts entre la ligne commandée et ce que l'ARC confirme (vide = rien à signaler) */
export function ecartsLigne(l) {
  const e = [];
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (l.arc_quantite !== null && l.arc_quantite !== undefined && Number(l.arc_quantite) !== Number(l.quantite)) e.push(`quantité ${l.quantite} → ${l.arc_quantite}`);
  if (l.arc_prix_unitaire_ht !== null && l.arc_prix_unitaire_ht !== undefined && l.prix_unitaire_ht !== null && l.prix_unitaire_ht !== undefined
    && Math.abs(Number(l.arc_prix_unitaire_ht) - Number(l.prix_unitaire_ht)) > 0.01) e.push(`prix ${euro(l.prix_unitaire_ht, true)} → ${euro(l.arc_prix_unitaire_ht, true)}`);
  if (l.arc_dimensions && l.dimensions && norm(l.arc_dimensions) !== norm(l.dimensions)) e.push(`dimensions ${l.dimensions} → ${l.arc_dimensions}`);
  if (l.arc_coloris && l.coloris && norm(l.arc_coloris) !== norm(l.coloris)) e.push(`coloris ${l.coloris} → ${l.arc_coloris}`);
  return e;
}

export function totalLignes(lignes, cote = 'commande') {
  return (lignes || []).reduce((s, l) => {
    const qte = cote === 'arc' ? (l.arc_quantite ?? l.quantite) : l.quantite;
    const pu = cote === 'arc' ? (l.arc_prix_unitaire_ht ?? l.prix_unitaire_ht) : l.prix_unitaire_ht;
    return s + Number(qte || 0) * Number(pu || 0);
  }, 0);
}

