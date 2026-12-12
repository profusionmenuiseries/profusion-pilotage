// Tableau de bord de rentabilité (reprend le classeur « LMS Tableau de bord rentabilité 2026 »)
// Une agence = un compte de résultat : hypothèses, suivi mensuel (réalisé / prévision), bilan N-1, seuil de rentabilité.

export const MOIS_NOMS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

/** Charges de structure : clé, libellé, valeur par défaut (1/12 du bilan N-1), lignes du bilan pour la comparaison */
export const STRUCTURE = [
  ['masse_salariale', 'Masse salariale (salaires + charges)', ['salaires', 'charges_sociales']],
  ['loyer', 'Loyer', ['loyer']],
  ['charges_locaux', 'Charges des locaux (énergie, assurance, TEOM)', ['charges_locaux']],
  ['vehicules', 'Véhicules (leasing, carburant, entretien, assurance, TVS)', ['vehicules']],
  ['location_materiel', 'Location matériel', ['location_materiel']],
  ['informatique', 'Informatique, logiciels, télécom, bureau', ['informatique']],
  ['publicite', 'Publicité et marketing', ['publicite']],
  ['honoraires', 'Honoraires (expert-comptable, juridique)', ['honoraires']],
  ['deplacements', 'Déplacements, missions, réceptions', ['deplacements']],
  ['cotisations', 'Cotisations et redevance Profusion', ['cotisations']],
  ['frais_bancaires', 'Frais bancaires', ['frais_bancaires']],
  ['impots_taxes', 'Impôts et taxes (CFE, formation…)', ['impots_taxes']],
  // Les pénalités 2025 ne sont pas reconduites dans la prévision, mais comptent dans la comparaison
  ['autres_charges', 'Autres charges de gestion, pénalités', ['autres_charges'], ['autres_charges', 'penalites']],
];
/** Postes saisis au mois (en plus des charges de structure) */
export const SAISIES = ['realise', 'ca', 'ca_prevu', 'variation_encours', 'achats_reels', 'sous_traitance', 'autres_produits', 'dotations', 'exceptionnel', 'echeance_plan', 'autres_remboursements'];

export const HYP_DEFAUT = { taux_marge: 0.46, frais_variables: null, ca_prevu: null, interets_annuels: 0, deficit_reportable: 0, is_reduit: 0.15, plafond_is: 42500, is_normal: 0.25, treso_depart: null };

const n = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const somme = (l) => l.reduce((s, x) => s + (Number(x) || 0), 0);

/** Impôt sur les sociétés après imputation du déficit reportable */
export function impotSocietes(benefice, h = HYP_DEFAUT) {
  const base = (Number(benefice) || 0) - (Number(h.deficit_reportable) || 0);
  if (base <= 0) return 0;
  return Math.min(base, h.plafond_is) * h.is_reduit + Math.max(0, base - h.plafond_is) * h.is_normal;
}

/**
 * lignes : [{ poste, mois, montant }] de l'année ; hyp : hypothèses ; bilan : { n: {...}, n1: {...} } (exercice précédent)
 * Renvoie les 12 mois, le cumul (réalisé + prévu), le réalisé à date, la comparaison N-1, le seuil et la trésorerie.
 */
export function tableauRentabilite(lignes, hypIn = {}, bilan = null) {
  const h = { ...HYP_DEFAUT, ...Object.fromEntries(Object.entries(hypIn || {}).filter(([, v]) => v !== null && v !== undefined && v !== '')) };
  const b = bilan?.n || {};
  const val = (poste, m) => { const l = lignes.find((x) => x.poste === poste && Number(x.mois) === m); return l ? n(l.montant) : null; };
  const realise = (m) => val('realise', m) === 1;
  // Frais variables (transport, fournitures) en % du CA : hypothèse, sinon calculés sur le bilan N-1
  const fv = n(h.frais_variables) ?? (b.ca_facture ? ((b.transport || 0) + (b.fournitures || 0)) / b.ca_facture : 0);
  // CA prévisionnel par défaut = moyenne des mois réalisés (arrondie)
  const caRealises = [];
  for (let m = 1; m <= 12; m++) if (realise(m) && val('ca', m) !== null) caRealises.push(val('ca', m));
  const caPrevuDefaut = n(h.ca_prevu) ?? (caRealises.length ? Math.round(somme(caRealises) / caRealises.length) : 0);
  const defautStructure = (cles) => (bilan ? somme(cles.map((c) => b[c])) / 12 : 0);

  const mois = [];
  for (let m = 1; m <= 12; m++) {
    const r = realise(m);
    const ca = r ? (val('ca', m) || 0) : (val('ca_prevu', m) ?? caPrevuDefaut);
    const production = ca + (val('variation_encours', m) || 0);
    const achats = val('achats_reels', m) ?? production * (1 - h.taux_marge);
    const marge = production - achats;
    const sousTraitance = val('sous_traitance', m) || 0;
    const transport = ca * fv;
    const mcv = marge - sousTraitance - transport;
    const structure = Object.fromEntries(STRUCTURE.map(([k, , cles]) => [k, val(k, m) ?? defautStructure(cles)]));
    const totalStructure = somme(Object.values(structure));
    const autresProduits = val('autres_produits', m) || 0;
    const ebe = mcv - totalStructure + autresProduits;
    const dotations = val('dotations', m) ?? (bilan ? (b.dotations || 0) / 12 : 0);
    const rex = ebe - dotations;
    const interets = (Number(h.interets_annuels) || 0) / 12;
    const rcai = rex - interets;
    const exceptionnel = val('exceptionnel', m) || 0;
    const net = rcai + exceptionnel;
    const caf = net + dotations;
    const echeancePlan = val('echeance_plan', m) || 0;
    const autresRemb = val('autres_remboursements', m) || 0;
    mois.push({ m, nom: MOIS_NOMS[m - 1], realise: r, caSaisi: val('ca', m), caPrevuSaisi: val('ca_prevu', m), ca, production, achats, marge, tauxMarge: production ? marge / production : 0, sousTraitance, transport, mcv, tauxMcv: ca ? mcv / ca : 0, structure, totalStructure, autresProduits, ebe, dotations, rex, interets, rcai, exceptionnel, net, caf, echeancePlan, autresRemb, tresoGeneree: caf - echeancePlan - autresRemb });
  }
  let cumulNet = 0, treso = Number(h.treso_depart) || 0;
  mois.forEach((x) => { cumulNet += x.net; x.netCumule = cumulNet; treso += x.tresoGeneree; x.tresoCumulee = treso; });

  const agreger = (liste) => {
    const t = {};
    for (const k of ['ca', 'production', 'achats', 'marge', 'sousTraitance', 'transport', 'mcv', 'totalStructure', 'autresProduits', 'ebe', 'dotations', 'rex', 'interets', 'rcai', 'exceptionnel', 'caf', 'echeancePlan', 'autresRemb', 'tresoGeneree']) t[k] = somme(liste.map((x) => x[k]));
    t.structure = Object.fromEntries(STRUCTURE.map(([k]) => [k, somme(liste.map((x) => x.structure[k]))]));
    t.tauxMarge = t.production ? t.marge / t.production : 0;
    t.tauxMcv = t.ca ? t.mcv / t.ca : 0;
    return t;
  };
  const cumul = agreger(mois);
  cumul.impot = impotSocietes(cumul.rcai + cumul.exceptionnel, h);
  cumul.net = somme(mois.map((x) => x.net)) - cumul.impot;
  const aDate = agreger(mois.filter((x) => x.realise));
  aDate.net = somme(mois.filter((x) => x.realise).map((x) => x.net));

  // Exercice précédent reclassé comme le suivi (pour la colonne de comparaison)
  let reference = null;
  if (bilan) {
    const production = (b.ca_facture || 0) + (b.variation_encours || 0);
    const marge = production - (b.achats || 0);
    const transport = (b.transport || 0) + (b.fournitures || 0);
    const mcv = marge - (b.sous_traitance || 0) - transport;
    const structure = Object.fromEntries(STRUCTURE.map(([k, , cles, ref]) => [k, somme((ref || cles).map((c) => b[c]))]));
    const totalStructure = somme(Object.values(structure));
    const ebe = mcv - totalStructure + (b.autres_produits || 0);
    const dotations = (b.dotations || 0) + (b.depreciation_clients || 0);
    const rex = ebe - dotations;
    const interets = (b.interets || 0) + (b.depreciation_cc || 0);
    const rcai = rex - interets;
    reference = { ca: b.ca_facture || 0, variationEncours: b.variation_encours || 0, production, achats: b.achats || 0, marge, tauxMarge: production ? marge / production : 0, sousTraitance: b.sous_traitance || 0, transport, mcv, tauxMcv: b.ca_facture ? mcv / b.ca_facture : 0, structure, totalStructure, autresProduits: b.autres_produits || 0, ebe, dotations, rex, interets, rcai, exceptionnel: b.exceptionnel || 0, impot: b.impot || 0, net: rcai + (b.exceptionnel || 0) - (b.impot || 0) };
  }

  // Point mort et leviers
  const fixes = cumul.totalStructure + cumul.dotations + cumul.interets - cumul.autresProduits;
  const partVariable = cumul.ca ? (cumul.achats + cumul.sousTraitance + cumul.transport) / cumul.ca : 0;
  const partVariableHorsAchats = cumul.ca ? (cumul.sousTraitance + cumul.transport) / cumul.ca : 0;
  const seuilAnnuel = 1 - partVariable > 0 ? fixes / (1 - partVariable) : 0;
  const seuil = {
    fixes, partVariable, tauxMcv: 1 - partVariable, annuel: seuilAnnuel, mensuel: seuilAnnuel / 12,
    margeSecurite: cumul.ca - seuilAnnuel, indice: cumul.ca ? (cumul.ca - seuilAnnuel) / cumul.ca : 0,
    margeNecessaire: cumul.ca ? fixes / cumul.ca + partVariableHorsAchats : 0, pointDeMarge: cumul.ca * 0.01,
    sensibilite: (taux, ca) => ca * (taux - partVariableHorsAchats) - fixes,
  };
  return { mois, cumul, aDate, reference, seuil, hyp: h, fraisVariables: fv, caPrevuDefaut, moisRealises: mois.filter((x) => x.realise).length };
}

/** Additionne plusieurs agences (vue société / groupe, en lecture) */
export function consolider(tableaux) {
  if (!tableaux.length) return null;
  const add = (objs) => {
    const r = {};
    for (const k of Object.keys(objs[0])) {
      if (typeof objs[0][k] === 'number') r[k] = somme(objs.map((o) => o[k]));
      else if (objs[0][k] && typeof objs[0][k] === 'object' && !Array.isArray(objs[0][k])) r[k] = add(objs.map((o) => o[k]));
    }
    return r;
  };
  const mois = tableaux[0].mois.map((_, i) => ({ ...add(tableaux.map((t) => t.mois[i])), m: i + 1, nom: MOIS_NOMS[i], realise: tableaux.every((t) => t.mois[i].realise) }));
  mois.forEach((x) => { x.tauxMarge = x.production ? x.marge / x.production : 0; x.tauxMcv = x.ca ? x.mcv / x.ca : 0; });
  const cumul = add(tableaux.map((t) => t.cumul)); cumul.tauxMarge = cumul.production ? cumul.marge / cumul.production : 0; cumul.tauxMcv = cumul.ca ? cumul.mcv / cumul.ca : 0;
  const aDate = add(tableaux.map((t) => t.aDate)); aDate.tauxMarge = aDate.production ? aDate.marge / aDate.production : 0; aDate.tauxMcv = aDate.ca ? aDate.mcv / aDate.ca : 0;
  const refs = tableaux.map((t) => t.reference).filter(Boolean);
  const reference = refs.length ? add(refs) : null;
  if (reference) { reference.tauxMarge = reference.production ? reference.marge / reference.production : 0; reference.tauxMcv = reference.ca ? reference.mcv / reference.ca : 0; }
  const fixes = cumul.totalStructure + cumul.dotations + cumul.interets - cumul.autresProduits;
  const pv = cumul.ca ? (cumul.achats + cumul.sousTraitance + cumul.transport) / cumul.ca : 0;
  const pvh = cumul.ca ? (cumul.sousTraitance + cumul.transport) / cumul.ca : 0;
  const annuel = 1 - pv > 0 ? fixes / (1 - pv) : 0;
  const seuil = { fixes, partVariable: pv, tauxMcv: 1 - pv, annuel, mensuel: annuel / 12, margeSecurite: cumul.ca - annuel, indice: cumul.ca ? (cumul.ca - annuel) / cumul.ca : 0, margeNecessaire: cumul.ca ? fixes / cumul.ca + pvh : 0, pointDeMarge: cumul.ca * 0.01, sensibilite: (taux, ca) => ca * (taux - pvh) - fixes };
  return { mois, cumul, aDate, reference, seuil, consolide: true, moisRealises: Math.min(...tableaux.map((t) => t.moisRealises)) };
}
