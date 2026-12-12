import { describe, it, expect } from 'vitest';
import { tableauRentabilite, impotSocietes, consolider } from './resultat.js';
import f from './resultat.fixture.json';

// Valeurs de contrôle du classeur « LMS Tableau de bord rentabilité 2026 » (agence de Fréjus)
const hyp = { taux_marge: 0.46, interets_annuels: 0, deficit_reportable: 251301 };
const t = tableauRentabilite(f.lignes, hyp, f.bilan);
const proche = (a, b, tol = 0.01) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('tableau de rentabilité (classeur Fréjus 2026)', () => {
  it('CA, production et marge', () => {
    expect(t.caPrevuDefaut).toBe(104387);
    proche(t.cumul.ca, 1252647);
    proche(t.aDate.ca, 1043873);
    proche(t.cumul.marge, 576217.62);
    proche(t.cumul.tauxMarge, 0.46, 1e-9);
  });
  it('marge sur coûts variables, structure, EBE et résultats', () => {
    proche(t.cumul.mcv, 533709.685553339, 1e-6);
    proche(t.cumul.totalStructure, 477809, 1e-6);
    proche(t.cumul.ebe, 55900.685553339, 1e-6);
    proche(t.cumul.rex, 44666.685553339, 1e-6);
    proche(t.cumul.net, 44666.685553339, 1e-6);
    proche(t.aDate.net, 42722.4617710501, 1e-6);
    proche(t.mois[0].net, -1653.98781034549, 1e-6);
    proche(t.mois[11].netCumule, 44666.685553339, 1e-6);
  });
  it('comparaison avec le bilan 2025', () => {
    proche(t.reference.ca, 1251683); proche(t.reference.production, 1019954); proche(t.reference.marge, 365660);
    proche(t.reference.totalStructure, 528975); proche(t.reference.ebe, -184772); proche(t.reference.rex, -207058);
    proche(t.reference.rcai, -260852); proche(t.reference.net, -262224);
  });
  it('point mort et leviers', () => {
    proche(t.seuil.annuel, 1147811.74747817, 1e-5);
    proche(t.seuil.mensuel, 95650.9789565138, 1e-6);
    proche(t.seuil.margeSecurite, 104835.252521835, 1e-5);
    proche(t.seuil.margeNecessaire, 0.424342160598046, 1e-9);
    proche(t.seuil.pointDeMarge, 12526.47);
    proche(t.seuil.sensibilite(0.3, 1000000), -222977.487885782, 1e-5);
    proche(t.seuil.sensibilite(0.5, 1800000), 349874.921805593, 1e-5);
  });
  it('impôt après déficit reportable', () => {
    expect(impotSocietes(44666, hyp)).toBe(0);
    proche(impotSocietes(100000, { ...hyp, deficit_reportable: 0, plafond_is: 42500, is_reduit: 0.15, is_normal: 0.25 }), 42500 * 0.15 + 57500 * 0.25);
  });
  it('consolide plusieurs agences', () => {
    const c = consolider([t, t]);
    proche(c.cumul.ca, 2 * 1252647);
    proche(c.seuil.annuel, 2 * 1147811.74747817, 1e-4);
  });
});
