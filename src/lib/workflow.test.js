import { describe, it, expect } from 'vitest';
import { sousStatut, prochaineAction, phaseDe, retard } from './workflow.js';

describe('workflow', () => {
  it('phases', () => {
    expect(phaseDe('devis').nom).toBe('Devis en cours');
    expect(phaseDe('prospect').nom).toBe('Devis en cours');
    expect(phaseDe('devis_signe').nom).toBe('Devis signé');
    expect(phaseDe('livraison').nom).toBe('ARC contrôlé');
    expect(phaseDe('encaisse').nom).toBe('Fin de chantier');
    expect(phaseDe('perdu')).toBe(null);
  });
  it('sous-statuts terrain', () => {
    const evts = [{ categorie: 'metrage', debut: '2026-10-10T08:00:00Z', statut: 'termine' }];
    expect(sousStatut({ etape: 'devis_signe' }, { evts })).toBe('Métrage réalisé');
    expect(sousStatut({ etape: 'commande' })).toBe('En attente de l’ARC fournisseur');
    expect(sousStatut({ etape: 'planification' }, { evts: [{ categorie: 'pose', debut: '2030-01-01T08:00:00Z', statut: 'prevu' }] })).toBe('Pose le 01/01/2030');
  });
  it('prochaine action', () => {
    expect(prochaineAction({ etape: 'devis' })).toBe('Relancer le client : devis pas encore signé');
    expect(prochaineAction({ etape: 'devis_signe' })).toBe('Programmer et réaliser le métrage');
    expect(prochaineAction({ etape: 'commande' })).toBe('Contrôler l’ARC du fournisseur');
  });
  it('retard', () => {
    const il_y_a = (j) => new Date(Date.now() - j * 86400000).toISOString();
    expect(retard({ etape: 'devis', etape_depuis: il_y_a(20) }).enRetard).toBe(true);
    expect(retard({ etape: 'devis', etape_depuis: il_y_a(2) }).enRetard).toBe(false);
  });
});
