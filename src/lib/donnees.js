// Chargements partagés entre écrans
import { supabase, q, COLS_SAV, fusionnerChiffres, parametresDe } from './supabase.js';
import { isoJour, ajouterJours } from './format.js';
import { ETAPES_AVANT_POSE, DELAI_ETAPE, SAV_OUVERT } from './constantes.js';
import { rentabilite, chargesFixesMensuelles } from './calculs.js';

export async function chargerPilotage() {
  const [parametres, rentab, chantiers, factures, encaissements, sav, taches, absences, agences, commandes, charges, societes, objectifsAgences, compteResultat, compteResultatAnnee, demandesDevis, paiementsRecus, ignores] = await Promise.all([
    parametresDe(),
    q(supabase.from('v_rentabilite').select('*')),
    q(supabase.from('chantiers').select('id, etape_depuis, date_devis, date_relance, client_id, archive_le, revelhome, clients(nom, prenom)')),
    q(supabase.from('factures').select('*')),
    q(supabase.from('encaissements').select('*')),
    q(supabase.from('sav').select(COLS_SAV)).then((l) => fusionnerChiffres(l, 'sav_finances')),
    q(supabase.from('taches').select('id, agence_id, titre, echeance, priorite, statut, responsable_id').neq('statut', 'termine')),
    q(supabase.from('evenements').select('id, titre, categorie, debut, fin, responsable_id').in('categorie', ['conge', 'absence']).lte('debut', ajouterJours(new Date(), 1).toISOString()).gte('fin', new Date().toISOString())),
    q(supabase.from('agences').select('*').order('nom')),
    q(supabase.from('commandes').select('*, fournisseurs(nom)')),
    q(supabase.from('charges').select('*').eq('actif', true)),
    q(supabase.from('societes').select('*').order('nom')),
    q(supabase.from('objectifs_agences').select('*')),
    // CA réalisé saisi dans le tableau de bord mensuel (Chiffres > Résultat), par agence et par mois
    q(supabase.from('compte_resultat').select('agence_id, annee, mois, poste, montant')).catch(() => []),
    q(supabase.from('compte_resultat_annee').select('agence_id, annee, taux_marge, hypotheses, bilan')).catch(() => []),
    q(supabase.from('demandes').select('id, statut, agence_id, commercial_id, montant_ht, devis_numero, created_at, derniere_activite').in('statut', ['devis_envoye', 'perdue']).limit(10000)).catch(() => []),
    // Paiements saisis à la main (chèques, virements…) et règlements Revel'Home marqués « non reçu »
    q(supabase.from('paiements_recus').select('chantier_id, date_paiement, montant_ttc, nature').limit(20000)).catch(() => []),
    q(supabase.from('chantiers').select('id, reglements_ignores').limit(20000)).catch(() => []),
  ]);
  const ign = Object.fromEntries((ignores || []).map((x) => [x.id, x.reglements_ignores]));
  const extra = Object.fromEntries(chantiers.map((c) => [c.id, c]));
  const lignes = rentab.map((r) => ({ ...r, ...extra[r.id], reglements_ignores: ign[r.id] || [], clientNom: extra[r.id]?.clients ? [extra[r.id].clients.prenom, extra[r.id].clients.nom].filter(Boolean).join(' ') : '' }));
  const p = { ...(parametres || {}) };
  // Les charges récurrentes saisies remplacent le montant global des paramètres
  if (charges.length) p.charges_fixes_mensuelles = chargesFixesMensuelles(charges);
  p.charges_detaillees = charges.length > 0;
  return { parametres: p, chantiers: lignes, factures, encaissements, sav, taches, absences, agences, commandes, charges, societes, objectifsAgences, caMensuel: (compteResultat || []).filter((x) => x.poste === 'ca'), compteResultat: compteResultat || [], compteResultatAnnee: compteResultatAnnee || [], demandesDevis: demandesDevis || [], paiementsRecus: paiementsRecus || [] };
}

/** Paramètres propres à une agence (objectif et charges), sinon ceux de l'entreprise */
export function parametresAgence(data, agenceId) {
  if (!agenceId) return data.parametres;
  const annee = new Date().getFullYear();
  const obj = data.objectifsAgences?.find((o) => o.agence_id === agenceId && o.annee === annee);
  const charges = data.charges.filter((c) => c.agence_id === agenceId);
  return {
    ...data.parametres,
    objectif_ca_annuel: obj ? Number(obj.objectif_ca) : data.parametres.objectif_ca_annuel,
    objectif_agence: !!obj,
    charges_fixes_mensuelles: charges.length ? chargesFixesMensuelles(charges) : data.parametres.charges_fixes_mensuelles,
  };
}

const jours = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);

/** Liste des alertes nécessitant une action */
export function calculerAlertes({ chantiers, sav, taches, absences, kpi, parametres, parId = {}, commandes = [] }) {
  const today = isoJour();
  const A = [];
  const delaiRelance = Number(parametres?.delai_relance_devis_jours) || 7;
  sav.filter((s) => s.urgence === 'urgente' && ['nouveau', 'a_analyser'].includes(s.statut)).forEach((s) =>
    A.push({ ton: 'rouge', type: 'SAV urgent non traité', texte: `${s.numero} — ${s.client_nom} · ${s.produit}`, lien: `/sav/${s.id}` }));
  taches.filter((t) => t.echeance && t.echeance < today).forEach((t) =>
    A.push({ ton: t.priorite === 'urgente' ? 'rouge' : 'orange', type: 'Tâche en retard', texte: `${t.titre} · ${parId[t.responsable_id]?.prenom || 'non attribuée'}`, lien: `/taches/${t.id}` }));
  chantiers.forEach((c) => {
    const lib = `${c.numero} — ${c.clientNom || ''} · ${c.intitule}`;
    if (ETAPES_AVANT_POSE.includes(c.etape) && c.date_pose_prevue && c.date_pose_prevue < today)
      A.push({ ton: 'rouge', type: 'Chantier en retard', texte: `${lib} (pose prévue le ${c.date_pose_prevue.split('-').reverse().join('/')})`, lien: `/chantiers/${c.id}` });
    else if (c.etape_depuis && DELAI_ETAPE[c.etape] && jours(c.etape_depuis) > DELAI_ETAPE[c.etape] && !['devis', 'prospect', 'commande'].includes(c.etape))
      A.push({ ton: 'orange', type: 'Étape qui traîne', texte: `${lib} : bloqué depuis ${jours(c.etape_depuis)} j`, lien: `/chantiers/${c.id}` });
    if (c.etape === 'devis') {
      const relance = c.date_relance || (c.date_devis ? isoJour(ajouterJours(c.date_devis, delaiRelance)) : null);
      if (relance && relance <= today) A.push({ ton: 'orange', type: 'Devis à relancer', texte: lib, lien: `/chantiers/${c.id}` });
    }
    if (c.etape === 'prospect' && c.etape_depuis && jours(c.etape_depuis) > 7) A.push({ ton: 'info', type: 'Client à recontacter', texte: lib, lien: `/chantiers/${c.id}` });
    if (c.etape === 'commande' && c.etape_depuis && jours(c.etape_depuis) > DELAI_ETAPE.commande && !commandes.some((x) => x.chantier_id === c.id))
      A.push({ ton: 'orange', type: 'Commande fournisseur en attente', texte: `${lib} : commandé depuis ${jours(c.etape_depuis)} j`, lien: `/chantiers/${c.id}` });
    if (c.etape === 'reception' && Number(c.facture_ht) < Number(c.prix_vente_ht) - 1)
      A.push({ ton: 'orange', type: 'Chantier terminé non facturé', texte: lib, lien: `/chantiers/${c.id}` });
    const r = rentabilite(c);
    if (r.niveau === 'rouge' && !['prospect', 'devis', 'perdu'].includes(c.etape))
      A.push({ ton: 'rouge', type: 'Rentabilité insuffisante', texte: `${lib} : marge ${r.tauxPv?.toFixed(1)} %`, lien: `/chantiers/${c.id}` });
  });
  commandes.forEach((x) => {
    const lib = `${x.numero} — ${x.fournisseurs?.nom || ''} · ${x.objet}`;
    if (!['livree', 'a_passer', 'litige'].includes(x.statut) && x.date_livraison_prevue && x.date_livraison_prevue < today)
      A.push({ ton: 'rouge', type: 'Commande fournisseur en retard', texte: `${lib} (prévue le ${x.date_livraison_prevue.split('-').reverse().join('/')})`, lien: '/commandes' });
    if (x.statut === 'livree' && !x.complete) A.push({ ton: 'orange', type: 'Commande livrée incomplète', texte: `${lib}${x.manquant ? ` — manque : ${x.manquant}` : ''}`, lien: '/commandes' });
    if (x.statut === 'litige') A.push({ ton: 'rouge', type: 'Litige fournisseur', texte: lib, lien: '/commandes' });
  });
  (kpi?.facturesImpayees || []).forEach((f) => {
    const c = chantiers.find((x) => x.id === f.chantier_id);
    A.push({ ton: 'rouge', type: 'Facture impayée', texte: `${f.numero || 'Facture'} — ${c?.clientNom || ''} : ${f.reste.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} TTC échu`, lien: c ? `/chantiers/${c.id}` : '/rentabilite' });
  });
  absences.forEach((e) => A.push({ ton: 'info', type: e.categorie === 'conge' ? 'Collaborateur en congé' : 'Collaborateur absent', texte: `${parId[e.responsable_id] ? `${parId[e.responsable_id].prenom} ${parId[e.responsable_id].nom}` : e.titre}`, lien: '/planning' }));
  const ordre = { rouge: 0, orange: 1, info: 2 };
  return A.sort((a, b) => ordre[a.ton] - ordre[b.ton]);
}

export const savOuverts = (sav) => sav.filter((s) => SAV_OUVERT(s.statut));

/** Export CSV compatible Excel (séparateur point-virgule, BOM UTF-8) */
export function exporterCsv(nomFichier, colonnes, lignes) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const contenu = [colonnes.map((c) => esc(c[0])).join(';'), ...lignes.map((l) => colonnes.map((c) => esc(typeof c[1] === 'function' ? c[1](l) : l[c[1]])).join(';'))].join('\r\n');
  const blob = new Blob(['﻿' + contenu], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nomFichier;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Supprime les données de démonstration (direction uniquement, via les droits de la base) */
export async function supprimerDemo() {
  const ids = async (table) => (await q(supabase.from(table).select('id').eq('est_demo', true))).map((x) => x.id);
  const facturesDemo = await ids('factures');
  if (facturesDemo.length) await q(supabase.from('encaissements').delete().in('facture_id', facturesDemo));
  for (const t of ['factures', 'temps_chantier', 'taches', 'evenements', 'sav', 'chantiers', 'clients']) {
    const liste = await ids(t);
    for (let i = 0; i < liste.length; i += 100) await q(supabase.from(t).delete().in('id', liste.slice(i, i + 100)));
  }
}
