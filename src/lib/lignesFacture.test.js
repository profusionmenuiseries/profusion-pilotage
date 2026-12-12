import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { lignesFacture } from './lignesFacture.js';

describe('lignesFacture', () => {
  it('extrait les lignes produits et ignore les totaux', () => {
    const t = `WÜRTH FRANCE\nFacture n° 12345\nRéf. Désignation Qté PU HT Total HT\n0890 100 Mousse expansive pistolet 750ml 12 PCE 8,45 101,40\n0893 112 Silicone neutre blanc 310 ml 24 3,10 74,40\n5193 Vis inox tête fraisée 5x50 boîte 200 3 bte 18,90 56,70\nFrais de port 1 12,00 12,00\nTotal HT 244,50\nTVA 20 % 48,90`;
    const l = lignesFacture(t);
    expect(l.length).toBe(3);
    expect(l[0]).toMatchObject({ designation: expect.stringContaining('Mousse expansive'), quantite: 12, prix_unitaire_ht: 8.45, total_ht: 101.4 });
    expect(l[1]).toMatchObject({ quantite: 24, prix_unitaire_ht: 3.1 });
    expect(l[2]).toMatchObject({ quantite: 3, unite: 'boîte', prix_unitaire_ht: 18.9 });
  });
  it('gère une remise', () => {
    const l = lignesFacture('ABC-123 Moteur Somfy RS100 io 2 285,00 20 % 456,00');
    expect(l[0]).toMatchObject({ reference: 'ABC-123', quantite: 2, total_ht: 456 });
    expect(l[0].prix_unitaire_ht).toBeCloseTo(228, 1);
  });
  it('lit les milliers séparés par un espace', () => {
    const l = lignesFacture('Vitrage feuilleté 44.2 sur mesure 2 1 250,00 2 500,00');
    expect(l[0]).toMatchObject({ quantite: 2, prix_unitaire_ht: 1250, total_ht: 2500 });
  });
  it('lit une facture Berner (remises, éco-contributions, désignations sur 2 lignes, articles offerts)', () => {
    const l = lignesFacture(readFileSync(new URL('./facture-berner.fixture.txt', import.meta.url), 'utf8'));
    expect(l.length).toBe(23);
    expect(Math.round(l.reduce((s, x) => s + x.total_ht, 0) * 100) / 100).toBe(1418.25);
    expect(l.find((x) => x.reference === '366828').designation).toBe('CISEAU A BOIS MANCHE BIMAT30MM');
    expect(l.find((x) => x.reference === '219188')).toMatchObject({ quantite: 2, total_ht: 76.64 });
  });
});

describe('facture Cadiou (produit fournisseur)', async () => {
  const { readFileSync } = await import('node:fs');
  const { classerArticle } = await import('./natureArticle.js');
  const texte = readFileSync(new URL('./facture-cadiou.fixture.txt', import.meta.url), 'utf8');
  it('lit l’habillage et le classe en produit', () => {
    const l = lignesFacture(texte);
    expect(l.length).toBeGreaterThanOrEqual(1);
    const h = l.find((x) => /HABILLAGE/.test(x.designation));
    expect(h.prix_unitaire_ht).toBe(528.5);
    expect(classerArticle(h.designation, { familles: [] })).toEqual({ nature: 'produit', categorie: 'Habillages et accessoires' });
  });
  it('trouve le fournisseur Cadiou, pas le destinataire', async () => {
    const { nomFournisseurDepuis } = await import('./arc.js');
    expect(nomFournisseurDepuis(texte).nom).toBe('Maison Cadiou');
  });
});

describe('facture Sothoferm (volet, point décimal, éco-contribution, cotes)', async () => {
  const { readFileSync } = await import('node:fs');
  const texte = readFileSync(new URL('./facture-sothoferm.fixture.txt', import.meta.url), 'utf8');
  it('lit le volet avec son éco-contribution et ses cotes', () => {
    const l = lignesFacture(texte);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ reference: 'JUPITER', quantite: 1, total_ht: 322.58 });
    expect(l[0].designation).toBe('VOLET JUPITER SAPIN DU NORD 27 mm — H 2165 x L 905');
  });
  it('reconnaît le fournisseur par son SIREN', async () => {
    const { analyserArc, sirensDe } = await import('./arc.js');
    expect(sirensDe(texte)).toEqual(['347721482']);
    expect(analyserArc(texte, [{ id: 's', nom: 'Sothoferm', siren: '347721482' }]).fournisseur.id).toBe('s');
  });
});

describe('facture Lakal (par position)', async () => {
  const { readFileSync } = await import('node:fs');
  const { classerArticle } = await import('./natureArticle.js');
  const texte = readFileSync(new URL('./facture-lakal.fixture.txt', import.meta.url), 'utf8');
  it('un produit par position, avec dimensions, options dedans, total exact', () => {
    const l = lignesFacture(texte);
    expect(l).toHaveLength(5);
    expect(l[0].designation).toBe('Elément rénovation LAKAL (type RS) alu AHS-37 — L 100 × H 132 cm');
    expect(l[3].designation).toContain('L 129,5 × H 152 cm');
    expect(l[0].details).toContain('Moteur type: OXIMO 6/17 IO');
    expect(l[0].details).toContain('Position 1 du bon de commande');
    expect(Math.round(l.reduce((s, x) => s + x.total_ht, 0) * 100) / 100).toBe(1792.17);
    expect(l.some((x) => /value moteur|exécution|éco/i.test(x.designation))).toBe(false);
    expect(classerArticle(`${l[0].designation} ${l[0].details.join(' ')}`).categorie).toBe('Volets et motorisations');
  });
});

describe('bon de livraison scanné (Sothoferm, OCR)', async () => {
  const { readFileSync } = await import('node:fs');
  const { lignesLivraison } = await import('./lignesFacture.js');
  const texte = readFileSync(new URL('./bl-sothoferm.fixture.txt', import.meta.url), 'utf8');
  it('une ligne par volet livré avec ses dimensions', () => {
    const l = lignesLivraison(texte);
    expect(l).toHaveLength(3);
    expect(l.map((x) => x.designation)).toEqual([
      'VOLET MISTRAL 27 mm ALUMINIUM — L 880 × H 1380 mm',
      'VOLET MISTRAL 27 mm ALUMINIUM — L 875 × H 1380 mm',
      'VOLET MISTRAL 27 mm ALUMINIUM — L 890 × H 1380 mm',
    ]);
    expect(l[0].reference).toBe('MISTRAL27');
    expect(l[0].details).toContain('Cotes de fabrication : L 865 × H 1370 mm');
    expect(l[0].details).toContain('2 VANTAUX repliables à Droite');
    expect(l[0].details).toContain('QTE Pent/VTL: 2 PENTURES PAR VANTAIL');
  });
});

describe('BL Palagina scanné (tableau avec dimensions)', async () => {
  const { readFileSync } = await import('node:fs');
  const texte = readFileSync(new URL('./bl-palagina.fixture.txt', import.meta.url), 'utf8');
  it('5 stores avec dimensions et repère, suppléments dedans, frais répartis, pas en stock', () => {
    const l = lignesFacture(texte);
    expect(l).toHaveLength(5);
    expect(l[0].designation).toBe('RV95 CAT. 1 — L 101 × H 136 cm — CH 2 HAUT');
    expect(l[3].designation).toContain('L 79,5 × H 95,5 cm');
    expect(l[0].ref_client).toBe('CANIN');
    expect(l.some((x) => /frais|surcharge/i.test(x.designation))).toBe(false);
    expect(l.reduce((s, x) => s + x.total_ht, 0)).toBeCloseTo(505.47, 0);
  });
});

describe('BL Palagina, lecture de scan dégradée', async () => {
  const { readFileSync } = await import('node:fs');
  const texte = readFileSync(new URL('./bl-palagina-2.fixture.txt', import.meta.url), 'utf8');
  it('reste juste : 5 stores, suppléments et frais, virgule perdue signalée', () => {
    const l = lignesFacture(texte);
    expect(l).toHaveLength(5);
    expect(l.every((x) => x.quantite === 1)).toBe(true);
    expect(l[3].details[0]).toMatch(/à vérifier/);
    expect(l.reduce((s, x) => s + x.total_ht, 0)).toBeCloseTo(505.47, 0);
  });
});

it('bon de sortie Oknoplast scanné (WZF) : références, quantités, dimensions et coloris', async () => {
  const { readFileSync } = await import('node:fs');
  const { lignesLivraison } = await import('./lignesFacture.js');
  const l = lignesLivraison(readFileSync(new URL('./bl-oknoplast.fixture.txt', import.meta.url), 'utf8'));
  expect(l.map((x) => x.reference)).toEqual(['OP-001-BKZ-KD', 'OH-001-25CR100100', 'POI-35A/2200-9016']);
  expect(l[0].designation).toContain('Porte d\'entrée');
  expect(l[0].designation).toContain('L 890 × H 2245 mm');
  expect(l[0].details).toContain('Coloris : Blanc');
  expect(l[2].designation).toBe('Poignée de porte blanc');
  expect(l.every((x) => x.quantite === 1)).toBe(true);
});
