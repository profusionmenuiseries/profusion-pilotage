import { describe, it, expect } from 'vitest';
import { FAMILLES_METRE, SECTIONS_GROUPE, SECTIONS, sectionsVisibles, controler, controlerMetre, nouvellePosition, checklistDe, cotesPrincipales } from './metreCatalogue.js';

describe('catalogue du métré technique', () => {
  it('41 familles, toutes rattachées à des sections existantes', () => {
    expect(FAMILLES_METRE).toHaveLength(41);
    for (const f of FAMILLES_METRE) {
      expect(SECTIONS_GROUPE[f.groupe], f.k).toBeTruthy();
      for (const s of SECTIONS_GROUPE[f.groupe]) expect(SECTIONS[s], `${f.k}/${s}`).toBeTruthy();
      expect(sectionsVisibles(nouvellePosition([], f.k)).length, f.k).toBeGreaterThan(0);
      expect(checklistDe(f.k).length).toBeLessThanOrEqual(2);
    }
  });
  it('les champs dépendent des choix', () => {
    const p = nouvellePosition([], 'fenetre_pvc');
    const champs = (l) => sectionsVisibles(l).flatMap((s) => s.champs.map((c) => c.k));
    expect(champs(p)).toContain('sens'); // 2 vantaux : sens de l'ouvrant principal
    expect(champs(p)).not.toContain('vantail_principal');
    expect(champs({ ...p, v: { ...p.v, vantaux: '1' } })).toContain('sens');
    expect(champs(p)).not.toContain('sens_coulissement');
    expect(p.v).toMatchObject({ vue: 'interieure', type_cote: 'tableau' });
    const c = nouvellePosition([], 'coulissant');
    expect(champs(c)).toContain('sens_coulissement');
    expect(champs(c)).not.toContain('sens');
    const vr = nouvellePosition([], 'volet_roulant');
    expect(champs(vr)).toContain('marque_moteur'); // radio par défaut → motorisation visible
    vr.v.manoeuvre = 'manuelle';
    expect(champs(vr)).not.toContain('marque_moteur');
    expect(champs({ ...p, v: { ...p.v, type_pose: 'renovation' } })).toContain('epaisseur_dormant');
  });
  it('numérotation P01, P02…', () => {
    const a = nouvellePosition([]); const b = nouvellePosition([a]);
    expect(a.num).toBe('P01'); expect(b.num).toBe('P02');
  });
});

describe('contrôles automatiques', () => {
  it('cotes manquantes = blocage', () => {
    const a = controler(nouvellePosition([], 'fenetre_pvc'));
    expect(a.some((x) => x.niveau === 'blocage' && /Largeur tableau/.test(x.message))).toBe(true);
    expect(a.some((x) => x.niveau === 'blocage' && /Sens de l’ouvrant principal/.test(x.message))).toBe(true);
  });
  it('sens à la française cohérent avec la vue', () => {
    const p = nouvellePosition([], 'fenetre_pvc'); p.v = { ...p.v, vantaux: '1', ouverture_vers: 'interieure', sens: 'poussant_d' };
    expect(controler(p).some((x) => /Sens incohérent/.test(x.message))).toBe(true);
    p.v.sens = 'tirant_d';
    expect(controler(p).some((x) => /Sens incohérent/.test(x.message))).toBe(false);
  });
  it('diagonales, largeurs, coffre, PMR', () => {
    const p = nouvellePosition([], 'porte_fenetre', { photos: ['x'] });
    Object.assign(p.v, { largeur_tableau: '1400', hauteur_tableau: '2150', diagonale_1: '2560', diagonale_2: '2570', largeur_haute: '1400', largeur_basse: '1415', accessibilite_pmr: 'oui', seuil: 'alu' });
    const a = controler(p).map((x) => x.message).join(' | ');
    expect(a).toMatch(/diagonales : 10 mm/);
    expect(a).toMatch(/écartées de 15 mm/);
    expect(a).toMatch(/Seuil non PMR/);
    const vr = nouvellePosition([], 'volet_roulant');
    Object.assign(vr.v, { taille_coffre: '205', reservation_coffre: '180' });
    expect(controler(vr).some((x) => /plus grand que la réservation/.test(x.message))).toBe(true);
  });
  it('dossier : compte les blocages', () => {
    const r = controlerMetre({ lignes: [], entete: {} });
    expect(r.blocages).toBe(1);
  });
  it('cotes principales selon le produit', () => {
    const pg = nouvellePosition([], 'pergola_bio'); Object.assign(pg.v, { largeur: '4000', profondeur: '3500' });
    expect(cotesPrincipales(pg)).toMatchObject({ l: '4000', h: '3500' });
  });
});

describe('pose : rénovation et neuf', () => {
  it('rénovation : ailes de recouvrement et habillages ; neuf : tapées d’isolation', () => {
    const champs = (l) => sectionsVisibles(l).flatMap((s) => s.champs.map((c) => c.k));
    const p = nouvellePosition([], 'fenetre_pvc');
    p.v.type_pose = 'renovation';
    expect(champs(p)).toEqual(expect.arrayContaining(['ailes_recouvrement', 'habillage_ext']));
    expect(champs(p)).not.toContain('epaisseur_tapees');
    expect(controler(p).some((a) => a.niveau === 'blocage' && /Ailes de recouvrement/.test(a.message))).toBe(true);
    p.v.type_pose = 'neuf';
    expect(champs(p)).toContain('epaisseur_tapees');
    expect(champs(p)).not.toContain('ailes_recouvrement');
    p.v.epaisseur_tapees = 'autre';
    expect(champs(p)).toContain('tapees_autre');
  });
});
