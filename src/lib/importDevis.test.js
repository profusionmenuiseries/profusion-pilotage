import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { detecterColonnes, lignesVersDevis, nombreFr, dateIso, etapeDepuisStatut, analyserTextePdf } from './importDevis.js';

describe('import de devis', () => {
  it('nombres et dates français', () => {
    expect(nombreFr('12 345,67 €')).toBe(12345.67);
    expect(nombreFr('1.234,50')).toBe(1234.5);
    expect(nombreFr(980)).toBe(980);
    expect(dateIso('05/10/2026')).toBe('2026-10-05');
    expect(dateIso(46300)).toBe('2026-10-05');
  });
  it('statuts', () => {
    expect(etapeDepuisStatut('Accepté')).toBe('devis_signe');
    expect(etapeDepuisStatut('Refusé')).toBe('perdu');
    expect(etapeDepuisStatut('En attente')).toBe('devis');
  });
  it('détecte les colonnes d’un export type', () => {
    const lignes = [
      ['Liste des devis', null, null],
      ['N° devis', 'Date', 'Client', 'Téléphone', 'Ville', 'Objet', 'Total HT', 'Total TTC', 'Etat', 'Commercial'],
      ['DV-0001', '05/10/2026', 'MARTIN Jean', '06 00 00 00 01', 'Fréjus', '6 fenêtres PVC', '12 000,00', '13 200,00', 'Accepté', 'Xavier'],
      ['DV-0002', '06/10/2026', 'DURAND', '', 'Saint-Raphaël', 'Store banne', '3 500', '4 200', 'En attente', ''],
    ];
    const col = detecterColonnes(lignes);
    expect(col.iEntete).toBe(1);
    expect(col.map.ref).toBe(0);
    expect(col.map.ht).toBe(6);
    expect(col.map.ttc).toBe(7);
    const d = lignesVersDevis(lignes, col);
    expect(d).toHaveLength(2);
    expect(d[0]).toMatchObject({ ref: 'DV-0001', nom: 'MARTIN', prenom: 'Jean', ht: 12000, tva: 10, etape: 'devis_signe', date: '2026-10-05' });
    expect(d[1].tva).toBe(20);
  });
  it('lit un PDF de devis', () => {
    const r = analyserTextePdf('DEVIS N° DV-2026-0142 Date : 12/10/2026 ... Total HT 8 450,00 € TVA 10 % Total TTC 9 295,00 €');
    expect(r).toEqual({ ref: 'DV-2026-0142', ht: 8450, ttc: 9295, date: '2026-10-12' });
  });
});

import { familleDepuisTexte, etapeApresImport, cleTel } from './importDevis.js';
describe('rapprochements', () => {
  it('familles', () => {
    expect(familleDepuisTexte('4 volets roulants motorisés')).toBe('volets_roulants');
    expect(familleDepuisTexte('Pergola bioclimatique')).toBe('pergola');
    expect(familleDepuisTexte('6 fenêtres PVC')).toBe('menuiserie_pvc');
  });
  it('ne fait pas reculer un chantier', () => {
    expect(etapeApresImport('pose', 'devis_signe')).toBe('pose');
    expect(etapeApresImport('devis', 'devis_signe')).toBe('devis_signe');
    expect(etapeApresImport('metrage', 'perdu')).toBe('metrage');
  });
  it('téléphones', () => { expect(cleTel('+33 6 12 34 56 78')).toBe(cleTel('06.12.34.56.78')); });
});

import { analyserClientPdf } from './importDevis.js';
describe('fiche client depuis un PDF', () => {
  it('lit le bloc destinataire', () => {
    const texte = ['LES MENUISERIES DU SOLEIL', '120 rue de l’Atelier', '83600 Fréjus', 'Tél. 07 81 31 75 28', 'SIRET 123 456 789 00012',
      'DEVIS N° D2026-101', 'Date : 03/10/2026', 'Monsieur Paul EXEMPLE', '12 avenue des Pins', 'Résidence Les Oliviers', '83700 Saint-Raphaël',
      'Tél : 06 01 02 03 04', 'paul.exemple@mail.fr', 'Objet : Remplacement de 5 volets roulants', 'Total HT 6 200,00 €'].join('\n');
    expect(analyserClientPdf(texte, { exclure: ['07 81 31 75 28'] })).toEqual({
      civilite: 'M.', nom: 'EXEMPLE', prenom: 'Paul', societe: null, adresse: '12 avenue des Pins, Résidence Les Oliviers',
      code_postal: '83700', ville: 'Saint-Raphaël', telephone: '06 01 02 03 04', email: 'paul.exemple@mail.fr', objet: 'Remplacement de 5 volets roulants',
    });
  });
  it('couple et mention Client', () => {
    const r = analyserClientPdf('Client : M. et Mme DURAND Jean\n4 chemin du Lac 83520 Roquebrune-sur-Argens');
    expect(r).toMatchObject({ civilite: 'M. et Mme', nom: 'DURAND', prenom: 'Jean', adresse: '4 chemin du Lac', code_postal: '83520', ville: 'Roquebrune-sur-Argens' });
  });
});

import { decouperNom } from './importDevis.js';
it('découpe nom / prénom / civilité', () => {
  expect(decouperNom('Mme LAMBERT Julie')).toEqual({ civilite: 'Mme', nom: 'LAMBERT', prenom: 'Julie' });
  expect(decouperNom('Durand', 'Paul', 'Monsieur')).toEqual({ civilite: 'M.', nom: 'Durand', prenom: 'Paul' });
});

describe('devis ProDevis imprimé en image (texte reconnu par OCR)', () => {
  const t = readFileSync(new URL('./fixtures/devis-prodevis-ocr.txt', import.meta.url), 'utf8');
  it('numéro, date et totaux du pied de devis', () => {
    const r = analyserTextePdf(t);
    expect(r.ref).toBe('062607938');
    expect(r.date).toBe('2026-06-29');
    expect(r.ht).toBe(11014.12);
    expect(r.ttc).toBe(11619.9);
  });
  it('client lu dans « Adresse du chantier »', () => {
    const c = analyserClientPdf(t, { exclure: ['04 94 40 01 24'] });
    expect(c.societe).toBe('SARL EXEMPLE BATIMENT');
    expect(c.nom).toBe('EXEMPLE BATIMENT');
    expect(c.adresse).toBe('12 avenue des Pins');
    expect(c.code_postal).toBe('83700');
    expect(c.ville).toBe('ST RAPHAEL');
    expect(c.telephone).toBe('06 11 22 33 44');
    expect(c.objet).toBe('Coulissant ALU gamme C70 EXCELLENCE');
  });
});

describe('devis ProDevis : coordonnées de l’entreprise écartées', () => {
  it('ni le téléphone de Fréjus ni l’e-mail de l’entreprise ne deviennent ceux du client', () => {
    const t = 'DEVIS N° 1\nSARL EXEMPLE BATIMENT\n, Tél: Fréjus 0494400124 ; 12 avenue des Pins\nE-mail : contact@lesmenuiseriesdusoleil.fr\n83700 ST RAPHAEL\nAdresse du chantier : SARL EXEMPLE BATIMENT - 12 avenue des Pins - - 83700 ST RAPHAEL\n';
    const c = analyserClientPdf(t);
    expect(c.telephone).toBe(null);
    expect(c.email).toBe(null);
    expect(c.ville).toBe('ST RAPHAEL');
  });
});

describe('encadré ProDevis (devis imprimé en image)', () => {
  it('téléphone groupé 2-4-4, code client et contact', async () => {
    const { analyserClientPdf, contactDevis } = await import('./importDevis.js');
    const t = ['a ———— DEVIS N° 112600001', 'Date : 03/11/2026', 'ES Code client : DIV12345678901', 'Tél.: /06 1234 5678', 'LES MENUISERIES DU SOLEIL =',
      'Su Monsieur Paul EXEMPLE', 'bel Tél. : Fréjus 04 94 40 01 24 12 rue des Essais', 'E-mail : contact@lesmenuiseriesdusoleil.fr', '83120 STE MAXIME',
      'Votre contact : Dupont Marie', 'Adresse du chantier : Monsieur Paul EXEMPLE - 12 rue des Essais - - 83120 STE MAXIME'].join('\n');
    const c = analyserClientPdf(t);
    expect(c).toMatchObject({ telephone: '06 12 34 56 78', code_client: 'DIV12345678901', nom: 'EXEMPLE', prenom: 'Paul', code_postal: '83120', email: null });
    expect(contactDevis(t, [{ id: 'a', nom: 'Martin', prenom: 'Luc' }, { id: 'b', nom: 'Dupont', prenom: 'Marie' }]).id).toBe('b');
  });
});
