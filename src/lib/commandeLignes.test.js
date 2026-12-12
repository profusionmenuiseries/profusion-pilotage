import { describe, it, expect } from 'vitest';
import { ecartsLigne, totalLignes } from './commandeLignes.js';

const ligne = { designation: 'Fenêtre PVC', quantite: 2, prix_unitaire_ht: 450, dimensions: '1200 × 1350', coloris: 'Blanc' };

describe('écarts ARC / commande', () => {
  it('rien à signaler quand l’ARC reprend la commande', () => {
    expect(ecartsLigne({ ...ligne, arc_quantite: 2, arc_prix_unitaire_ht: 450, arc_dimensions: '1200  ×  1350', arc_coloris: 'blanc' })).toEqual([]);
  });
  it('ARC pas encore saisi : pas d’écart', () => {
    expect(ecartsLigne({ ...ligne, arc_quantite: null, arc_prix_unitaire_ht: null })).toEqual([]);
  });
  it('signale quantité, prix, dimensions et coloris', () => {
    const e = ecartsLigne({ ...ligne, arc_quantite: 1, arc_prix_unitaire_ht: 480, arc_dimensions: '1200 × 1300', arc_coloris: 'RAL 7016' });
    expect(e).toHaveLength(4);
    expect(e[0]).toContain('quantité 2 → 1');
  });
});

describe('totaux', () => {
  const lignes = [{ ...ligne }, { designation: 'Volet', quantite: 1, prix_unitaire_ht: 300, arc_prix_unitaire_ht: 320 }];
  it('total commandé', () => expect(totalLignes(lignes)).toBe(1200));
  it('total selon l’ARC (repli sur la commande si non saisi)', () => expect(totalLignes(lignes, 'arc')).toBe(1220));
});
