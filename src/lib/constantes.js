export const ROLES = {
  direction: 'Direction',
  responsable: "Responsable d'agence",
  commercial: 'Commercial',
  administration: 'Administration',
  metreur: 'Métreur',
  poseur: 'Poseur / Technicien',
  sous_traitant: 'Sous-traitant',
};

export const PRIORITES = {
  basse: { label: 'Basse', ton: 'neutre' },
  normale: { label: 'Normale', ton: 'info' },
  haute: { label: 'Haute', ton: 'orange' },
  urgente: { label: 'Urgente', ton: 'rouge' },
};

export const STATUTS_TACHE = {
  a_faire: { label: 'À faire', ton: 'neutre' },
  en_cours: { label: 'En cours', ton: 'info' },
  en_attente: { label: 'En attente', ton: 'orange' },
  termine: { label: 'Terminé', ton: 'vert' },
};

export const CATEGORIES_TACHE = {
  general: 'Général', commercial: 'Commercial / relance', commande: 'Commande', planning: 'Planning / métrage',
  logistique: 'Logistique / matériel', sav: 'SAV', administratif: 'Administratif / facturation', vehicule: 'Véhicules', reunion: 'Réunion',
};

/**
 * Parcours d'un dossier, tel qu'il se vit dans l'entreprise (8 étapes, à partir du devis signé : l'appli ne suit que les clients signés).
 * Valeurs techniques conservées en base ; « livraison » porte l'étape « ARC fournisseur contrôlé ».
 */
export const ETAPES = [
  ['devis_signe', 'Devis signé'], ['metrage', 'Métré'], ['commande', 'Commande fournisseur faite'],
  ['livraison', 'ARC fournisseur contrôlé'], ['planification', 'Pose programmée'], ['pose_en_cours', 'Pose en cours'], ['pose', 'Pose effectuée'], ['cloture', 'Fin de chantier'],
];
/** Anciennes étapes encore possibles en base : affichées comme l'étape équivalente du parcours */
export const ETAPE_EQUIVALENTE = { prospect: 'devis_signe', devis: 'devis_signe', reception: 'cloture', facturation: 'cloture', encaisse: 'cloture' };
export const etapeAffichee = (e) => ETAPE_EQUIVALENTE[e] || e;
export const ETAPE_LABEL = Object.fromEntries([...ETAPES, ['perdu', 'Devis perdu'], ['prospect', 'Devis en cours'], ['devis', 'Devis envoyé'], ['reception', 'Fin de chantier'], ['facturation', 'Fin de chantier'], ['encaisse', 'Fin de chantier']]);
export const ETAPES_SIGNEES = ['devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse', 'cloture'];
export const ETAPES_AVANT_POSE = ['devis_signe', 'metrage', 'commande', 'livraison', 'planification'];
/** Délai (jours) au-delà duquel une étape est considérée en retard */
export const DELAI_ETAPE = { prospect: 7, devis: 10, devis_signe: 10, metrage: 10, commande: 7, livraison: 30, planification: 15, pose_en_cours: 10, pose: 7 };

export const FAMILLES = {
  menuiserie_pvc: 'Menuiseries PVC', menuiserie_alu: 'Menuiseries aluminium', menuiserie_bois: 'Menuiseries bois',
  baie_coulissante: 'Baies coulissantes', porte_entree: "Portes d'entrée", porte_garage: 'Portes de garage',
  volets_roulants: 'Volets roulants', volets_battants: 'Volets battants', bso: 'BSO', store_banne: 'Stores bannes',
  store_interieur: 'Stores intérieurs', pergola: 'Pergolas bioclimatiques', moustiquaire: 'Moustiquaires',
  portail: 'Portails', cloture: 'Clôtures', garde_corps: 'Garde-corps', carport: 'Carports', protection_solaire: 'Protections solaires',
  autre: 'Autre',
};

/** Photo d'illustration par famille de produits (dossiers, cartes) */
export const VISUEL_FAMILLE = (f) => `/visuels/${({
  volets_roulants: 'facade-volets', volets_battants: 'volets-battants', pergola: 'pergola', store_banne: 'store-banne', store_interieur: 'store-banne',
  bso: 'store-banne', protection_solaire: 'store-banne', porte_entree: 'porte-entree', porte_garage: 'porte-entree', portail: 'porte-entree', cloture: 'porte-entree',
  carport: 'pergola', garde_corps: 'baie-salon', moustiquaire: 'baie-salon',
})[f] || (f && /menuiserie|baie/.test(f) ? 'baie-salon' : 'facade-volets')}.jpg`;

export const STATUTS_SAV = [
  ['nouveau', 'Nouveau', 'rouge'], ['a_analyser', 'À analyser', 'orange'], ['attente_fournisseur', 'En attente fournisseur', 'orange'],
  ['piece_commandee', 'Pièce commandée', 'info'], ['a_programmer', 'Intervention à programmer', 'orange'], ['programmee', 'Intervention programmée', 'info'],
  ['en_cours', 'En cours', 'info'], ['resolu', 'Résolu', 'vert'], ['cloture', 'Clôturé', 'neutre'],
];
export const STATUT_SAV = Object.fromEntries(STATUTS_SAV.map(([k, l, t]) => [k, { label: l, ton: t }]));
export const SAV_OUVERT = (s) => !['resolu', 'cloture'].includes(s);

export const TYPES_SAV = {
  a_determiner: 'À déterminer', garantie: 'SAV sous garantie', fournisseur: 'SAV fournisseur', erreur_pose: 'Erreur de pose',
  erreur_metrage: 'Erreur de métrage', defaut_produit: 'Défaut produit', degradation_client: 'Dégradation client', depannage_facturable: 'Dépannage facturable',
};

// Couleurs des agendas Krafteo (texte noir sur les jaunes)
export const CATEGORIES_EVT = {
  rdv_commercial: { label: 'RDV commercial', couleur: '#109CF1' }, // Commerce
  metrage: { label: 'Métrage', couleur: '#B97B00' },
  pose: { label: 'Chantier de pose', couleur: '#F0BB00', texte: '#000' },
  finition: { label: 'Finition', couleur: '#F0DD00', texte: '#000' },
  sav: { label: 'SAV', couleur: '#E91A1A' },
  depannage: { label: 'Dépannage', couleur: '#E91A1A' },
  livraison: { label: 'Réception commandes / livraison', couleur: '#FE9800' },
  showroom: { label: 'Présence showroom', couleur: '#7B61FF' },
  reunion: { label: 'Réunion / administratif', couleur: '#A0A0A0' },
  conge: { label: 'Congé', couleur: '#A0A0A0' },
  absence: { label: 'Absence', couleur: '#ff06de' },
  formation: { label: 'Formation', couleur: '#A0A0A0' },
};

export const CHECKLIST_AVANT = [
  ['conformite', 'Produits conformes à la commande'], ['accessoires', 'Accessoires et quincaillerie au complet'],
  ['protection', 'Protection des sols et mobilier en place'], ['photos', 'Photos avant pose prises'],
];
export const CHECKLIST_APRES = [
  ['finitions', 'Finitions et joints réalisés'], ['reglages', 'Réglages et fonctionnement vérifiés'],
  ['motorisation', 'Essais motorisation / télécommandes'], ['nettoyage', 'Chantier nettoyé, déchets évacués'],
  ['photos', 'Photos après pose prises'], ['explications', 'Utilisation expliquée au client'],
];

export const DOSSIERS = {
  photos: 'Photos', photos_avant: 'Photos avant pose', photos_apres: 'Photos après pose', devis: 'Devis', bons_commande: 'Bons de commande',
  accuses_reception: 'Accusés de réception', factures: 'Factures', plans: 'Plans', sav: 'SAV', pv_reception: 'PV de réception',
  signature: 'Signature', attestations: 'Accords signés et attestations', metre_papier: 'Métrés papier', autre: 'Autre',
};

/** Fait du commercial : rôle commercial / direction / responsable, ou spécialité « Commercial » (ex. administration qui fait aussi des rendez-vous). */
export const faitCommercial = (u) => !!u && (['commercial', 'direction', 'responsable'].includes(u.role) || (u.specialites || []).includes('Commercial'));
export const aCommercial = (u) => !!u && (u.role === 'commercial' || (u.specialites || []).includes('Commercial'));
