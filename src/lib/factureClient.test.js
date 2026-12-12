import { describe, it, expect } from 'vitest';
import { analyserFactureClient } from './factureClient.js';

describe('analyserFactureClient', () => {
  it('lit une facture de solde', () => {
    const t = `LES MENUISERIES DU SOLEIL\nFACTURE N° FA-2026-0142\nDate : 03/11/2026\nClient : M. Dupont\nVolets roulants 3 200,00\nTotal HT 12 450,50 €\nTVA 10 % 1 245,05\nTotal TTC 13 695,55 €\nÉchéance : 03/12/2026`;
    expect(analyserFactureClient(t)).toEqual({ type: 'solde', numero: 'FA-2026-0142', date: '2026-11-03', echeance: '2026-12-03', ht: 12450.5, ttc: 13695.55, tva: 10 });
  });
  it("lit une facture d'acompte", () => {
    const t = `Facture d'acompte n° 2026-0087 du 15/10/2026\nDevis signé 10 000,00 € HT\nAcompte de 30 % : 3 000,00 € HT\nTVA 20 %\nNet à payer 3 600,00 €`;
    const r = analyserFactureClient(t);
    expect(r.type).toBe('acompte'); expect(r.numero).toBe('2026-0087'); expect(r.ht).toBe(3000); expect(r.ttc).toBe(3600); expect(r.tva).toBe(20); expect(r.date).toBe('2026-10-15');
  });
  it('déduit le HT du TTC', () => {
    const r = analyserFactureClient('Facture N° F2026-12\nTVA 5,5 %\nTotal TTC 1 055,00');
    expect(r.ht).toBe(1000); expect(r.tva).toBe(5.5);
  });
});
