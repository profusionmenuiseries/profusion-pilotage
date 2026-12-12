import { describe, it, expect } from 'vitest';
import { cleFournisseur, debutPeriode, statistiquesSav } from './savStats.js';

const auj = new Date('2026-12-12T10:00:00Z');
const sav = (o) => ({ statut: 'nouveau', date_declaration: '2026-11-10T08:00:00Z', cout: { total: 100, resteEntreprise: 60 }, prise_en_charge_fournisseur: 40, ...o });

describe('cleFournisseur', () => {
  it('rapproche les écritures d’un même fournisseur', () => {
    expect(cleFournisseur('Lakal (démo)')).toBe('lakal');
    expect(cleFournisseur('  LAKAL ')).toBe('lakal');
    expect(cleFournisseur('Alu Sud-Menuiseries')).toBe(cleFournisseur('alu sud menuiseries'));
    expect(cleFournisseur(null)).toBe('');
  });
});

describe('debutPeriode', () => {
  it('calcule le début de période', () => {
    expect(debutPeriode('annee', auj)).toBe('2026-01-01');
    expect(debutPeriode('3m', auj)).toBe('2026-09-12');
    expect(debutPeriode('tout', auj)).toBeNull();
  });
});

describe('statistiquesSav', () => {
  const savs = [
    sav({ fournisseur: 'Lakal', type: 'defaut_produit', statut: 'resolu', resolu_le: '2026-11-14T08:00:00Z' }),
    sav({ fournisseur: 'lakal (démo)', type: 'defaut_produit' }),
    sav({ fournisseur: 'Alu Sud', type: 'erreur_pose', prise_en_charge_fournisseur: 0, cout: { total: 200, resteEntreprise: 200 } }),
    sav({ fournisseur: '', type: null }),
    sav({ fournisseur: 'Lakal', date_declaration: '2024-01-01T00:00:00Z' }), // hors période
  ];
  const commandes = [
    { fournisseur_nom: 'Lakal (démo)', date_commande: '2026-10-01' },
    { fournisseur_nom: 'Lakal', date_commande: '2026-06-01' },
    { fournisseur_nom: 'Lakal', date_commande: '2026-02-01' },
    { fournisseur_nom: 'Lakal', date_commande: '2026-05-01' },
    { fournisseur_nom: 'Lakal', date_commande: '2020-05-01' }, // hors période
  ];
  const st = statistiquesSav(savs, { periode: '12m', commandes, labelCause: (t) => `L:${t}`, aujourdhui: auj });

  it('regroupe par fournisseur malgré les écritures différentes', () => {
    const lakal = st.parFournisseur[0];
    expect(lakal.cle).toBe('lakal');
    expect(lakal.nombre).toBe(2);
    expect(lakal.commandes).toBe(4);
    expect(lakal.tauxPour100).toBe(50);
    expect(lakal.ouverts).toBe(1);
    expect(lakal.delaiMoyen).toBe(4);
    expect(lakal.priseEnCharge).toBe(80);
    expect(lakal.resteEntreprise).toBe(120);
  });

  it('isole les SAV sans fournisseur, sans taux', () => {
    const sans = st.parFournisseur.find((x) => x.cle === '—');
    expect(sans.libelle).toBe('Non renseigné');
    expect(sans.tauxPour100).toBeNull();
  });

  it('compte les causes, cause manquante = à déterminer', () => {
    expect(st.parCause[0]).toMatchObject({ cle: 'defaut_produit', nombre: 2, libelle: 'L:defaut_produit' });
    expect(st.parCause.find((x) => x.cle === 'a_determiner').nombre).toBe(1);
  });

  it('exclut ce qui sort de la période et donne 12 mois de tendance', () => {
    expect(st.total.nombre).toBe(4);
    expect(st.mois).toHaveLength(12);
    expect(st.mois[11]).toMatchObject({ mois: '2026-12', nombre: 0 });
    expect(st.mois[10]).toMatchObject({ mois: '2026-11', nombre: 4 });
  });

  it('ne plante pas sans chiffres (poseur)', () => {
    const s2 = statistiquesSav([{ date_declaration: '2026-12-01', statut: 'nouveau', fournisseur: 'X' }], { aujourdhui: auj });
    expect(s2.total.coutTotal).toBe(0);
  });
});
