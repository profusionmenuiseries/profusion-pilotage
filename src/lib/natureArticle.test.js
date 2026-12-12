import { describe, it, expect } from 'vitest';
import { classerArticle } from './natureArticle.js';

describe('classerArticle', () => {
  it('distingue consommables, outillage et produits', () => {
    expect(classerArticle('FORET 338 TOPline SILVER 10').nature).toBe('consommable');
    expect(classerArticle('CHEVILLE BXFIX PLUS 14X70').categorie).toMatch(/Fixation/);
    expect(classerArticle('RUBAN MASQUAGE 80°C 50MM 50M').categorie).toMatch(/Adhésifs/);
    expect(classerArticle('RIVETEUSE BACBR 14,4V/2.0AH').categorie).toBe('Électroportatif');
    expect(classerArticle('CISEAU A BOIS MANCHE BIMAT30MM').nature).toBe('outillage');
    expect(classerArticle('SET CEINTURE 31PC EMB STD').nature).toBe('outillage');
    expect(classerArticle('9016C HABILLAGE TECHNIQUE BRODIRI').nature).toBe('produit');
    expect(classerArticle('Moteur Somfy RS100 io').categorie).toBe('Volets et motorisations');
    expect(classerArticle('Article inconnu', { familles: ['portail'] }).nature).toBe('produit');
  });
});
