import { describe, it, expect } from 'vitest';
import { rentabilite, indicateurs, calculerJournee, heuresSup, effortCommercial, coutSav, statsCommerciales } from './calculs.js';

const base = { prix_vente_ht: 10000, couts_directs_ht: 5000, cout_mo_prevu: 1000, cout_mo_reel: 1500, cout_sav: 200, heures_reelles: 40, heures_prevues: 26, etape: 'reception', seuil_vert: 35, seuil_orange: 25, quote_part_frais_generaux: 10 };

describe('rentabilité chantier', () => {
  it('calcule coût de revient, marge et taux', () => {
    const r = rentabilite(base);
    expect(r.coutPrev).toBe(6000);
    expect(r.coutReel).toBe(6700);
    expect(r.margeReelle).toBe(3300);
    expect(r.tauxPv).toBe(33);
    expect(r.tauxCout).toBeCloseTo(49.25, 1);
    expect(r.niveau).toBe('orange');
    expect(r.quotePart).toBe(1000);
    expect(r.contribution).toBe(2300);
  });
  it('utilise le prévisionnel tant que le chantier n\'a ni heures ni réception', () => {
    const r = rentabilite({ ...base, etape: 'commande', heures_reelles: 0 });
    expect(r.reel).toBe(false);
    expect(r.marge).toBe(3800); // main-d'œuvre prévue + SAV déjà connu
    expect(r.definitif).toBe(false);
    expect(r.niveau).toBe('vert');
  });
  it('utilise les commandes fournisseurs réelles quand elles existent', () => {
    const r = rentabilite({ ...base, achats_ht: 3000, couts_directs_ht: 5000, achats_commandes_ht: 3500 });
    expect(r.coutReel).toBe(7200);
    expect(r.ecartAchats).toBe(500);
  });
  it('rouge sous le seuil orange', () => {
    expect(rentabilite({ ...base, couts_directs_ht: 8000 }).niveau).toBe('rouge');
  });
});

describe('indicateurs financiers sans double comptage', () => {
  const auj = new Date(2026, 9, 22);
  const chantiers = [
    { id: 'a', etape: 'encaisse', date_signature: '2026-10-05', prix_vente_ht: 10000, couts_directs_ht: 5000, cout_mo_reel: 1000, cout_sav: 0, heures_reelles: 10, date_fin_reelle: '2026-10-15' },
    { id: 'b', etape: 'commande', date_signature: '2026-03-10', prix_vente_ht: 20000, couts_directs_ht: 10000, cout_mo_prevu: 2000 },
    { id: 'c', etape: 'perdu', date_signature: null, prix_vente_ht: 50000 },
    { id: 'd', etape: 'devis', date_signature: null, prix_vente_ht: 8000 },
  ];
  const factures = [{ id: 'f1', chantier_id: 'a', date_facture: '2026-10-16', date_echeance: '2026-10-20', montant_ht: 10000, montant_ttc: 11000, taux_tva: 10 }];
  const encaissements = [{ id: 'e1', facture_id: 'f1', date_encaissement: '2026-10-18', montant_ttc: 5500 }];
  const k = indicateurs({ chantiers, factures, encaissements, parametres: { objectif_ca_annuel: 550000, charges_fixes_mensuelles: 10000 }, aujourdHui: auj });
  it('sépare signé, facturé et encaissé', () => {
    expect(k.caSigneMois).toBe(10000);
    expect(k.caSigneAn).toBe(30000);
    expect(k.caFactureMois).toBe(10000);
    expect(k.caEncMois).toBeCloseTo(5000, 2);
  });
  it('n\'intègre ni devis perdus ni devis non signés', () => {
    expect(k.caSigneAn).toBe(30000);
  });
  it('calcule l\'impayé TTC échu', () => {
    expect(k.impayes).toBe(5500);
  });
  it('objectif et reste à réaliser', () => {
    expect(k.resteARealiser).toBe(520000);
    expect(k.realisation).toBeCloseTo(5.45, 1);
  });
});

describe('pointage', () => {
  const j = (h, m) => new Date(2026, 9, 22, h, m).toISOString();
  it('déduit les pauses', () => {
    const r = calculerJournee([
      { type: 'debut_journee', horodatage: j(7, 30), statut: 'valide' },
      { type: 'debut_pause', horodatage: j(12, 0), statut: 'valide' },
      { type: 'fin_pause', horodatage: j(13, 0), statut: 'valide' },
      { type: 'fin_journee', horodatage: j(16, 30), statut: 'valide' },
    ]);
    expect(r.minutesTravail).toBe(480);
    expect(r.minutesPause).toBe(60);
    expect(r.etat).toBe('termine');
  });
  it('ignore les corrections non validées', () => {
    const r = calculerJournee([
      { type: 'debut_journee', horodatage: j(8, 0), statut: 'valide' },
      { type: 'fin_journee', horodatage: j(17, 0), statut: 'en_attente' },
    ], new Date(2026, 9, 22, 10, 0));
    expect(r.etat).toBe('en_service');
    expect(r.minutesTravail).toBe(120);
  });
  it('heures supplémentaires 35 h / 39 h', () => {
    expect(heuresSup(41 * 60, 35).au_dela_contrat).toBe(6);
    expect(heuresSup(41 * 60, 39).au_dela_contrat).toBe(2);
    expect(heuresSup(41 * 60, 39).au_dela_35).toBe(6);
  });
});

describe('objectifs', () => {
  it('exemple du cahier des charges : 650 000 € visés, 400 000 € signés', () => {
    const e = effortCommercial({ objectif: 650000, caSigne: 400000, aujourdHui: new Date(2026, 9, 22), panierMoyen: 15000, tauxTransformation: 40 });
    expect(e.reste).toBe(250000);
    expect(e.moisRestants).toBe(3);
    expect(e.parMois).toBeCloseTo(83333.33, 1);
    expect(e.devisParMois).toBeCloseTo(13.89, 1);
  });
  it('stats commerciales', () => {
    const s = statsCommerciales([{ etape: 'encaisse', prix_vente_ht: 10000 }, { etape: 'devis', prix_vente_ht: 5000 }, { etape: 'perdu', prix_vente_ht: 1 }, { etape: 'prospect' }]);
    expect(s.panierMoyen).toBe(10000);
    expect(s.tauxTransformation).toBeCloseTo(33.33, 1);
  });
});

describe('SAV', () => {
  it('coût restant pour l\'entreprise', () => {
    const c = coutSav({ heures: 2, cout_horaire: 40, cout_deplacement: 45, cout_pieces: 120, prise_en_charge_fournisseur: 120 });
    expect(c.total).toBe(245);
    expect(c.resteEntreprise).toBe(125);
  });
});

import { tresoreriePrevisionnelle, occurrencesCharge, chargesFixesMensuelles } from './calculs.js';
describe('trésorerie 13 semaines', () => {
  const auj = new Date(2026, 9, 22); // jeudi 22/10/2026 → semaine du lundi 19/10
  it('occurrences des charges', () => {
    expect(occurrencesCharge({ frequence: 'mensuelle', jour_prelevement: 5 }, '2026-10-19', '2027-01-17')).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
    expect(occurrencesCharge({ frequence: 'trimestrielle', jour_prelevement: 10, mois_depart: 1 }, '2026-10-19', '2027-01-17')).toEqual(['2027-01-10']);
  });
  it('charges fixes : le capital d’emprunt n’est pas une charge comptable', () => {
    expect(chargesFixesMensuelles([{ montant: 1000, frequence: 'mensuelle' }, { montant: 1200, frequence: 'annuelle' }, { montant: 800, frequence: 'mensuelle', charge_comptable: false }])).toBe(1100);
  });
  it('solde projeté semaine par semaine', () => {
    const t = tresoreriePrevisionnelle({
      soldeDepart: 10000, aujourdHui: auj,
      factures: [{ id: 'f1', montant_ttc: 11000, date_echeance: '2026-10-10', numero: 'F1' }, { id: 'f2', montant_ttc: 5000, date_echeance: '2026-11-03' }],
      encaissements: [{ facture_id: 'f1', montant_ttc: 1000 }],
      commandes: [{ numero: 'CMD1', montant_ht: 1000, taux_tva: 20, statut: 'commandee', payee: false, date_echeance_paiement: '2026-10-28' }],
      charges: [{ libelle: 'Loyer', montant: 2000, frequence: 'mensuelle', jour_prelevement: 5 }],
      mouvements: [{ libelle: 'TVA', sens: 'sortie', montant: 3000, date_prevue: '2026-10-24' }],
    });
    expect(t).toHaveLength(13);
    expect(t[0].debut).toBe('2026-10-19');
    expect(t[0].entrees).toBe(10000); // facture échue reportée en semaine 1
    expect(t[0].sorties).toBe(3000);
    expect(t[1].sorties).toBe(1200);
    expect(t[2].entrees).toBe(5000);
    expect(t[2].sorties).toBe(2000);
    expect(t[2].solde).toBe(18800);
  });
});

import { argentDossiers, encaisseDuMois, devisEnAttente } from './calculs.js';
describe('argent des dossiers (Revel\'Home)', () => {
  const ch = [
    { id: 'a', etape: 'metrage', date_signature: '2026-11-20', prix_vente_ht: 1000, taux_tva: 10, revelhome: { reglements: [{ type: 'acompte', statut: 'Payé', ttc: 550, paye_le: '2026-11-21' }, { type: 'solde', statut: 'Demandé', ttc: 550 }] } },
    { id: 'b', etape: 'cloture', date_signature: '2026-05-02', prix_vente_ht: 2000, taux_tva: 10, revelhome: { reglements: [{ type: 'solde', statut: 'Payé', ttc: 2200, paye_le: '2026-10-03' }] } },
    { id: 'c', etape: 'pose', date_signature: '2026-09-01', prix_vente_ht: 500, taux_tva: 20 },
  ];
  it('encaissé du mois, reste à encaisser, sans double compte avec les factures', () => {
    const a = argentDossiers({ chantiers: ch, factures: [{ id: 'f', chantier_id: 'c', montant_ttc: 600 }], encaissements: [{ facture_id: 'f', montant_ttc: 100, date_encaissement: '2026-11-05' }] });
    expect(a.resteDossiers).toBeCloseTo(550, 2); // a : 1100 − 550 ; b soldé ; c facturé
    expect(a.resteFactures).toBeCloseTo(500, 2);
    expect(a.demandesEnAttente).toBe(550);
    expect(encaisseDuMois({ chantiers: ch, factures: [{ id: 'f', chantier_id: 'c', montant_ttc: 600 }], encaissements: [{ facture_id: 'f', montant_ttc: 100, date_encaissement: '2026-11-05' }] }, '2026-11')).toBe(650);
  });
  it('devis en attente : récents et dormants', () => {
    const d = devisEnAttente({ demandes: [{ statut: 'devis_envoye', montant_ht: 1000, derniere_activite: '2026-11-20' }, { statut: 'devis_envoye', montant_ht: 500, derniere_activite: '2026-01-10' }, { statut: 'perdue', montant_ht: 9 }], aujourdHui: new Date('2026-11-30') });
    expect(d).toMatchObject({ nb: 1, montant: 1000, nbDormants: 1, montantDormants: 500 });
  });
});

import { urlAppliWaze } from './ouvrirWaze.js';
describe('Waze', () => {
  const web = 'https://waze.com/ul?q=12%20rue%20des%20Pins%2083600%20Fr%C3%A9jus&navigate=yes';
  it('ouvre l’appli sur Android et iPhone, le site sur ordinateur', () => {
    expect(urlAppliWaze(web, 'Mozilla/5.0 (Linux; Android 14)')).toMatch(/^intent:\/\/\?q=12%20rue%20des%20Pins%2083600%20Fr%C3%A9jus&navigate=yes#Intent;scheme=waze;package=com\.waze;S\.browser_fallback_url=https/);
    expect(urlAppliWaze(web, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)')).toBe('waze://?q=12%20rue%20des%20Pins%2083600%20Fr%C3%A9jus&navigate=yes');
    expect(urlAppliWaze(web, 'Mozilla/5.0 (Windows NT 10.0)')).toBeNull();
  });
});

import { joursSecurite } from './calculs.js';
describe('jours de sécurité', () => {
  it('solde ÷ sorties journalières (charges fixes + achats moyens 3 mois)', () => {
    const r = joursSecurite({ solde: 30400, charges: [{ montant: 3040, frequence: 'mensuelle' }], commandes: [{ montant_ht: 0, date_commande: '2026-11-01' }], aujourdHui: new Date('2026-12-01') });
    expect(r.jours).toBe(304);
    expect(joursSecurite({ solde: null }).jours).toBeNull();
  });
});

import { reglementsRhRetenus, cleReglement } from './calculs.js';
describe('règlements Revel’Home retenus', () => {
  const c = { id: 'x', revelhome: { reglements: [{ type: 'acompte', statut: 'Payé', ttc: 2708, paye_le: '2026-10-29' }] } };
  it('déjà saisi à la main : pas compté deux fois', () => {
    expect(reglementsRhRetenus(c, [{ chantier_id: 'x', montant_ttc: 2708 }])).toHaveLength(0);
  });
  it('marqué « pas reçu » : ignoré', () => {
    expect(reglementsRhRetenus({ ...c, reglements_ignores: [cleReglement(c.revelhome.reglements[0])] }, [])).toHaveLength(0);
    expect(reglementsRhRetenus(c, [])).toHaveLength(1);
  });
});
