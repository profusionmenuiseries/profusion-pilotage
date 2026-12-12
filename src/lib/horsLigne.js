/**
 * Mode hors connexion (équipes terrain) : la dernière version des écrans utiles sur chantier est gardée
 * sur l'appareil pour être consultée sans réseau.
 * Sécurité / RGPD :
 *   - réservé aux comptes terrain (poseur, métreur, sous-traitant), qui ne voient ni montants ni chiffres ;
 *   - seulement leurs propres interventions des 2 prochains jours et leurs SAV attribués ;
 *   - copie limitée à 3 jours, rattachée au compte, effacée à la déconnexion ;
 *   - rien n'est enregistré pour les comptes dirigeants / gestion.
 */
export const ROLES_HORS_LIGNE = ['poseur', 'metreur', 'sous_traitant'];
const PREFIXE = 'lms-hl:';
const DUREE_MAX = 3 * 86400000;
const TAILLE_MAX = 1_500_000;

const stockage = () => { try { return window.localStorage; } catch { return null; } };

/** Erreur due au réseau (pas aux droits) ? */
export function erreurReseau(e) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet_disconnected/i.test(String(e?.message || e || ''));
}

export function memoriser(cle, userId, donnees, maintenant = Date.now()) {
  const s = stockage(); if (!s || !userId) return false;
  try {
    const txt = JSON.stringify({ u: userId, t: maintenant, d: donnees });
    if (txt.length > TAILLE_MAX) return false;
    s.setItem(PREFIXE + cle, txt);
    return true;
  } catch { return false; }
}

/** Copie gardée pour CE compte, si elle a moins de 3 jours ; sinon null (et la copie périmée est effacée) */
export function relire(cle, userId, maintenant = Date.now()) {
  const s = stockage(); if (!s || !userId) return null;
  try {
    const v = JSON.parse(s.getItem(PREFIXE + cle) || 'null');
    if (!v || v.u !== userId) return null;
    if (maintenant - v.t > DUREE_MAX) { s.removeItem(PREFIXE + cle); return null; }
    return { donnees: v.d, date: v.t };
  } catch { return null; }
}

export function effacerHorsLigne() {
  const s = stockage(); if (!s) return;
  try { Object.keys(s).filter((k) => k.startsWith(PREFIXE)).forEach((k) => s.removeItem(k)); } catch { /* rien */ }
}

/** Profil minimal gardé pour ouvrir l'application sans réseau (comptes terrain uniquement) */
export function memoriserProfil(profil, equipe) {
  if (!profil || !ROLES_HORS_LIGNE.includes(profil.role) || !profil.actif) { effacerHorsLigne(); return; }
  const min = (p) => ({ id: p.id, prenom: p.prenom, nom: p.nom, role: p.role, couleur: p.couleur, agence_id: p.agence_id, actif: p.actif });
  memoriser('profil', profil.id, { profil: min(profil), equipe: (equipe || []).map(min) });
}
export const relireProfil = (userId) => relire('profil', userId)?.donnees || null;
