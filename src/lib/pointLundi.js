// Le point du lundi : 6 indicateurs de pilotage d'une entreprise de menuiserie (fonctions pures, testées)
import { rentabilite } from './calculs.js';

const n = (v) => Number(v) || 0;
const jour = (d) => new Date(d).getTime();
export const ETAPES_POSEES = ['pose', 'reception', 'facturation', 'encaisse', 'cloture'];
export const ETAPES_CARNET = ['devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours'];

/** 1. Marge réelle des affaires posées sur la période, et celles sous le seuil */
export function margesAffaires(lignes, depuis) {
  const posees = (lignes || []).filter((c) => ETAPES_POSEES.includes(c.etape) && n(c.prix_vente_ht) > 0 && jour(c.date_fin_reelle || c.date_pose_prevue || 0) >= jour(depuis));
  const avec = posees.map((c) => ({ ...c, r: rentabilite(c) }));
  const pv = avec.reduce((s, c) => s + c.r.pv, 0);
  const marge = avec.reduce((s, c) => s + c.r.marge, 0);
  return {
    nb: avec.length,
    tauxMoyen: pv > 0 ? Math.round((marge / pv) * 1000) / 10 : null,
    sousSeuil: avec.filter((c) => ['orange', 'rouge'].includes(c.r.niveau)).sort((a, b) => (a.r.tauxPv ?? 0) - (b.r.tauxPv ?? 0))
      .map((c) => ({ id: c.id, numero: c.numero, intitule: c.intitule, taux: c.r.tauxPv, niveau: c.r.niveau })),
  };
}

/** 2. Carnet de commandes : affaires signées restant à poser, en euros et en jours de travail de l'équipe de pose */
export function carnet(lignes, nbPoseurs, heuresParJour = 7) {
  const restant = (lignes || []).filter((c) => ETAPES_CARNET.includes(c.etape));
  const heures = restant.reduce((s, c) => s + Math.max(0, n(c.heures_prevues) - n(c.heures_reelles)), 0);
  return {
    nb: restant.length,
    montant: restant.reduce((s, c) => s + n(c.prix_vente_ht), 0),
    heures,
    jours: nbPoseurs > 0 ? Math.round((heures / (heuresParJour * nbPoseurs)) * 10) / 10 : null,
    sansHeures: restant.filter((c) => !n(c.heures_prevues)).length,
  };
}

/** 3. Taux de transformation des devis émis sur la période, au global et par commercial */
export function conversion(chantiers, depuis) {
  const devis = (chantiers || []).filter((c) => c.date_devis && jour(c.date_devis) >= jour(depuis));
  const signe = (c) => !!c.date_signature || (c.etape && !['prospect', 'devis', 'perdu'].includes(c.etape));
  const bilan = (l) => {
    const s = l.filter(signe).length, p = l.filter((c) => c.etape === 'perdu').length;
    return { emis: l.length, signes: s, perdus: p, enCours: l.length - s - p, taux: l.length ? Math.round((s / l.length) * 1000) / 10 : null };
  };
  const parCommercial = {};
  devis.forEach((c) => { (parCommercial[c.commercial_id || ''] ||= []).push(c); });
  return { ...bilan(devis), parCommercial: Object.entries(parCommercial).map(([id, l]) => ({ id: id || null, ...bilan(l) })).sort((a, b) => b.emis - a.emis) };
}

/** 4. Charge planifiée (poses, métrés, SAV) semaine par semaine sur 13 semaines, rapportée à la capacité de l'équipe */
export function chargeSemaines(evts, capaciteHebdo, debutSemaine, nb = 13) {
  const CATS = ['pose', 'finition', 'metrage', 'sav', 'depannage', 'livraison'];
  return Array.from({ length: nb }, (_, i) => {
    const a = jour(debutSemaine) + i * 7 * 86400000, b = a + 7 * 86400000;
    const heures = (evts || []).filter((e) => CATS.includes(e.categorie) && e.statut !== 'annule' && jour(e.debut) >= a && jour(e.debut) < b)
      .reduce((s, e) => s + Math.min(10, (jour(e.fin) - jour(e.debut)) / 3600000) * Math.max(1, (e.responsable_id ? 1 : 0) + (e.equipe?.length || 0) + (e.intervenants?.length || 0)), 0);
    return { debut: new Date(a), heures: Math.round(heures), taux: capaciteHebdo > 0 ? Math.round((heures / capaciteHebdo) * 100) : null };
  });
}

/** 5. SAV ouverts : nombre, âge moyen, et ceux qui attendent depuis plus de 14 jours */
export function savOuvertsAge(sav, maintenant = new Date()) {
  const ouverts = (sav || []).filter((s) => !['resolu', 'cloture'].includes(s.statut));
  const age = (s) => Math.floor((jour(maintenant) - jour(s.date_declaration || s.created_at)) / 86400000);
  return {
    nb: ouverts.length,
    ageMoyen: ouverts.length ? Math.round(ouverts.reduce((t, s) => t + age(s), 0) / ouverts.length) : null,
    anciens: ouverts.filter((s) => age(s) > 14).map((s) => ({ ...s, age: age(s) })).sort((a, b) => b.age - a.age),
  };
}

/** 6. Écarts d'ARC du mois par fournisseur (négociation, futurs SAV) */
export function ecartsFournisseurs(lignes) {
  const par = {};
  (lignes || []).forEach((l) => {
    const f = l.commandes?.fournisseurs?.nom || 'Fournisseur non renseigné';
    par[f] ||= { fournisseur: f, ecarts: 0, commandes: new Set() };
    par[f].ecarts++; par[f].commandes.add(l.commande_id);
  });
  return Object.values(par).map((x) => ({ fournisseur: x.fournisseur, ecarts: x.ecarts, commandes: x.commandes.size })).sort((a, b) => b.ecarts - a.ecarts);
}
