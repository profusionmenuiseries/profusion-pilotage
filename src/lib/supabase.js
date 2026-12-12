import { createClient } from '@supabase/supabase-js';

// Clés publiques (protégées par les règles d'accès de la base). Surchargeables via variables d'environnement Vercel.
// Sécurité : l'instance ProFusion n'utilise JAMAIS la base LMS par défaut (données des adhérents séparées).
const PROFUSION = import.meta.env.VITE_MARQUE === 'profusion';
if (PROFUSION && !import.meta.env.VITE_SUPABASE_URL) throw new Error('ProFusion Pilotage : VITE_SUPABASE_URL manquant (base dédiée obligatoire).');
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://ivyaorkxieqtarhftoyv.supabase.co';
/** Adresse de la base (pour les liens publics vers ses fonctions, ex. flux d'agenda) */
export const URL_BASE = URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || (PROFUSION ? '' : 'sb_publishable_5vbV6gMm1CZ1vhXz2AHCyA_Mbq8r_0J');

// Session expirée (« JWT expired », ex. onglet resté ouvert longtemps en arrière-plan) :
// la session est renouvelée puis la requête relancée une fois, sans que l'utilisateur ne voie d'erreur.
let renouvellement = null;
async function fetchAvecRenouvellement(entree, init = {}) {
  const res = await fetch(entree, init);
  const url = typeof entree === 'string' ? entree : entree?.url || '';
  // Le stockage répond 400/403 « "exp" claim timestamp check failed » au lieu de 401
  if (![400, 401, 403].includes(res.status) || url.includes('/auth/v1/')) return res;
  const texte = await res.clone().text().catch(() => '');
  if (!/jwt expired|invalid jwt|token is expired|exp\W*claim|timestamp check failed/i.test(texte)) return res;
  try {
    renouvellement = renouvellement || supabase.auth.refreshSession().finally(() => { setTimeout(() => { renouvellement = null; }, 1000); });
    const { data } = await renouvellement;
    const jeton = data?.session?.access_token;
    if (!jeton) return res;
    const entetes = new Headers(init.headers || (typeof entree !== 'string' ? entree.headers : undefined));
    entetes.set('Authorization', `Bearer ${jeton}`);
    return fetch(entree, { ...init, headers: entetes });
  } catch { return res; }
}

export const supabase = createClient(URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: { fetch: fetchAvecRenouvellement },
});
// Retour sur l'onglet après une longue absence : session vérifiée (et renouvelée si besoin) tout de suite
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') supabase.auth.getSession().catch(() => {}); });

/** Agence choisie dans le menu (vide = toutes : on prend alors l'agence de l'utilisateur) */
export const agenceChoisie = () => { try { return localStorage.getItem('lms-agence-v2') || null; } catch { return null; } };
/** Réglages de l'agence (chaque agence est une entreprise distincte) */
export const parametresDe = (agence = agenceChoisie()) => q(supabase.rpc('parametres_de', { p_agence: agence || null }));
/** Enregistre des réglages propres à une agence */
export const majReglages = (agence, valeurs) => q(supabase.rpc('enregistrer_reglages', { p_agence: agence, p_valeurs: valeurs }));

/** Exécute une requête Supabase et lève une erreur lisible en français. */
export async function q(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(traduireErreur(error));
  return data;
}

export function traduireErreur(error) {
  const m = error?.message || String(error);
  if (/row-level security|permission denied|violates row-level/i.test(m)) return "Vous n'avez pas les droits pour effectuer cette action.";
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau puis réessayez.';
  if (/duplicate key/i.test(m)) return 'Cet élément existe déjà.';
  if (/violates foreign key.*sav/i.test(m)) return 'Impossible : des SAV sont rattachés à cet élément.';
  if (/violates foreign key/i.test(m)) return 'Impossible : cet élément est utilisé ailleurs (chantier, facture…).';
  if (/fin_check|check constraint "evenements_check"/i.test(m)) return "L'heure de fin doit être après l'heure de début.";
  if (/pointages_check/i.test(m)) return 'Une justification est obligatoire pour une saisie manuelle.';
  return m;
}

export async function appelerFonction(nom, body) {
  const { data, error } = await supabase.functions.invoke(nom, { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j?.error) msg = j.error; if (j?.mfa) window.dispatchEvent(new Event('profusion:mfa')); } catch { /* ignore */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

/* Colonnes lisibles par toute l'équipe (les chiffres sont servis par des vues réservées aux administrateurs) */
export const COLS_CHANTIER = 'id, numero, archive_le, client_id, intitule, famille_produit, description, adresse, code_postal, ville, etape, etape_depuis, commercial_id, responsable_id, agence_id, date_devis, date_relance, date_signature, date_pose_prevue, date_fin_reelle, motif_perte, taux_tva, heures_prevues, heures_reelles_manuelles, instructions, materiel, checklist_avant, checklist_apres, reserves, signature_client, est_demo, created_by, created_at, updated_at, jeton_client, espace_client_actif, devis_accepte_le, devis_accepte_nom, ref_externe, source_externe, devis_envoye_le, espace_vues, espace_vu_le, devis_vues, devis_vu_le, relances_devis, derniere_relance_devis, pv_points, pv_signe_le, reserves_echeance, revelhome';
export const COLS_PROFIL = 'id, prenom, nom, email, telephone, role, agence_id, actif, contrat_heures, couleur, created_at, specialites, acces_chiffres, admin_reseau';
export const COLS_SAV = 'id, numero, date_declaration, client_id, chantier_id, client_nom, telephone, adresse, reference, produit, fournisseur, description, urgence, statut, type, declare_par, assigne_a, date_intervention, heures, compte_rendu, signature_client, resolu_le, cloture_le, est_demo, created_at, updated_at, agence_id';

/** Ajoute aux lignes les chiffres d'une vue réservée (si l'utilisateur y a droit, sinon rien) */
export async function fusionnerChiffres(lignes, vue) {
  if (!lignes?.length) return lignes || [];
  const req = supabase.from(vue).select('*');
  const { data } = await (lignes.length <= 40 ? req.in('id', lignes.map((l) => l.id)) : req);
  const par = Object.fromEntries((data || []).map((d) => [d.id, d]));
  return lignes.map((l) => ({ ...l, ...(par[l.id] || {}) }));
}
