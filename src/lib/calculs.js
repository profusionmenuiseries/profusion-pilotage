// Calculs métier LMS PILOTAGE — fonctions pures, testées (src/lib/calculs.test.js)
import { ETAPES_SIGNEES } from './constantes.js';

const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Rentabilité d'un chantier à partir d'une ligne de la vue v_rentabilite.
 * Coût de revient direct = achats + sous-traitance + main-d'œuvre + frais directs (+ SAV en réel).
 * Marge brute = prix de vente HT − coût de revient direct.
 * Taux de marge brute (sur prix de vente, = taux de marque) = marge / PV HT × 100.
 * Taux de marge sur coût = marge / coût de revient × 100.
 */
export function rentabilite(c, seuils = {}) {
  const pv = n(c.prix_vente_ht);
  const directs = n(c.couts_directs_ht);
  const coutPrev = directs + n(c.cout_mo_prevu);
  const aDuReel = n(c.heures_reelles) > 0 || ['reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape);
  // Achats réels : montant des commandes fournisseurs passées, sinon achats prévus au devis
  const achatsReels = c.achats_commandes_ht !== null && c.achats_commandes_ht !== undefined ? n(c.achats_commandes_ht) : n(c.achats_ht);
  const coutReel = directs - n(c.achats_ht) + achatsReels + n(c.cout_mo_reel) + n(c.cout_sav);
  const margePrev = pv - coutPrev;
  const margeReelle = pv - coutReel;
  // Une seule marge : pour chaque poste, le meilleur chiffre connu (réel s'il existe, sinon estimé)
  const poseFaite = ['pose', 'reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape);
  const achatsConnus = n(c.nb_commandes) > 0 || (c.achats_commandes_ht !== null && c.achats_commandes_ht !== undefined && n(c.achats_commandes_ht) > 0);
  const achats = achatsConnus ? achatsReels : n(c.achats_ht);
  const moReelle = n(c.heures_reelles) > 0 ? n(c.cout_mo_reel) : 0;
  const mo = poseFaite ? (n(c.heures_reelles) > 0 ? moReelle : n(c.cout_mo_prevu)) : Math.max(moReelle, n(c.cout_mo_prevu));
  const moConnue = poseFaite && n(c.heures_reelles) > 0;
  const cout = directs - n(c.achats_ht) + achats + mo + n(c.cout_sav);
  const marge = pv - cout;
  const definitif = achatsConnus && moConnue;
  // Dérapages par rapport au devis (plus de 10 %)
  const alertes = [];
  if (achatsConnus && n(c.achats_ht) > 0 && achatsReels > n(c.achats_ht) * 1.1) alertes.push(`Achats plus chers que prévu au devis : ${r2(achatsReels - n(c.achats_ht))} € de plus (+${Math.round((achatsReels / n(c.achats_ht) - 1) * 100)} %)`);
  if (n(c.heures_prevues) > 0 && n(c.heures_reelles) > n(c.heures_prevues) * 1.1) alertes.push(`Pose plus longue que prévu : ${r2(n(c.heures_reelles) - n(c.heures_prevues))} h de plus (+${Math.round((n(c.heures_reelles) / n(c.heures_prevues) - 1) * 100)} %)`);
  const tauxPv = pv > 0 ? (marge / pv) * 100 : null;
  const tauxCout = cout > 0 ? (marge / cout) * 100 : null;
  const quotePart = pv * n(c.quote_part_frais_generaux ?? seuils.quote_part_frais_generaux) / 100;
  const vert = n(c.seuil_vert ?? seuils.seuil_vert ?? 35), orange = n(c.seuil_orange ?? seuils.seuil_orange ?? 25);
  const niveau = tauxPv === null ? 'neutre' : tauxPv >= vert ? 'vert' : tauxPv >= orange ? 'orange' : 'rouge';
  return {
    pv, coutPrev: r2(coutPrev), coutReel: r2(coutReel), margePrev: r2(margePrev), margeReelle: r2(margeReelle),
    marge: r2(marge), cout: r2(cout), reel: aDuReel, definitif, alertes,
    lignes: { achats: r2(achats), achatsConnus, mo: r2(mo), moConnue, sav: r2(n(c.cout_sav)) },
    tauxMargePrev: pv > 0 ? r2((margePrev / pv) * 100) : null,
    tauxMargeReel: pv > 0 ? r2((margeReelle / pv) * 100) : null,
    tauxPv: tauxPv === null ? null : r2(tauxPv), tauxCout: tauxCout === null ? null : r2(tauxCout),
    quotePart: r2(quotePart), contribution: r2(marge - quotePart),
    ecartHeures: r2(n(c.heures_reelles) - n(c.heures_prevues)),
    achatsReels: r2(achatsReels), ecartAchats: r2(achatsReels - n(c.achats_ht)),
    niveau,
  };
}

/** Montant HT correspondant à un encaissement TTC, au prorata de la TVA de la facture (ou du dossier). */
export const encaisseHt = (e, facture) => n(e.montant_ttc) / (1 + n(facture?.taux_tva ?? e.taux_tva ?? 10) / 100);

const ETAPES_SOLDEES = ['encaisse', 'cloture'];

/**
 * Argent des dossiers. Deux sources, jamais additionnées sur un même dossier :
 *  - dossier facturé dans LMS : ses factures et encaissements font foi ;
 *  - sinon, les règlements Revel'Home du dossier (acomptes / solde « Payé » avec leur date, demandes en attente).
 * Reste à encaisser d'un dossier signé non soldé = TTC signé − déjà payé.
 */
/** Clé d'un règlement Revel'Home (pour le marquer « non reçu ») */
export const cleReglement = (r) => `${r.type || ''}|${n(r.ttc)}|${r.paye_le || ''}`;

/**
 * Règlements Revel'Home d'un dossier réellement retenus comme payés :
 * - jamais ceux marqués « non reçu » à la main (chantiers.reglements_ignores) ;
 * - jamais ceux déjà saisis à la main dans LMS (même montant à 1 € près) : pas de double compte.
 */
export function reglementsRhRetenus(c, paiementsRecus = []) {
  const ignores = new Set(c.reglements_ignores || []);
  const saisis = paiementsRecus.filter((p) => p.chantier_id === c.id).map((p) => n(p.montant_ttc));
  return (c.revelhome?.reglements || []).filter((r) => /Pay/i.test(r.statut || '') && n(r.ttc) > 0 && !ignores.has(cleReglement(r)))
    .filter((r) => { const i = saisis.findIndex((m) => Math.abs(m - n(r.ttc)) <= 1); if (i >= 0) { saisis.splice(i, 1); return false; } return true; });
}

export function argentDossiers({ chantiers = [], factures = [], encaissements = [], paiementsRecus = [] }) {
  const factures2 = factures;
  const avecFacture = new Set(factures2.map((f) => f.chantier_id));
  const encRh = [], demandesRh = [];
  for (const c of chantiers) {
    if (avecFacture.has(c.id)) continue;
    // Paiements saisis à la main dans LMS (chèque, virement…) : ils font foi
    for (const p of paiementsRecus.filter((x) => x.chantier_id === c.id)) encRh.push({ chantier_id: c.id, date_encaissement: p.date_paiement, montant_ttc: n(p.montant_ttc), taux_tva: c.taux_tva, type: p.nature, source: 'lms' });
    for (const r of reglementsRhRetenus(c, paiementsRecus)) if (r.paye_le) encRh.push({ chantier_id: c.id, date_encaissement: r.paye_le, montant_ttc: n(r.ttc), taux_tva: c.taux_tva, type: r.type, source: 'revelhome' });
    for (const r of c.revelhome?.reglements || []) if (n(r.ttc) && /Demand|attente/i.test(r.statut || '')) demandesRh.push({ chantier_id: c.id, montant_ttc: n(r.ttc), type: r.type });
  }
  const encParFacture = {};
  encaissements.forEach((e) => { encParFacture[e.facture_id] = n(encParFacture[e.facture_id]) + n(e.montant_ttc); });
  const resteFactures = factures2.reduce((s, f) => s + Math.max(0, n(f.montant_ttc) - n(encParFacture[f.id])), 0);
  const payeRh = {};
  encRh.forEach((e) => { payeRh[e.chantier_id] = n(payeRh[e.chantier_id]) + e.montant_ttc; });
  const restesDossiers = chantiers
    .filter((c) => !avecFacture.has(c.id) && c.date_signature && ETAPES_SIGNEES.includes(c.etape) && !ETAPES_SOLDEES.includes(c.etape) && !c.archive_le && n(c.prix_vente_ht) > 0)
    .map((c) => ({ c, reste: r2(Math.max(0, n(c.prix_vente_ht) * (1 + n(c.taux_tva ?? 10) / 100) - n(payeRh[c.id]))) }))
    .filter((x) => x.reste > 1);
  const resteDossiers = restesDossiers.reduce((s, x) => s + x.reste, 0);
  return {
    encaissementsRh: encRh,
    demandesEnAttente: r2(demandesRh.reduce((s, d) => s + d.montant_ttc, 0)), nbDemandesEnAttente: demandesRh.length,
    resteFactures: r2(resteFactures), resteDossiers: r2(resteDossiers), restesDossiers,
    resteAEncaisser: r2(resteFactures + resteDossiers),
  };
}

/** Encaissements (TTC) d'un mois « AAAA-MM », toutes sources */
export function encaisseDuMois({ chantiers = [], factures = [], encaissements = [], paiementsRecus = [] }, mois) {
  const a = argentDossiers({ chantiers, factures, encaissements, paiementsRecus });
  return r2([...encaissements, ...a.encaissementsRh].filter((e) => String(e.date_encaissement || '').startsWith(mois)).reduce((s, e) => s + n(e.montant_ttc), 0));
}

/**
 * Devis en attente de réponse : contacts Revel'Home / site au stade « devis envoyé » et dossiers LMS au stade « devis ».
 * Au-delà de `jours` sans activité, un devis est considéré comme dormant (compté à part).
 */
export function devisEnAttente({ chantiers = [], demandes = [], aujourdHui = new Date(), jours = 90 }) {
  const limite = aujourdHui.getTime() - jours * 86400000;
  const lignes = [
    ...demandes.filter((d) => d.statut === 'devis_envoye').map((d) => ({ montant: n(d.montant_ht), le: d.derniere_activite || d.created_at })),
    ...chantiers.filter((c) => c.etape === 'devis' && !c.archive_le).map((c) => ({ montant: n(c.prix_vente_ht), le: c.devis_vu_le || c.devis_envoye_le || c.date_devis || c.updated_at })),
  ];
  const recents = lignes.filter((l) => !l.le || new Date(l.le).getTime() >= limite);
  const dormants = lignes.filter((l) => l.le && new Date(l.le).getTime() < limite);
  return { nb: recents.length, montant: r2(recents.reduce((s, l) => s + l.montant, 0)), nbDormants: dormants.length, montantDormants: r2(dormants.reduce((s, l) => s + l.montant, 0)) };
}

const dansPeriode = (d, debut, fin) => d && d >= debut && d <= fin;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Indicateurs financiers. Chaque montant n'est compté qu'une fois, dans sa catégorie :
 *  - CA signé   : prix de vente HT des chantiers à leur date de signature (hors devis perdus)
 *  - CA facturé : montant HT des factures à leur date de facture
 *  - CA encaissé: encaissements (ramenés en HT) à leur date d'encaissement
 */
export function indicateurs({ chantiers = [], factures = [], encaissements = [], paiementsRecus = [], parametres = {}, aujourdHui = new Date() }) {
  const annee = aujourdHui.getFullYear();
  const mois = aujourdHui.getMonth();
  const debutAn = `${annee}-01-01`, finAn = `${annee}-12-31`;
  const debutMois = iso(new Date(annee, mois, 1)), finMois = iso(new Date(annee, mois + 1, 0));
  const today = iso(aujourdHui);
  const factById = Object.fromEntries(factures.map((f) => [f.id, f]));

  const signes = chantiers.filter((c) => c.date_signature && ETAPES_SIGNEES.includes(c.etape));
  const caSigneMois = signes.filter((c) => dansPeriode(c.date_signature, debutMois, finMois)).reduce((s, c) => s + n(c.prix_vente_ht), 0);
  const caSigneAn = signes.filter((c) => dansPeriode(c.date_signature, debutAn, finAn)).reduce((s, c) => s + n(c.prix_vente_ht), 0);
  const caFactureMois = factures.filter((f) => dansPeriode(f.date_facture, debutMois, finMois)).reduce((s, f) => s + n(f.montant_ht), 0);
  const caFactureAn = factures.filter((f) => dansPeriode(f.date_facture, debutAn, finAn)).reduce((s, f) => s + n(f.montant_ht), 0);
  const argent = argentDossiers({ chantiers, factures, encaissements, paiementsRecus });
  encaissements = [...encaissements, ...argent.encaissementsRh];
  const caEncMois = encaissements.filter((e) => dansPeriode(e.date_encaissement, debutMois, finMois)).reduce((s, e) => s + encaisseHt(e, factById[e.facture_id]), 0);
  const caEncAn = encaissements.filter((e) => dansPeriode(e.date_encaissement, debutAn, finAn)).reduce((s, e) => s + encaisseHt(e, factById[e.facture_id]), 0);

  // Marge brute réalisée : chantiers terminés (réceptionnés) dans l'année, en coûts réels
  const termines = signes.filter((c) => ['reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape) && dansPeriode(c.date_fin_reelle || c.date_signature, debutAn, finAn));
  const pvTermines = termines.reduce((s, c) => s + n(c.prix_vente_ht), 0);
  const margeRealisee = termines.reduce((s, c) => s + rentabilite(c).margeReelle, 0);
  const tauxMarge = pvTermines > 0 ? (margeRealisee / pvTermines) * 100 : null;

  // Marge prévisionnelle sur le CA signé de l'année
  const margeSigneeAn = signes.filter((c) => dansPeriode(c.date_signature, debutAn, finAn)).reduce((s, c) => s + rentabilite(c).marge, 0);
  const tauxMargeSigne = caSigneAn > 0 ? (margeSigneeAn / caSigneAn) * 100 : null;

  const objectif = n(parametres.objectif_ca_annuel);
  const chargesFixesMois = n(parametres.charges_fixes_mensuelles);
  const tauxRef = tauxMarge ?? tauxMargeSigne ?? n(parametres.taux_marge_cible);
  const pointMort = tauxRef > 0 ? (chargesFixesMois * 12) / (tauxRef / 100) : null;
  const resultatPrev = objectif * (tauxRef / 100) - chargesFixesMois * 12;

  // Impayés : TTC facturé échu non encaissé
  const encParFacture = {};
  encaissements.forEach((e) => { if (e.facture_id) encParFacture[e.facture_id] = n(encParFacture[e.facture_id]) + n(e.montant_ttc); });
  const facturesImpayees = factures
    .map((f) => ({ ...f, reste: r2(n(f.montant_ttc) - n(encParFacture[f.id])) }))
    .filter((f) => f.reste > 0.01 && f.date_echeance && f.date_echeance < today);
  const impayes = facturesImpayees.reduce((s, f) => s + f.reste, 0);
  const resteAEncaisser = argent.resteAEncaisser;

  // Date du point mort estimée au rythme du CA signé
  const joursEcoules = Math.max(1, Math.round((aujourdHui - new Date(annee, 0, 1)) / 86400000) + 1);
  let datePointMort = null;
  if (pointMort && caSigneAn > 0) {
    const jours = (pointMort / caSigneAn) * joursEcoules;
    if (jours <= 366) datePointMort = iso(new Date(annee, 0, Math.round(jours)));
  }

  return {
    annee, caSigneMois, caSigneAn, caFactureMois, caFactureAn, caEncMois, caEncAn,
    objectif, realisation: objectif > 0 ? (caSigneAn / objectif) * 100 : null, resteARealiser: Math.max(0, objectif - caSigneAn),
    margeRealisee, tauxMarge, margeSigneeAn, tauxMargeSigne, tauxRef,
    chargesFixesMois, pointMort, datePointMort, resultatPrev,
    impayes, facturesImpayees, resteAEncaisser, resteFactures: argent.resteFactures, resteDossiers: argent.resteDossiers,
    demandesEnAttente: argent.demandesEnAttente, nbDemandesEnAttente: argent.nbDemandesEnAttente,
    tresorerie: parametres.tresorerie_disponible,
  };
}

/** Séries mensuelles pour les graphiques (année en cours + N-1). */
export function seriesMensuelles({ chantiers = [], factures = [], encaissements = [], paiementsRecus = [], parametres = {}, annee }) {
  encaissements = [...encaissements, ...argentDossiers({ chantiers, factures, encaissements, paiementsRecus }).encaissementsRh];
  const factById = Object.fromEntries(factures.map((f) => [f.id, f]));
  const objMois = n(parametres.objectif_ca_annuel) / 12;
  const signes = chantiers.filter((c) => c.date_signature && ETAPES_SIGNEES.includes(c.etape));
  const res = [];
  for (let m = 0; m < 12; m++) {
    const pref = `${annee}-${String(m + 1).padStart(2, '0')}`;
    const prefN1 = `${annee - 1}-${String(m + 1).padStart(2, '0')}`;
    const sm = signes.filter((c) => c.date_signature.startsWith(pref));
    res.push({
      mois: m,
      signe: r2(sm.reduce((s, c) => s + n(c.prix_vente_ht), 0)),
      signeN1: r2(signes.filter((c) => c.date_signature.startsWith(prefN1)).reduce((s, c) => s + n(c.prix_vente_ht), 0)),
      facture: r2(factures.filter((f) => f.date_facture?.startsWith(pref)).reduce((s, f) => s + n(f.montant_ht), 0)),
      encaisse: r2(encaissements.filter((e) => e.date_encaissement?.startsWith(pref)).reduce((s, e) => s + encaisseHt(e, factById[e.facture_id]), 0)),
      marge: r2(sm.reduce((s, c) => s + rentabilite(c).marge, 0)),
      objectif: r2(objMois),
    });
  }
  return res;
}

/** Effort commercial nécessaire pour atteindre un objectif annuel. */
export function effortCommercial({ objectif, caSigne, aujourdHui = new Date(), panierMoyen, tauxTransformation }) {
  const reste = Math.max(0, n(objectif) - n(caSigne));
  const moisRestants = 12 - aujourdHui.getMonth(); // mois en cours inclus
  const parMois = moisRestants > 0 ? reste / moisRestants : reste;
  const contratsParMois = panierMoyen > 0 ? parMois / panierMoyen : null;
  const devisParMois = contratsParMois !== null && tauxTransformation > 0 ? contratsParMois / (tauxTransformation / 100) : null;
  return { reste: r2(reste), moisRestants, parMois: r2(parMois), contratsParMois, devisParMois };
}

/** Statistiques commerciales : panier moyen et taux de transformation (devis signés / devis émis). */
export function statsCommerciales(chantiers = [], demandes = []) {
  const signes = chantiers.filter((c) => ETAPES_SIGNEES.includes(c.etape));
  // Devis émis : dossiers LMS (hors prospects) + devis restés dans « Demandes » (envoyés sans réponse ou perdus)
  const sansSuite = demandes.filter((d) => ['devis_envoye', 'perdue'].includes(d.statut) && (d.devis_numero || n(d.montant_ht) > 0));
  const emis = [...chantiers.filter((c) => c.etape !== 'prospect'), ...sansSuite];
  const panierMoyen = signes.length ? signes.reduce((s, c) => s + n(c.prix_vente_ht), 0) / signes.length : null;
  const tauxTransformation = emis.length ? (signes.length / emis.length) * 100 : null;
  return { panierMoyen, tauxTransformation, nbSignes: signes.length, nbEmis: emis.length };
}

/**
 * Calcul du temps de travail d'une journée à partir des pointages (triés ou non).
 * Retourne minutes travaillées (pauses déduites), minutes de pause et état courant.
 */
export function calculerJournee(pointages = [], maintenant = new Date()) {
  const p = [...pointages].filter((x) => x.statut !== 'refuse' && x.statut !== 'en_attente').sort((a, b) => new Date(a.horodatage) - new Date(b.horodatage));
  let debut = null, fin = null, pause = 0, debutPause = null, etat = 'hors_service';
  for (const x of p) {
    const t = new Date(x.horodatage);
    if (x.type === 'debut_journee') { if (!debut) debut = t; etat = 'en_service'; fin = null; }
    if (x.type === 'debut_pause' && etat === 'en_service') { debutPause = t; etat = 'en_pause'; }
    if (x.type === 'fin_pause' && debutPause) { pause += (t - debutPause) / 60000; debutPause = null; etat = 'en_service'; }
    if (x.type === 'fin_journee') { if (debutPause) { pause += (t - debutPause) / 60000; debutPause = null; } fin = t; etat = 'termine'; }
  }
  const borne = fin || (debut ? maintenant : null);
  let pauseEnCours = debutPause ? (maintenant - debutPause) / 60000 : 0;
  const total = debut && borne ? (borne - debut) / 60000 - pause - pauseEnCours : 0;
  return { debut, fin, minutesPause: Math.round(pause + pauseEnCours), minutesTravail: Math.max(0, Math.round(total)), etat };
}

/** Heures supplémentaires hebdomadaires selon le contrat (35 h ou 39 h). */
export function heuresSup(minutesSemaine, contratHeures = 35) {
  const h = minutesSemaine / 60;
  return {
    total: r2(h),
    au_dela_35: r2(Math.max(0, h - 35)),
    au_dela_contrat: r2(Math.max(0, h - contratHeures)),
    ecart_contrat: r2(h - contratHeures),
  };
}

/** Coût réel d'un SAV. */
export function coutSav(s, coutHoraireDefaut = 38) {
  const heures = n(s.heures_total ?? s.heures);
  const mo = heures * n(s.cout_horaire ?? coutHoraireDefaut);
  const total = mo + n(s.cout_deplacement) + n(s.cout_pieces);
  const charge = total - n(s.prise_en_charge_fournisseur) - n(s.montant_facture_client);
  return { heures: r2(heures), mainOeuvre: r2(mo), total: r2(total), resteEntreprise: r2(charge) };
}

/* ================= Trésorerie prévisionnelle ================= */
const isoD = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Occurrences d'une charge récurrente entre deux dates (incluses), au format AAAA-MM-JJ. */
export function occurrencesCharge(ch, debut, fin) {
  const res = [];
  const d0 = new Date(debut + 'T12:00:00'), d1 = new Date(fin + 'T12:00:00');
  for (let y = d0.getFullYear(), m = d0.getMonth(); new Date(y, m, 1) <= d1; m++) {
    if (m > 11) { m = 0; y++; }
    const mois = m + 1;
    const pas = ch.frequence === 'trimestrielle' ? 3 : ch.frequence === 'annuelle' ? 12 : 1;
    if (((mois - (ch.mois_depart || 1)) % pas + pas) % pas !== 0) continue;
    const date = isoD(new Date(y, m, Math.min(ch.jour_prelevement || 5, 28)));
    if (date < debut || date > fin) continue;
    if (ch.date_debut && date < ch.date_debut) continue;
    if (ch.date_fin && date > ch.date_fin) continue;
    res.push(date);
  }
  return res;
}

/** Équivalent mensuel des charges comptables (hors remboursement de capital). */
export function chargesFixesMensuelles(charges = []) {
  const k = { mensuelle: 1, trimestrielle: 1 / 3, annuelle: 1 / 12 };
  return r2(charges.filter((c) => c.actif !== false && c.charge_comptable !== false).reduce((s, c) => s + n(c.montant) * (k[c.frequence] ?? 1), 0));
}

/**
 * Prévisionnel de trésorerie sur N semaines (lundi → dimanche).
 * Entrées : restes à encaisser des factures (à l'échéance ; les échues tombent en semaine 1) + mouvements « entrée ».
 * Sorties : commandes fournisseurs non payées (TTC, à l'échéance de paiement) + charges récurrentes + mouvements « sortie ».
 */
export function tresoreriePrevisionnelle({ soldeDepart = 0, aujourdHui = new Date(), semaines = 13, factures = [], encaissements = [], commandes = [], charges = [], mouvements = [] }) {
  const lundi = new Date(aujourdHui); lundi.setHours(12, 0, 0, 0); lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const S = Array.from({ length: semaines }, (_, i) => {
    const d = new Date(lundi); d.setDate(d.getDate() + 7 * i);
    const f = new Date(d); f.setDate(f.getDate() + 6);
    return { debut: isoD(d), fin: isoD(f), entrees: 0, sorties: 0, lignes: [] };
  });
  const premier = S[0].debut, dernier = S[S.length - 1].fin;
  const placer = (date, montant, sens, libelle, categorie, enRetard = false) => {
    const d = !date || date < premier ? premier : date;
    if (d > dernier) return;
    const s = S.find((x) => d >= x.debut && d <= x.fin);
    if (!s) return;
    if (sens === 'entree') s.entrees += montant; else s.sorties += montant;
    s.lignes.push({ date: d, montant: r2(montant), sens, libelle, categorie, enRetard });
  };
  const encParFacture = {};
  encaissements.forEach((e) => { encParFacture[e.facture_id] = n(encParFacture[e.facture_id]) + n(e.montant_ttc); });
  factures.forEach((f) => {
    const reste = n(f.montant_ttc) - n(encParFacture[f.id]);
    if (reste > 0.01) placer(f.date_echeance || f.date_facture, reste, 'entree', `Facture ${f.numero || ''} ${f.libelle || ''}`.trim(), 'client', (f.date_echeance || f.date_facture) < premier);
  });
  commandes.filter((c) => !c.payee && c.statut !== 'a_passer').forEach((c) => {
    placer(c.date_echeance_paiement, n(c.montant_ht) * (1 + n(c.taux_tva ?? 20) / 100), 'sortie', `${c.numero} ${c.fournisseur_nom || ''}`.trim(), 'fournisseur', c.date_echeance_paiement && c.date_echeance_paiement < premier);
  });
  charges.filter((c) => c.actif !== false).forEach((c) => {
    occurrencesCharge(c, premier, dernier).forEach((d) => placer(d, n(c.montant), 'sortie', c.libelle, c.categorie));
  });
  mouvements.filter((m) => !m.realise).forEach((m) => placer(m.date_prevue, n(m.montant), m.sens, m.libelle, m.categorie, m.date_prevue < premier));
  let solde = n(soldeDepart);
  return S.map((s) => {
    solde += s.entrees - s.sorties;
    return { ...s, entrees: r2(s.entrees), sorties: r2(s.sorties), variation: r2(s.entrees - s.sorties), solde: r2(solde) };
  });
}

/**
 * Jours de sécurité : combien de jours la trésorerie disponible couvre les sorties habituelles
 * (charges fixes mensuelles + achats fournisseurs moyens des 3 derniers mois, TTC).
 */
export function joursSecurite({ solde, charges = [], commandes = [], aujourdHui = new Date() }) {
  if (solde === null || solde === undefined || solde === '' || Number.isNaN(Number(solde))) return { solde: null, jours: null, sortiesMois: null };
  const il3m = new Date(aujourdHui); il3m.setMonth(il3m.getMonth() - 3);
  const achats = commandes.filter((c) => c.statut !== 'annulee' && c.date_commande && new Date(c.date_commande) >= il3m)
    .reduce((s, c) => s + n(c.montant_ht) * (1 + n(c.taux_tva ?? 20) / 100), 0) / 3;
  const sortiesMois = r2(chargesFixesMensuelles(charges) + achats);
  const jours = sortiesMois > 0 ? Math.floor(n(solde) / (sortiesMois / 30.4)) : null;
  return { solde: r2(n(solde)), jours, sortiesMois };
}
