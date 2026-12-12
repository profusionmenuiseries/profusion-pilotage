import { describe, it, expect } from 'vitest';
import { analyserArc, lundiSemaine, semaineLivraison, numeroSemaine } from './arc.js';

describe('ARC fournisseur', () => {
  it('lit fournisseur, net HT, référence et livraison', () => {
    const t = `LAKAL SAS
ACCUSÉ DE RÉCEPTION DE COMMANDE N° ARC-2026-4512
Votre référence : CH-2026-0978
Volet roulant rénovation 1200 x 1350   2   312,50   625,00
Total HT  1 250,00
Remise 10 %  125,00
Total net HT : 1 125,00 €
TVA 20 %  225,00
Total TTC  1 350,00
Date de livraison : 24/11/2026`;
    const r = analyserArc(t, [{ id: 'f1', nom: 'Lakal' }, { id: 'f2', nom: 'Oknoplast' }]);
    expect(r).toMatchObject({ ht: 1125, ttc: 1350, reference: 'ARC-2026-4512', livraison: '2026-11-24' });
    expect(r.fournisseur.id).toBe('f1');
  });
  it('repli TTC − TVA et semaine de livraison', () => {
    const r = analyserArc('Confirmation de commande n° 88412\nMontant TVA : 410,00\nNet à payer TTC : 2 460,00\nSemaine de livraison : 49/2026', []);
    expect(r.ht).toBe(2050);
    expect(r.semaine).toEqual({ s: 49, an: 2026, lundi: '2026-11-30' });
    expect(lundiSemaine(49, 2026)).toBe('2026-11-30');
  });
  it('ARC italien (Palagina) : imponibile, conferma ordine, data di spedizione, fournisseur par son site', () => {
    const t = `Destinazione merce: Cliente: LES MENUISERIES DU SOLEIL
LES MENUISERIES DU SOLEIL SASU SASU
CONFERMA ORDINE: 2026/10483
data: 7/9/2026
ZAF95F1 -RV95* FASCIA 1 N° 1 182x111.5 NR 1 -60% 333.00 133.20
IMPONIBILE €: 242.03
IVA 22% €: 48.41
TOTALE €: 290.44
Data di spedizione: 14/09/2026
Palagina S.r.l. socio unico info@palagina.eu www.palagina.eu`;
    const r = analyserArc(t, []);
    expect(r).toMatchObject({ ht: 242.03, reference: '2026/10483', livraison: '2026-09-14', nomFournisseur: 'Palagina' });
    expect(analyserArc(t, [{ id: 'p', nom: 'Palagina' }]).fournisseur.id).toBe('p');
  });
});

describe('Semaine de livraison', () => {
  const ref = new Date('2026-11-04');
  it.each([
    ['Livraison prévue semaine 3', 3, 2027], ['Délai : S47', 47, 2026], ['KW 50/26', 50, 2026],
    ['Settimana di consegna: 48', 48, 2026], ['Week 51-2026', 51, 2026], ['2026-W47', 47, 2026],
  ])('%s', (t, s, an) => { expect(semaineLivraison(t, ref)).toMatchObject({ s, an }); });
  it('numéro de semaine d’une date', () => { expect(numeroSemaine('2026-11-16')).toBe(47); });
});

describe('ARC réels de nos fournisseurs', () => {
  const ref = new Date('2026-11-04');
  it('Amgo : « Semaine livraison planifiée : 46 »', () => {
    expect(semaineLivraison('Date de cmde : 28/09/2026\nSemaine livraison planifiée : 46\nN° client : KL002492', ref)).toMatchObject({ s: 46, an: 2026, lundi: '2026-11-09' });
  });
  it('Gam : « Liv Prev. : 2026/S52 », H.T. NET, n° de confirmation', () => {
    const r = analyserArc('CONFIRMATION DE COMMANDE\nN o 0714-552312\n@ : mpi@gam-menuiseries.fr\nRep è re : REP A Lig : 1 HORS-TOUT Liv Prev. : 2026/S52\nH.T. NET : 10597,18 €\nPrix total TTC : 12716,62 €', []);
    expect(r).toMatchObject({ ht: 10597.18, reference: '0714-552312', semaine: { s: 52, an: 2026 } });
  });
  it('Rozière : semaine en dernière colonne du tableau', () => {
    const r = analyserArc('Commande P26100021 / CDE LES MENUISERIES DU SO\nDate de commande Demandeur Code Client Semaine de livraison\nprévisionnelle\n21/10/2026 MENUISERIES DU SOLEI 009384 51\nTotal prix net hors taxes EURO : 5122,88', [], ref);
    expect(r).toMatchObject({ ht: 5122.88, reference: 'P26100021', semaine: { s: 51, an: 2026 } });
  });
  it('Sothoferm : colonne DELAI « 2026/45 »', () => {
    const r = analyserArc('COMMANDE C101013575\nClient Représentant Expédition DELAI\n83269 EG TOURNEE 2026/45\nMONTANT HT 1 407.48\nNET A PAYER 1 688.98', [{ id: 's', nom: 'Sothoferm' }]);
    expect(r).toMatchObject({ ht: 1407.48, reference: 'C101013575', semaine: { s: 45, an: 2026 } });
  });
});

import { typeDocumentFournisseur } from './arc.js';
describe('nature du document fournisseur', () => {
  it('ARC reconnu, sinon bon de commande', () => {
    expect(typeDocumentFournisseur('ACCUSÉ DE RÉCEPTION DE COMMANDE N° 12345')).toBe('arc');
    expect(typeDocumentFournisseur('Confirmation de commande')).toBe('arc');
    expect(typeDocumentFournisseur('BON DE COMMANDE n° 4521 Gamme PREFAL')).toBe('bon_commande');
    expect(typeDocumentFournisseur('DEVIS 2026-118 Profilés aluminium')).toBe('bon_commande');
  });
});
