// Identité de l'application : la même base de code sert deux instances séparées
//  - « lms »       : LMS Pilotage, Les Menuiseries du Soleil et ses franchisés (instance historique)
//  - « profusion » : ProFusion Pilotage, ouverte aux adhérents du réseau ProFusion (base séparée)
// L'instance est choisie au déploiement par la variable VITE_MARQUE (défaut : lms).
// Pour les écrans vus par les clients, c'est toujours l'entreprise de l'agence (raison sociale + logo) qui s'affiche.

const INSTANCES = {
  lms: {
    code: 'lms',
    appli: 'LMS Pilotage',
    entreprise: 'Les Menuiseries du Soleil',
    logo: '/logo.png',
    icone: '/icon-192.png',
    pied: 'Les Menuiseries du Soleil · Menuiseries, fermetures et protections solaires · Fréjus',
  },
  profusion: {
    code: 'profusion',
    appli: 'ProFusion Pilotage',
    entreprise: '',
    logo: '/profusion/logo.png',
    icone: '/profusion/icon-192.png',
    pied: '',
  },
};

export const MARQUE = INSTANCES[import.meta.env.VITE_MARQUE] || INSTANCES.lms;
export const estProfusion = MARQUE.code === 'profusion';

/** Nom de l'entreprise à afficher (raison sociale de l'agence, sinon celle de l'instance) */
export const nomEntreprise = (identite) => (identite?.raison_sociale || '').trim() || MARQUE.entreprise || 'votre artisan';

/** Logo de l'entreprise (logo déposé par l'adhérent, sinon celui de l'instance) */
export const logoEntreprise = (identite) => identite?.logo_url || MARQUE.logo;

/** Ligne de pied de page des pages publiques */
export const piedEntreprise = (identite) => {
  if (!estProfusion && !identite?.raison_sociale) return MARQUE.pied;
  return [nomEntreprise(identite), identite?.adresse].filter(Boolean).join(' · ');
};
