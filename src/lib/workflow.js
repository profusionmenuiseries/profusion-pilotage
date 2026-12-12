// Suivi des dossiers façon « workflow » : phases, sous-statut lisible, prochaine action, retard
import { DELAI_ETAPE } from './constantes.js';

export const PHASES = [
  // Devis pas encore signé : colonne à part (ne jamais le compter parmi les signés)
  { cle: 'devis', nom: 'Devis en cours', etapes: ['devis', 'prospect'], couleur: '#9AA5B1' },
  { cle: 'signe', nom: 'Devis signé', etapes: ['devis_signe'], couleur: '#5FA3D8' },
  { cle: 'metre', nom: 'Métré', etapes: ['metrage'], couleur: '#E9A23B' },
  { cle: 'commande', nom: 'Commande faite', etapes: ['commande'], couleur: '#D9774A' },
  { cle: 'arc', nom: 'ARC contrôlé', etapes: ['livraison'], couleur: '#B4432E' },
  { cle: 'programmee', nom: 'Pose programmée', etapes: ['planification'], couleur: '#F2B832' },
  { cle: 'en_pose', nom: 'Pose en cours', etapes: ['pose_en_cours'], couleur: '#8A9A3B' },
  { cle: 'posee', nom: 'Pose effectuée', etapes: ['pose'], couleur: '#2F6B4F' },
  { cle: 'fin', nom: 'Fin de chantier', etapes: ['reception', 'facturation', 'encaisse', 'cloture'], couleur: '#5DAE86' },
];
export const phaseDe = (etape) => PHASES.find((p) => p.etapes.includes(etape)) || null;

const auj = () => new Date().toISOString().slice(0, 10);
const jours = (d) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 0);

/**
 * Sous-statut précis d'un dossier, déduit des faits connus.
 * ctx : { evts: événements du chantier (categorie, debut, statut), acomptePaye?: bool, soldePaye?: bool }
 */
export function sousStatut(c, ctx = {}) {
  const evts = ctx.evts || [];
  const evt = (cat) => evts.filter((e) => e.categorie === cat && e.statut !== 'annule').sort((a, b) => a.debut.localeCompare(b.debut));
  const metr = evt('metrage'); const pose = evt('pose');
  switch (c.etape) {
    case 'prospect':
    case 'devis':
    case 'devis_signe':
      if (metr.length) return metr.some((e) => e.statut === 'termine') ? 'Métrage réalisé' : 'Métrage programmé';
      return 'Métrage à programmer';
    case 'metrage': return 'Commande fournisseur à passer';
    case 'commande': return 'En attente de l’ARC fournisseur';
    case 'livraison': return c.date_pose_prevue ? 'Pose à confirmer' : 'Pose à programmer';
    case 'planification': return pose.length ? `Pose le ${new Date(pose[0].debut).toLocaleDateString('fr-FR')}` : 'Pose programmée';
    case 'pose_en_cours': return c.reserves ? 'Pose en cours, avec réserves' : 'Pose en cours';
    case 'pose': return c.reserves ? 'Posé, avec réserves' : 'Posé';
    case 'reception': case 'facturation': case 'encaisse': case 'cloture': return 'Chantier terminé';
    case 'perdu': return 'Devis perdu';
    default: return '';
  }
}

/** Ce qu'il faut faire maintenant sur le dossier (une phrase d'action) */
export function prochaineAction(c) {
  switch (c.etape) {
    case 'prospect':
    case 'devis': return 'Relancer le client : devis pas encore signé';
    case 'devis_signe': return 'Programmer et réaliser le métrage';
    case 'metrage': return 'Passer la commande fournisseur';
    case 'commande': return 'Contrôler l’ARC du fournisseur';
    case 'livraison': return 'Programmer la pose avec le client';
    case 'planification': return 'Réaliser la pose';
    case 'pose_en_cours': return 'Terminer la pose et faire signer la fin de chantier';
    case 'pose': return 'Faire signer la fin de chantier et encaisser le solde';
    default: return '';
  }
}

/** Nombre de jours passés dans l'étape, et retard éventuel par rapport au délai prévu */
export function retard(c) {
  const d = jours(c.etape_depuis || c.updated_at);
  const max = DELAI_ETAPE[c.etape];
  return { jours: d, enRetard: !!max && d > max, max };
}
