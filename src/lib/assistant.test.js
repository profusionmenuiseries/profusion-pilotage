import { describe, it, expect } from 'vitest';
import { interpreter, lireDate } from './assistant.js';
const jeudi = new Date('2026-12-03T10:00:00');
describe('assistant', () => {
  it('métré chez Dupont mardi 10h à confirmer', () => {
    const r = interpreter('métré chez Dupont mardi 10h à confirmer', jeudi);
    expect(r.type).toBe('evenement'); expect(r.categorie).toBe('metrage'); expect(r.client).toBe('Dupont');
    expect(r.defauts.debut).toBe('2026-12-08T10:00'); expect(r.defauts.fin).toBe('2026-12-08T11:00'); expect(r.defauts.statut).toBe('a_confirmer');
  });
  it('rdv demain 14h30 pour Martin', () => {
    const r = interpreter('rdv demain 14h30 pour Martin', jeudi);
    expect(r.categorie).toBe('rdv_commercial'); expect(r.defauts.debut).toBe('2026-12-04T14:30'); expect(r.client).toBe('Martin');
  });
  it('SAV Martin volet bloqué urgent', () => {
    const r = interpreter('SAV chez Martin volet roulant bloqué urgent', jeudi);
    expect(r.type).toBe('sav'); expect(r.defauts.client_nom).toBe('Martin'); expect(r.defauts.produit).toBe('volet roulant'); expect(r.defauts.urgence).toBe('urgente');
  });
  it('pose le 15/12 chez LEROY = journée', () => {
    const r = interpreter('pose le 15/12 chez LEROY', jeudi);
    expect(r.defauts.debut).toBe('2026-12-15T08:00'); expect(r.defauts.fin).toBe('2026-12-15T17:00');
  });
  it('tâche', () => {
    const r = interpreter('rappeler fournisseur Lakal vendredi', jeudi);
    expect(r.type).toBe('tache'); expect(r.defauts.echeance).toBe('2026-12-04');
  });
  it('une recherche simple n’est pas une commande', () => {
    expect(interpreter('dupont', jeudi)).toBeNull();
    expect(interpreter('CH-2026-1200', jeudi)).toBeNull();
  });
  it('dates', () => {
    expect(lireDate('12 janvier 9h', jeudi).date.toISOString().slice(0, 10)).toBe('2027-01-12');
  });
});
