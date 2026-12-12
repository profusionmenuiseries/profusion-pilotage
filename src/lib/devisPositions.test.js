import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { extrairePositionsDevis } from './devisPositions.js';

const prodevis = readFileSync(new URL('./fixtures/devis-prodevis-ocr.txt', import.meta.url), 'utf8');

describe('Reprise des positions du devis', () => {
  it('trouve les positions ProDevis avec cotes, coloris, sens et pose', () => {
    const { positions } = extrairePositionsDevis(prodevis);
    expect(positions).toHaveLength(2);
    const [a, b] = positions;
    expect(a).toMatchObject({ famille: 'coulissant', quantite: 1, designation: 'Coulissant 2 vantaux 2 rails' });
    expect(a.v).toMatchObject({ largeur_tableau: '3400', hauteur_tableau: '2200', vantaux: '2', rails: '2', vantail_principal: 'd', sens_coulissement: 'central', vue: 'interieure', coloris_ext: 'RAL 9016 Blanc signalisation', position_pose: 'applique_int', type_cote: 'tableau', materiau: 'Aluminium' });
    expect(b.v).toMatchObject({ largeur_tableau: '1700', hauteur_tableau: '1400', type_pose: 'renovation' });
    expect(a.extrait).toContain('Fermeture 3 points');
    expect(a.extrait).not.toMatch(/Version de la biblioth/);
  });
  it('lit quantité, porte, sens tirant, cotes fabrication et fournisseur', () => {
    const t = `Désignation Qté PuHT TotalHT TVA
Porte d'entrée aluminium LAKAL 1 vantail T 2 3570,55 7141,10 3
Larg 1000 mm x Haut 2150 mm
- Couleur intérieure : RAL 9016 Blanc
- Couleur extérieure : RAL 7016 Gris anthracite
- Pose en tunnel
- Dimensions fabrication
- Droite tirant (vue intérieure)
Dont éco-contribution REP PMCB : 5,57€ HT
Volet roulant rénovation motorisé SOMFY io 1 640,00 640,00 3
Larg 1200 mm x Haut 1350 mm
Total HT : 7781,10 €`;
    const { positions, fournisseur } = extrairePositionsDevis(t);
    expect(fournisseur).toBe('LAKAL');
    expect(positions).toHaveLength(2);
    expect(positions[0]).toMatchObject({ famille: 'porte_entree', quantite: 2 });
    expect(positions[0].v).toMatchObject({ sens: 'tirant_d', position_pose: 'tunnel', type_cote: 'dos_dormant', bicolore: 'bi', coloris_int: 'RAL 9016 Blanc signalisation', coloris_ext: 'RAL 7016 Gris anthracite', fournisseur: 'LAKAL' });
    expect(positions[1]).toMatchObject({ famille: 'volet_roulant' });
    expect(positions[1].v).toMatchObject({ marque_moteur: 'SOMFY', manoeuvre: 'radio' });
  });
  it('devis sans cotes : une position par ligne de produit chiffrée', () => {
    const { positions } = extrairePositionsDevis('Pergola bioclimatique 4 x 3 m 1 14 900,00 14 900,00');
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({ famille: 'pergola_bio' });
    expect(positions[0].v).toMatchObject({ largeur: '4000', profondeur: '3000' });
  });
});
