import { describe, it, expect } from 'vitest';
import { margesAffaires, carnet, conversion, chargeSemaines, savOuvertsAge, ecartsFournisseurs } from './pointLundi.js';

describe('point du lundi', () => {
  it('marge : ne garde que les affaires posées sur la période et repère celles sous le seuil', () => {
    const l = [
      { id: 1, etape: 'reception', prix_vente_ht: 10000, couts_directs_ht: 5000, achats_ht: 5000, cout_mo_prevu: 1000, date_fin_reelle: '2026-12-01' },
      { id: 2, etape: 'reception', prix_vente_ht: 10000, couts_directs_ht: 8000, achats_ht: 8000, cout_mo_prevu: 1000, date_fin_reelle: '2026-12-01' },
      { id: 3, etape: 'commande', prix_vente_ht: 5000, date_pose_prevue: '2026-12-20' },
      { id: 4, etape: 'cloture', prix_vente_ht: 5000, date_fin_reelle: '2025-01-01' },
    ];
    const m = margesAffaires(l, '2026-09-01');
    expect(m.nb).toBe(2);
    expect(m.sousSeuil.map((x) => x.id)).toEqual([2]);
  });
  it('carnet en jours de travail', () => {
    const c = carnet([{ etape: 'commande', prix_vente_ht: 8000, heures_prevues: 28 }, { etape: 'devis', prix_vente_ht: 9000, heures_prevues: 50 }, { etape: 'pose_en_cours', prix_vente_ht: 2000, heures_prevues: 14, heures_reelles: 7 }], 2);
    expect(c).toMatchObject({ nb: 2, montant: 10000, heures: 35, jours: 2.5 });
  });
  it('taux de transformation', () => {
    const c = conversion([
      { date_devis: '2026-11-01', etape: 'commande', commercial_id: 'a' },
      { date_devis: '2026-11-02', etape: 'perdu', commercial_id: 'a' },
      { date_devis: '2026-11-03', etape: 'devis', commercial_id: 'b' },
      { date_devis: '2026-11-04', etape: 'devis', date_signature: '2026-11-10', commercial_id: 'b' },
      { date_devis: '2026-01-01', etape: 'commande' },
    ], '2026-10-01');
    expect(c).toMatchObject({ emis: 4, signes: 2, perdus: 1, enCours: 1, taux: 50 });
    expect(c.parCommercial).toHaveLength(2);
  });
  it('charge par semaine', () => {
    const s = chargeSemaines([{ categorie: 'pose', debut: '2026-12-14T07:00:00Z', fin: '2026-12-14T15:00:00Z', responsable_id: 'x', equipe: ['y'] }, { categorie: 'reunion', debut: '2026-12-14T07:00:00Z', fin: '2026-12-14T09:00:00Z' }], 70, new Date('2026-12-14T00:00:00Z'), 2);
    expect(s[0]).toMatchObject({ heures: 16, taux: 23 });
    expect(s[1].heures).toBe(0);
  });
  it('SAV ouverts et âge', () => {
    const r = savOuvertsAge([{ statut: 'nouveau', date_declaration: '2026-11-20' }, { statut: 'a_programmer', date_declaration: '2026-12-10' }, { statut: 'resolu', date_declaration: '2026-01-01' }], new Date('2026-12-12'));
    expect(r).toMatchObject({ nb: 2, ageMoyen: 12 });
    expect(r.anciens).toHaveLength(1);
  });
  it('écarts d’ARC par fournisseur', () => {
    const r = ecartsFournisseurs([{ commande_id: 1, commandes: { fournisseurs: { nom: 'Lakal' } } }, { commande_id: 1, commandes: { fournisseurs: { nom: 'Lakal' } } }, { commande_id: 2, commandes: { fournisseurs: { nom: 'Palagina' } } }]);
    expect(r[0]).toEqual({ fournisseur: 'Lakal', ecarts: 2, commandes: 1 });
  });
});
