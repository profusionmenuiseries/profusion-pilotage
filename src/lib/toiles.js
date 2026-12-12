/**
 * Catalogue de toiles (Dickson…) : chargé depuis la base, gardé sur l'appareil pour le travail hors connexion.
 * Une toile choisie est enregistrée dans le métré sous forme de copie : { marque, collection, reference, nom, laize, image, toile_id }.
 */
import { supabase } from './supabase.js';

export const MOTIFS = [
  ['unis', 'Unis'], ['rayures_classiques', 'Rayures classiques'], ['rayures_fantaisie', 'Rayures fantaisie'], ['chines_tweed', 'Chinés et Tweed'],
  ['piques', 'Piqués'], ['link', 'Link'], ['flammes', 'Flammés'], ['switch', 'Switch'], ['jacquard', 'Jacquard'],
];
export const NOM_MOTIF = Object.fromEntries(MOTIFS);
/** Applications d'une collection (compatibilités fabricant, renseignées dans Paramètres) */
export const APPLICATIONS = [
  ['store_banne', 'Stores bannes / traditionnels'], ['store_coffre', 'Stores coffres'], ['store_veranda', 'Stores de véranda'],
  ['store_vertical', 'Stores verticaux / ZIP'], ['pergola', 'Pergolas à toile'], ['remplacement', 'Remplacement de toile'],
];

/** Application correspondant à la position métrée */
export function applicationDe(famille, v = {}) {
  if (famille === 'toile_remplacement') return v.produit_support || 'remplacement';
  if (famille === 'store_veranda' || v.type_banne === 'veranda') return 'store_veranda';
  if (famille === 'store_coffre' || ['coffre_integral', 'semi_coffre'].includes(v.type_banne)) return 'store_coffre';
  if (famille === 'store_banne') return 'store_banne';
  if (famille === 'store_zip') return 'store_vertical';
  if (famille?.startsWith('pergola')) return 'pergola';
  return null;
}
/** Une collection est proposée si elle déclare l'application, ou si ses compatibilités ne sont pas encore renseignées */
export const compatible = (collection, application) => !application || !(collection.applications || []).length || collection.applications.includes(application) || (application === 'remplacement');

export const urlImageToile = (chemin) => (chemin ? supabase.storage.from('toiles').getPublicUrl(chemin).data.publicUrl : null);
export const libelleToile = (t) => (t && typeof t === 'object' ? [t.marque, t.collection].filter(Boolean).join(' ') + ` – ${t.nom} – ${t.reference}` : t || '');

const CLE = 'lms-catalogue-toiles';
let promesse = null;
/** Collections et toiles actives (les toiles arrêtées restent lisibles dans les anciens métrés via leur copie) */
export function chargerCatalogue({ forcer = false } = {}) {
  if (promesse && !forcer) return promesse;
  promesse = (async () => {
    try {
      const [{ data: collections, error: e1 }, { data: toiles, error: e2 }] = await Promise.all([
        supabase.from('toiles_collections').select('*').order('ordre'),
        supabase.from('toiles').select('id, collection_id, reference, nom, couleur, motif, laize, teinte_hex, image_chemin, actif').order('reference').limit(5000),
      ]);
      if (e1 || e2) throw e1 || e2;
      const res = { collections: collections || [], toiles: toiles || [] };
      try { localStorage.setItem(CLE, JSON.stringify(res)); } catch { /* catalogue trop gros pour le stockage local : tant pis */ }
      return res;
    } catch (e) {
      try { const l = JSON.parse(localStorage.getItem(CLE) || 'null'); if (l) return l; } catch { /* */ }
      promesse = null;
      throw e;
    }
  })();
  return promesse;
}
