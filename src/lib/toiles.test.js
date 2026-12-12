import { describe, it, expect } from 'vitest';
import { applicationDe, compatible, libelleToile } from './toiles.js';
import { lireLignesCatalogue, motifDepuis } from '../pages/CatalogueToiles.jsx';

describe('catalogue de toiles', () => {
  it('application selon le produit métré', () => {
    expect(applicationDe('store_coffre')).toBe('store_coffre');
    expect(applicationDe('store_banne', { type_banne: 'veranda' })).toBe('store_veranda');
    expect(applicationDe('store_zip')).toBe('store_vertical');
    expect(applicationDe('pergola_toile')).toBe('pergola');
    expect(applicationDe('toile_remplacement', { produit_support: 'store_coffre' })).toBe('store_coffre');
  });
  it('compatibilité : non renseignée = proposée partout', () => {
    expect(compatible({ applications: [] }, 'pergola')).toBe(true);
    expect(compatible({ applications: ['store_vertical'] }, 'pergola')).toBe(false);
    expect(compatible({ applications: ['store_vertical'] }, 'store_vertical')).toBe(true);
  });
  it('libellé de commande', () => {
    expect(libelleToile({ marque: 'Dickson', collection: 'Orchestra', nom: 'Aloé Link', reference: 'U793' })).toBe('Dickson Orchestra – Aloé Link – U793');
  });
  it('import d’un fichier fournisseur', () => {
    const l = lireLignesCatalogue([
      { Collection: 'Orchestra', 'Référence': 'ORC U793 120', 'Désignation': 'Aloé Link', Motif: 'Link', Laize: '120 cm', Statut: 'Disponible' },
      { Collection: 'Orchestra', 'Référence': '7133', 'Désignation': 'Naturel', Motif: 'Uni', Statut: 'Arrêté' },
      { Collection: '', 'Référence': 'X', 'Désignation': 'sans collection' },
    ]);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ marque: 'Dickson', collection: 'Orchestra', reference: 'U793', nom: 'Aloé Link', motif: 'link', actif: true });
    expect(l[1]).toMatchObject({ reference: '7133', motif: 'unis', actif: false });
    expect(motifDepuis('Rayures fantaisie')).toBe('rayures_fantaisie');
  });
});
