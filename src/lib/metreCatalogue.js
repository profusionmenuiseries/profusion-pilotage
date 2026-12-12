/**
 * Métré technique — catalogue déclaratif.
 *
 * Architecture :
 *   FAMILLES  → chaque famille appartient à un groupe (menuiserie, volet roulant, pergola…)
 *   SECTIONS  → blocs de champs ; chaque champ peut dépendre des valeurs déjà saisies (« si »)
 *   GROUPES   → liste des sections affichées pour le groupe, check-list propre au groupe
 *   controler → moteur de contrôles (information / point à vérifier / blocage avant commande)
 *
 * Règles : on ne transforme jamais une cote tableau en cote de fabrication, et on n'invente
 * aucune limite fabricant (elles viendront de la bibliothèque fournisseurs quand elle sera renseignée).
 * Les valeurs saisies d'une position sont rangées dans ligne.v (clé → valeur).
 */

/* ---------- Listes réutilisées ---------- */
const OUI_NON = [['oui', 'Oui'], ['non', 'Non']];
const MATERIAUX = ['PVC', 'Aluminium', 'Bois', 'Acier', 'Mixte bois / alu', 'Mixte PVC / alu'];
const FINITIONS = ['Mat', 'Satiné', 'Brillant', 'Texturé', 'Sablé', 'Structuré'];
const COTES = [['g', 'Gauche'], ['d', 'Droite']];
/** Sens d'ouverture (convention française) : tirant / poussant + côté des paumelles, lu dans la vue indiquée */
export const SENS_FR = [['tirant_g', 'Tirant gauche (paumelles à gauche)'], ['tirant_d', 'Tirant droit (paumelles à droite)'], ['poussant_g', 'Poussant gauche (paumelles à gauche)'], ['poussant_d', 'Poussant droit (paumelles à droite)']];
const renov = (v) => ['renovation', 'depose_partielle'].includes(v.type_pose);
const menuisPorte = (f) => ['menuiserie', 'porte'].includes(f.groupe);
export const AILES = [['sans', 'Sans aile'], ['25', '25 mm'], ['30', '30 mm'], ['40', '40 mm'], ['50', '50 mm'], ['60', '60 mm'], ['70', '70 mm'], ['80', '80 mm'], ['100', '100 mm']];
export const HABILLAGES_EXT = ['Cornières', 'Bavette d’appui', 'Habillage de tableau', 'Habillage de linteau', 'Couvre-joint extérieur', 'Aucun habillage'];
export const TAPEES = [['100', '100 mm'], ['120', '120 mm'], ['140', '140 mm'], ['160', '160 mm'], ['180', '180 mm'], ['200', '200 mm'], ['220', '220 mm'], ['autre', 'Autre']];
/** Types d'ouverture (symboles normalisés, vue intérieure) */
/** Nature de l'intervention et position de pose (seules les positions compatibles avec le produit sont proposées) */
export const NATURES_POSE = [['neuf', 'Construction neuve'], ['depose_totale', 'Remplacement avec dépose totale'], ['renovation', 'Rénovation sur dormant existant'], ['depose_partielle', 'Remplacement partiel']];
export const POSITIONS_POSE = { applique_int: 'Applique intérieure', applique_ext: 'Applique extérieure', tunnel: 'Tunnel / tableau', feuillure: 'Feuillure', sous_linteau: 'Sous linteau', sous_linteau_inverse: 'Sous linteau inversé', facade: 'Façade', plafond: 'Plafond / sous dalle', sur_gonds: 'Sur gonds existants', precadre: 'Sur précadre', sur_rail: 'Sur rail', autre: 'Autre (préciser en remarque)' };
const POSES_PAR_GROUPE_ = {
  menuiserie: ['applique_int', 'applique_ext', 'tunnel', 'feuillure'], porte: ['applique_int', 'applique_ext', 'tunnel', 'feuillure'],
  garage: ['applique_int', 'tunnel', 'sous_linteau'], volet_roulant: ['sous_linteau', 'sous_linteau_inverse', 'facade', 'tunnel'],
  volet_battant: ['sur_gonds', 'precadre', 'sur_rail'], moustiquaire: ['applique_int', 'applique_ext', 'tunnel'], vitrage: [], autre: ['applique_int', 'applique_ext', 'tunnel', 'facade', 'plafond'],
};
const POSES_PAR_GROUPE = Object.fromEntries(Object.entries(POSES_PAR_GROUPE_).map(([g, l]) => [g, l.length ? [...l, 'autre'] : l]));
export const positionsPose = (f) => (POSES_PAR_GROUPE[f?.groupe] || []).map((k) => [k, POSITIONS_POSE[k]]);
export const TYPES_OUVERTURE = [['francaise', 'À la française (OF)'], ['oscillo', 'Oscillo-battant (OB)'], ['anglaise', 'À l’anglaise'], ['soufflet', 'À soufflet'], ['abattant', 'Abattant'], ['italienne', 'À l’italienne'], ['projection', 'À projection'], ['pivotant', 'Pivotant'], ['basculant', 'Basculant'], ['coulissant', 'Coulissant'], ['levant_coulissant', 'Levant-coulissant'], ['galandage', 'Galandage'], ['oscillo_coulissant', 'Oscillo-coulissant'], ['guillotine', 'À guillotine'], ['canadienne', 'À la canadienne'], ['australienne', 'À l’australienne'], ['accordeon', 'En accordéon'], ['fixe', 'Fixe']];
const ouvrantFrancais = (v) => ['francaise', 'anglaise', 'oscillo'].includes(v.type_ouverture);
const coulissante = (v) => ['coulissant', 'levant_coulissant', 'galandage'].includes(v.type_ouverture);
export const TYPES_COTE = [['tableau', 'Dimension tableau'], ['dos_dormant', 'Dos de dormant']];
const avecTypeCote = (v, f) => ['menuiserie', 'porte', 'volet_roulant', 'volet_battant', 'garage', 'moustiquaire', 'store_vertical', 'store_interieur', 'vitrage', 'autre'].includes(f.groupe);
const nomCote = (v, f) => (!avecTypeCote(v, f) ? '' : v.type_cote === 'dos_dormant' ? 'dos de dormant' : 'tableau');
/** Compositions de petits-bois (colonnes × rangées de carreaux, par vantail) */
export const PETITS_BOIS = [['', 'Aucun'], ['1x2', '2 carreaux (1 traverse)'], ['2x1', '2 carreaux (1 montant)'], ['2x2', '4 carreaux (croisillon)'], ['2x3', '6 carreaux (2 × 3)'], ['3x2', '6 carreaux (3 × 2)'], ['2x4', '8 carreaux (2 × 4)'], ['3x3', '9 carreaux (3 × 3)'], ['3x4', '12 carreaux (3 × 4)'], ['4x4', '16 carreaux (4 × 4)'], ['traverse_haute', 'Traverse haute (tiers supérieur)'], ['traverse_basse', 'Traverse basse (soubassement)']];
const FACADES = [['nord', 'Nord'], ['sud', 'Sud'], ['est', 'Est'], ['ouest', 'Ouest']];
export const MARQUES_MOTEUR = ['SOMFY', 'SIMU', 'Nice', 'Becker', 'Bubendorff', 'Autre'];

/* ---------- Familles (39) ---------- */
export const FAMILLES_METRE = [
  { k: 'fenetre_pvc', nom: 'Fenêtre PVC', groupe: 'menuiserie', d: { materiau: 'PVC', type_ouverture: 'francaise', vantaux: '2' } },
  { k: 'fenetre_alu', nom: 'Fenêtre aluminium', groupe: 'menuiserie', d: { materiau: 'Aluminium', type_ouverture: 'francaise', vantaux: '2' } },
  { k: 'fenetre_bois', nom: 'Fenêtre bois', groupe: 'menuiserie', d: { materiau: 'Bois', type_ouverture: 'francaise', vantaux: '2' } },
  { k: 'fenetre_mixte', nom: 'Fenêtre mixte bois / alu', groupe: 'menuiserie', d: { materiau: 'Mixte bois / alu', type_ouverture: 'francaise', vantaux: '2' } },
  { k: 'porte_fenetre', nom: 'Porte-fenêtre', groupe: 'menuiserie', d: { type_ouverture: 'francaise', vantaux: '2', seuil: 'alu' } },
  { k: 'coulissant', nom: 'Baie coulissante', groupe: 'menuiserie', d: { type_ouverture: 'coulissant', vantaux: '2', rails: '2' } },
  { k: 'galandage', nom: 'Coulissant à galandage', groupe: 'menuiserie', d: { type_ouverture: 'galandage', vantaux: '2', rails: '1' } },
  { k: 'chassis_fixe', nom: 'Châssis fixe', groupe: 'menuiserie', d: { type_ouverture: 'fixe', vantaux: '1' } },
  { k: 'oscillo', nom: 'Châssis oscillo-battant', groupe: 'menuiserie', d: { type_ouverture: 'oscillo', vantaux: '1' } },
  { k: 'forme_speciale', nom: 'Châssis cintré / forme spéciale', groupe: 'menuiserie', d: { type_ouverture: 'fixe', vantaux: '1', forme: 'cintree' } },
  { k: 'porte_entree', nom: 'Porte d’entrée', groupe: 'porte', d: { vantaux: '1' } },
  { k: 'porte_service', nom: 'Porte de service', groupe: 'porte', d: { vantaux: '1' } },
  { k: 'porte_interieure', nom: 'Porte intérieure', groupe: 'porte', d: { vantaux: '1' } },
  { k: 'garage_sectionnelle', nom: 'Porte de garage sectionnelle', groupe: 'garage', d: { config_garage: 'sectionnelle_plafond' } },
  { k: 'garage_enroulable', nom: 'Porte de garage enroulable', groupe: 'garage', d: { config_garage: 'enroulable' } },
  { k: 'garage_basculante', nom: 'Porte de garage basculante', groupe: 'garage', d: { config_garage: 'basculante' } },
  { k: 'volet_roulant', nom: 'Volet roulant', groupe: 'volet_roulant', d: { type_vr: 'renovation', manoeuvre: 'radio' } },
  { k: 'volet_battant', nom: 'Volets battants', groupe: 'volet_battant', d: { vantaux: '2', remplissage: 'plein' } },
  { k: 'volet_coulissant', nom: 'Volets coulissants', groupe: 'volet_battant', d: { vantaux: '1', remplissage: 'plein' } },
  { k: 'volet_pliant', nom: 'Volets pliants', groupe: 'volet_battant', d: { vantaux: '4', remplissage: 'persienne' } },
  { k: 'persienne', nom: 'Persiennes', groupe: 'volet_battant', d: { vantaux: '4', remplissage: 'persienne' } },
  { k: 'bso', nom: 'Brise-soleil orientable (BSO)', groupe: 'store_vertical', d: { type_store_v: 'bso', manoeuvre: 'radio' } },
  { k: 'store_banne', nom: 'Store banne', groupe: 'store_banne', d: { type_banne: 'traditionnel' } },
  { k: 'store_coffre', nom: 'Store coffre', groupe: 'store_banne', d: { type_banne: 'coffre_integral' } },
  { k: 'store_zip', nom: 'Store vertical / ZIP', groupe: 'store_vertical', d: { type_store_v: 'zip', manoeuvre: 'radio' } },
  { k: 'store_interieur', nom: 'Store intérieur', groupe: 'store_interieur', d: { type_store_int: 'enrouleur' } },
  { k: 'pergola_bio', nom: 'Pergola bioclimatique', groupe: 'pergola', d: { type_pergola: 'bioclimatique', implantation: 'adossee' } },
  { k: 'pergola_toile', nom: 'Pergola à toile rétractable', groupe: 'pergola', d: { type_pergola: 'toile', implantation: 'adossee' } },
  { k: 'pergola_fixe', nom: 'Pergola à toiture fixe', groupe: 'pergola', d: { type_pergola: 'toit_fixe', implantation: 'adossee' } },
  { k: 'moustiquaire', nom: 'Moustiquaire', groupe: 'moustiquaire', d: { type_moustiquaire: 'enroulable_verticale' } },
  { k: 'portail', nom: 'Portail', groupe: 'portail', d: { type_portail: 'battant', vantaux: '2' } },
  { k: 'portillon', nom: 'Portillon', groupe: 'portail', d: { type_portail: 'battant', vantaux: '1' } },
  { k: 'cloture', nom: 'Clôture', groupe: 'cloture', d: {} },
  { k: 'garde_corps', nom: 'Garde-corps', groupe: 'cloture', d: { garde_corps: 'oui' } },
  { k: 'motorisation', nom: 'Motorisation / automatisme', groupe: 'motorisation', d: { manoeuvre: 'radio' } },
  { k: 'vitrage', nom: 'Vitrage / remplacement de vitrage', groupe: 'vitrage', d: {} },
  { k: 'habillage', nom: 'Habillage, tapée, appui, bavette', groupe: 'habillage', d: {} },
  { k: 'depannage', nom: 'Dépannage / remplacement de pièce', groupe: 'depannage', d: {} },
  { k: 'store_veranda', nom: 'Store de véranda', groupe: 'store_banne', d: { type_banne: 'veranda' } },
  { k: 'toile_remplacement', nom: 'Remplacement de toile', groupe: 'toile', d: {} },
  { k: 'autre', nom: 'Autre produit sur mesure', groupe: 'autre', d: {} },
];
export const FAMILLE = Object.fromEntries(FAMILLES_METRE.map((f) => [f.k, f]));

export const GROUPES_NOMS = {
  menuiserie: 'Fenêtres et baies', porte: 'Portes', garage: 'Portes de garage', volet_roulant: 'Volets roulants', volet_battant: 'Volets battants, coulissants, persiennes',
  store_banne: 'Stores bannes', store_vertical: 'BSO et stores verticaux', store_interieur: 'Stores intérieurs', pergola: 'Pergolas', toile: 'Toiles de store', moustiquaire: 'Moustiquaires',
  portail: 'Portails et portillons', cloture: 'Clôtures et garde-corps', motorisation: 'Motorisations', vitrage: 'Vitrages', habillage: 'Habillages et accessoires', depannage: 'Dépannage', autre: 'Autres',
};

/* ---------- Conditions utiles ---------- */
const est = (...g) => (v, f) => g.includes(f.groupe);
const motorise = (v) => ['filaire', 'radio', 'solaire', 'hybride'].includes(v.manoeuvre);
const ouvrant = (v, f) => f.groupe === 'menuiserie' && !['fixe'].includes(v.type_ouverture);

/* ---------- Sections ---------- */
export const SECTIONS = {
  /* A. Fabricant et finition */
  finition: { titre: 'Fabricant et finition', champs: [
    { k: 'fournisseur', l: 'Fournisseur / fabricant', t: 'texte', suggestions: (f) => SUGGESTIONS_FOURNISSEURS[f.groupe] || [] },
    { k: 'gamme', l: 'Gamme / modèle', t: 'texte' },
    { k: 'materiau', l: 'Matériau', t: 'choix', o: MATERIAUX, si: (v, f) => !['store_interieur', 'depannage'].includes(f.groupe) },
    { k: 'bicolore', l: 'Coloration', t: 'choix', o: [['mono', 'Monocoloration'], ['bi', 'Bicoloration']] },
    { k: 'coloris_int', l: 'Coloris intérieur', t: 'ral', si: (v) => v.bicolore === 'bi' },
    { k: 'coloris_ext', l: (v, f) => (['store_banne', 'pergola', 'store_vertical'].includes(f.groupe) ? 'Coloris de l’armature (RAL)' : v.bicolore === 'bi' ? 'Coloris extérieur' : 'Coloris'), t: 'ral' },
    { k: 'finition', l: 'Finition', t: 'choix', o: FINITIONS },
    { k: 'plaxage', l: 'Plaxage / décor bois', t: 'texte', si: (v) => ['PVC'].includes(v.materiau) },
    { k: 'capotage', l: 'Capotage aluminium', t: 'choix', o: OUI_NON, si: (v, f) => f.groupe === 'menuiserie' && ['PVC', 'Bois'].includes(v.materiau) },
    { k: 'couleur_accessoires', l: 'Couleur des accessoires', t: 'texte' },
    { k: 'couleur_joints', l: 'Couleur des joints', t: 'choix', o: ['Noir', 'Gris', 'Blanc', 'Beige'], si: est('menuiserie', 'porte') },
    { k: 'couleur_poignees', l: 'Couleur des poignées', t: 'texte', si: est('menuiserie', 'porte', 'portail') },
    { k: 'couleur_caches', l: 'Couleur des caches et embouts', t: 'texte', si: est('menuiserie', 'volet_roulant', 'store_vertical') },
    { k: 'couleur_coffre_lames', l: 'Couleur coulisses / coffre / lames', t: 'texte', si: est('volet_roulant', 'store_vertical', 'garage', 'store_banne') },
  ] },

  /* B. Dimensions (en mm) */
  dimensions: { titre: 'Cotes (mm)', champs: [
    { k: 'type_cote', l: 'Prise de cote', t: 'choix', req: true, o: TYPES_COTE, si: avecTypeCote },
    { k: 'largeur_tableau', l: (v, f) => (f.groupe === 'cloture' ? 'Longueur totale' : `Largeur ${nomCote(v, f)}`), t: 'mm', req: true, si: (v, f) => !['store_banne', 'pergola', 'depannage', 'habillage'].includes(f.groupe) },
    { k: 'hauteur_tableau', l: (v, f) => `Hauteur ${nomCote(v, f)}`, t: 'mm', req: true, si: (v, f) => !['store_banne', 'pergola', 'depannage', 'habillage'].includes(f.groupe) },
  ] },
  cotes_complementaires: { titre: 'Cotes complémentaires (facultatif)', replie: true, champs: [
    { k: 'largeur_hors_tout', l: 'Largeur hors tout', t: 'mm', si: (v, f) => !['cloture', 'depannage'].includes(f.groupe) },
    { k: 'hauteur_hors_tout', l: 'Hauteur hors tout', t: 'mm', si: (v, f) => !['cloture', 'depannage', 'store_banne'].includes(f.groupe) },
    { k: 'largeur_passage', l: 'Largeur de passage utile', t: 'mm', si: est('porte', 'garage', 'portail') },
    { k: 'hauteur_passage', l: 'Hauteur de passage utile', t: 'mm', si: est('porte', 'garage', 'store_banne') },
    { k: 'largeur_haute', l: 'Largeur en haut', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'largeur_milieu', l: 'Largeur au milieu', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'largeur_basse', l: 'Largeur en bas', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'hauteur_gauche', l: 'Hauteur à gauche', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'hauteur_centre', l: 'Hauteur au centre', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'hauteur_droite', l: 'Hauteur à droite', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'volet_battant', 'store_vertical', 'moustiquaire') },
    { k: 'diagonale_1', l: 'Diagonale 1', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'garage') },
    { k: 'diagonale_2', l: 'Diagonale 2', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'garage') },
    { k: 'faux_aplomb', l: 'Faux aplomb', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'garage', 'portail') },
    { k: 'faux_niveau', l: 'Faux niveau', t: 'mm', groupe: 'controle', si: est('menuiserie', 'porte', 'garage', 'portail', 'cloture') },
    { k: 'profondeur_tableau', l: 'Profondeur du tableau', t: 'mm', si: est('menuiserie', 'porte', 'volet_roulant', 'garage', 'store_vertical', 'moustiquaire') },
    { k: 'epaisseur_doublage', l: 'Épaisseur de doublage', t: 'mm', si: est('menuiserie', 'porte') },
    { k: 'reservation', l: 'Réservation', t: 'mm', si: est('menuiserie', 'porte', 'volet_roulant', 'garage') },
    { k: 'jeu_pose', l: 'Jeu de pose', t: 'mm', si: est('menuiserie', 'porte', 'garage') },
    { k: 'retrait', l: 'Retrait ou dépassement', t: 'mm', si: est('menuiserie', 'volet_roulant', 'store_vertical') },
    { k: 'hauteur_allege', l: 'Hauteur d’allège', t: 'mm', si: est('menuiserie') },
    { k: 'hauteur_sous_linteau', l: 'Hauteur sous linteau', t: 'mm', si: est('menuiserie', 'porte', 'garage', 'volet_roulant') },
    { k: 'hauteur_sous_plafond', l: 'Hauteur sous plafond', t: 'mm', si: est('garage', 'store_interieur', 'pergola') },
    { k: 'seuil_fini', l: 'Seuil fini', t: 'mm', si: (v, f) => f.groupe === 'porte' || f.k === 'porte_fenetre' || ['coulissant', 'galandage'].includes(f.k) },
    { k: 'niveau_sol_fini', l: 'Niveau de sol fini', t: 'mm', si: (v, f) => ['porte', 'garage', 'portail'].includes(f.groupe) || f.k === 'porte_fenetre' },
  ] },

  /* C. Type de pose */
  pose: { titre: 'Type de pose', champs: [
    { k: 'type_pose', l: 'Nature de l’intervention', t: 'choix', req: true, o: NATURES_POSE },
    { k: 'position_pose', l: 'Position de pose', t: 'choix', req: true, o: (v, f) => positionsPose(f), si: (v, f) => positionsPose(f).length > 0 },
    { k: 'epaisseur_dormant', l: 'Épaisseur du dormant existant (mm)', t: 'mm', si: (v) => ['renovation', 'depose_partielle'].includes(v.type_pose) },
    { k: 'etat_dormant', l: 'État du dormant existant', t: 'choix', o: ['Sain', 'À traiter', 'Dégradé'], si: (v) => v.type_pose === 'renovation' },
    { k: 'conditions_depose', l: 'Conditions de dépose', t: 'texte', si: (v) => ['depose_totale', 'depose_partielle'].includes(v.type_pose) },
    // Rénovation : ailes de recouvrement et habillages extérieurs
    { k: 'ailes_recouvrement', l: 'Ailes de recouvrement', t: 'choix', req: true, o: AILES, si: (v, f) => renov(v) && menuisPorte(f) },
    { k: 'ailes_cotes', l: 'Ailes sur', t: 'choix', o: [['3', '3 côtés (sans appui)'], ['4', '4 côtés']], si: (v, f) => renov(v) && menuisPorte(f) && v.ailes_recouvrement && v.ailes_recouvrement !== 'sans' },
    { k: 'habillage_ext', l: 'Habillages extérieurs', t: 'multi', o: HABILLAGES_EXT, si: (v, f) => renov(v) && menuisPorte(f) },
    { k: 'habillage_ext_dim', l: 'Dimensions des habillages', t: 'texte', placeholder: 'Ex. : cornière 20 × 40 sur 3 côtés, bavette 25 × 25 × 50', si: (v, f) => renov(v) && menuisPorte(f) && (v.habillage_ext || []).some((x) => x !== 'Aucun habillage') },
    { k: 'habillage_coloris', l: 'Coloris des habillages', t: 'choix', o: ['Identique à la menuiserie', 'Autre (préciser en remarque)'], si: (v, f) => renov(v) && menuisPorte(f) && (v.habillage_ext || []).some((x) => x !== 'Aucun habillage') },
    // Neuf : tapées d'isolation
    { k: 'epaisseur_tapees', l: 'Épaisseur des tapées d’isolation', t: 'choix', req: true, o: TAPEES, si: (v, f) => v.type_pose === 'neuf' && menuisPorte(f) },
    { k: 'tapees_autre', l: 'Épaisseur des tapées (mm)', t: 'mm', req: true, si: (v, f) => v.type_pose === 'neuf' && menuisPorte(f) && v.epaisseur_tapees === 'autre' },
  ] },

  /* D. Support et environnement */
  support: { titre: 'Support et environnement', replie: true, champs: [
    { k: 'support', l: 'Support', t: 'multi', o: ['Béton', 'Parpaing', 'Brique', 'Pierre', 'Bois', 'Ossature métallique', 'Placo', 'ITE'] },
    { k: 'etat_support', l: 'État et solidité du support', t: 'choix', o: ['Bon', 'Moyen', 'À reprendre'] },
    { k: 'epaisseur_mur', l: 'Épaisseur du mur (mm)', t: 'mm' },
    { k: 'isolation', l: 'Isolation', t: 'choix', o: ['Intérieure', 'Extérieure', 'Aucune', 'Inconnue'] },
    { k: 'obstacles', l: 'Obstacles (descentes, luminaires, gaines…)', t: 'texte' },
    { k: 'reseaux_elec', l: 'Réseaux électriques à proximité', t: 'choix', o: OUI_NON },
    { k: 'canalisations', l: 'Canalisations à proximité', t: 'choix', o: OUI_NON },
    { k: 'exposition_vent', l: 'Exposition au vent', t: 'choix', o: ['Faible', 'Moyenne', 'Forte'] },
    { k: 'exposition_marine', l: 'Exposition marine', t: 'choix', o: OUI_NON },
    { k: 'copropriete', l: 'Contraintes de copropriété', t: 'choix', o: OUI_NON },
    { k: 'accessibilite_pmr', l: 'Exigence d’accessibilité (PMR)', t: 'choix', o: OUI_NON, si: est('menuiserie', 'porte') },
    { k: 'maconnerie', l: 'Travaux de maçonnerie nécessaires', t: 'choix', o: OUI_NON },
    { k: 'reprises', l: 'Reprises plâtre ou peinture', t: 'choix', o: OUI_NON },
    { k: 'acces_pose', l: 'Accès livraison et pose', t: 'texte' },
  ] },

  /* Fenêtres et baies */
  configuration: { titre: 'Configuration', champs: [
    { k: 'type_ouverture', l: 'Type d’ouverture', t: 'ouverture', req: true, o: TYPES_OUVERTURE },
    { k: 'vantaux', l: 'Vantaux', t: 'choix', o: ['1', '2', '3', '4', '5', '6'], si: (v) => v.type_ouverture !== 'fixe' },
    { k: 'forme', l: 'Forme', t: 'choix', o: [['rectangulaire', 'Rectangulaire'], ['cintree', 'Cintrée'], ['trapeze', 'Trapèze'], ['triangle', 'Triangle'], ['oeil_de_boeuf', 'Œil-de-bœuf']] },
    { k: 'imposte', l: 'Imposte', t: 'choix', o: [['non', 'Non'], ['fixe', 'Fixe'], ['ouvrante', 'Ouvrante']] },
    { k: 'hauteur_imposte', l: 'Hauteur d’imposte (mm)', t: 'mm', si: (v) => v.imposte && v.imposte !== 'non' },
    { k: 'vantaux_fixes', l: (v) => (coulissante(v) ? 'Répartition : vantaux fixes' : 'Parties fixes (les autres vantaux ouvrent)'), t: 'multi', o: (v) => Array.from({ length: Number(v.vantaux) || 1 }, (_, i) => [String(i + 1), `Vantail ${i + 1}${i === 0 ? ' (gauche)' : i === Number(v.vantaux) - 1 ? ' (droite)' : ''}`]), si: (v) => Number(v.vantaux) >= 2 && v.type_ouverture !== 'fixe' },
    { k: 'allege_fixe', l: 'Allège fixe', t: 'choix', o: OUI_NON },
    { k: 'hauteur_allege_fixe', l: 'Hauteur de l’allège fixe (mm)', t: 'mm', si: (v) => v.allege_fixe === 'oui' },
    { k: 'fixe_lateral', l: 'Fixe latéral', t: 'choix', o: [['non', 'Non'], ['g', 'À gauche'], ['d', 'À droite'], ['gd', 'Des deux côtés']] },
    { k: 'largeur_fixe_lateral', l: 'Largeur du fixe latéral (mm)', t: 'mm', si: (v) => v.fixe_lateral && v.fixe_lateral !== 'non' },
    { k: 'petits_bois', l: 'Petits-bois (composition par vantail)', t: 'liste', o: PETITS_BOIS.filter(([k]) => k) },
    { k: 'type_petits_bois', l: 'Type de petits-bois', t: 'choix', o: [['incorpores', 'Incorporés au vitrage'], ['colles', 'Collés'], ['meneaux', 'Meneaux / traverses réels']], si: (v) => !!v.petits_bois },
  ] },
  ouverture: { titre: 'Ouverture', si: ouvrant, champs: [
    { k: 'vue', l: 'Sens lu en vue', t: 'choix', req: true, o: [['interieure', 'Intérieure (usage pour les fenêtres)'], ['exterieure', 'Extérieure']] },
    { k: 'sens', l: (v) => (Number(v.vantaux) > 1 ? 'Sens de l’ouvrant principal (côté des paumelles)' : 'Sens d’ouverture'), t: 'choix', req: true, o: SENS_FR, si: (v) => ouvrantFrancais(v) },
    { k: 'ouverture_vers', l: 'Ouverture', t: 'choix', o: [['interieure', 'Vers l’intérieur'], ['exterieure', 'Vers l’extérieur']], si: (v) => v.type_ouverture === 'francaise' },
    { k: 'sens_coulissement', l: 'Sens de coulissement', t: 'choix', req: true, o: [['central', 'Les deux vantaux (vers le centre)'], ['g', 'Un vantail, vers la gauche'], ['d', 'Un vantail, vers la droite']], si: (v) => coulissante(v) || v.type_ouverture === 'accordeon' },
    { k: 'epaisseur_cloison', l: 'Épaisseur de cloison disponible (mm)', t: 'mm', req: true, si: (v) => v.type_ouverture === 'galandage' },
    { k: 'refoulement_dispo', l: 'Refoulement disponible (mm)', t: 'mm', si: (v) => coulissante(v) },
    { k: 'gaines', l: 'Gaines ou canalisations dans la cloison / le refoulement', t: 'choix', o: OUI_NON, si: (v) => v.type_ouverture === 'galandage' },
    { k: 'rails', l: 'Nombre de rails', t: 'choix', o: ['1', '2', '3'], si: (v) => ['coulissant', 'levant_coulissant', 'galandage'].includes(v.type_ouverture) },
    { k: 'vantail_principal', l: 'Ouvrant principal (celui qui porte la poignée)', t: 'choix', req: true, o: [['g', 'À gauche'], ['d', 'À droite']], si: (v) => Number(v.vantaux) > 1 && v.type_ouverture === 'oscillo_coulissant' },
    { k: 'vantail_service', l: 'Vantail de service', t: 'choix', o: [['g', 'À gauche'], ['d', 'À droite']], si: (v) => Number(v.vantaux) > 1 && coulissante(v) },
  ] },
  profiles: { titre: 'Profilés et accessoires', replie: true, champs: [
    { k: 'dormant', l: 'Type de dormant', t: 'choix', o: [['renovation', 'Rénovation'], ['neuf', 'Neuf']] },
    { k: 'parcloses', l: 'Parcloses', t: 'choix', o: ['Droites', 'Arrondies', 'Carrées'] },
    { k: 'seuil', l: 'Seuil', t: 'choix', o: [['standard', 'Standard'], ['alu', 'Aluminium'], ['pmr', 'PMR']], si: (v, f) => f.k === 'porte_fenetre' || ['coulissant', 'galandage'].includes(f.k) },
    { k: 'poignee', l: 'Poignée', t: 'choix', o: ['Standard', 'Sécurisée', 'À clé'] },
    { k: 'accessoires_menuiserie', l: 'Accessoires', t: 'multi', o: ['Ferrures renforcées', 'Paumelles', 'Serrure', 'Frein d’ouverture', 'Limiteur d’ouverture', 'Entrée d’air', 'Habillage périphérique'] },
  ] },
  vitrage: { titre: 'Vitrage', replie: true, si: (v, f) => ['menuiserie', 'vitrage', 'porte'].includes(f.groupe), champs: [
    { k: 'type_vitrage', l: 'Vitrage', t: 'choix', o: [['double', 'Double'], ['triple', 'Triple'], ['simple', 'Simple'], ['sans', 'Sans vitrage']] },
    { k: 'composition', l: 'Composition', t: 'texte', placeholder: 'Ex. : 44.2 / 16 / 4' },
    { k: 'options_vitrage', l: 'Options', t: 'multi', o: ['Feuilleté sécurité', 'Retardateur d’effraction', 'Acoustique', 'Contrôle solaire', 'Dépoli / granité / imprimé', 'Gaz argon'] },
    { k: 'intercalaire', l: 'Intercalaire Warm Edge', t: 'choix', o: ['Noir', 'Gris', 'Autre'] },
    { k: 'epaisseur_vitrage', l: 'Épaisseur totale (mm)', t: 'mm' },
    { k: 'performances', l: 'Traitement et performances déclarées', t: 'texte' },
  ] },

  /* Volets roulants */
  volet_roulant: { titre: 'Volet roulant', champs: [
    { k: 'type_vr', l: 'Type de volet', t: 'liste', req: true, o: [['traditionnel', 'Traditionnel'], ['renovation', 'Rénovation'], ['monobloc', 'Monobloc'], ['bloc_baie', 'Bloc-baie'], ['tunnel', 'Coffre tunnel / Titan'], ['sous_linteau', 'Sous linteau'], ['sous_linteau_inverse', 'Sous linteau inversé'], ['applique_facade', 'En applique façade'], ['toiture', 'Volet de toiture'], ['securite', 'Volet de sécurité']] },
    { k: 'tablier', l: 'Tablier', t: 'choix', o: ['Aluminium', 'PVC', 'Aluminium extrudé', 'Lames isolées'] },
    { k: 'lame', l: 'Type et hauteur de lame', t: 'texte' },
    { k: 'options_tablier', l: 'Options du tablier', t: 'multi', o: ['Ajourage', 'Lame finale renforcée', 'Verrous automatiques', 'Verrous renforcés', 'Antirelevage'] },
    { k: 'forme_coffre', l: 'Coffre', t: 'choix', o: ['Pan coupé', 'Quart-de-rond', 'Arrondi', 'Carré'] },
    { k: 'taille_coffre', l: 'Taille du coffre (mm)', t: 'mm' },
    { k: 'position_coffre', l: 'Coffre', t: 'choix', o: [['interieur', 'Intérieur'], ['exterieur', 'Extérieur']] },
    { k: 'enroulement', l: 'Enroulement', t: 'choix', o: [['interieur', 'Intérieur'], ['exterieur', 'Extérieur']] },
    { k: 'face_visite', l: 'Face de visite', t: 'choix', o: ['Intérieure', 'Extérieure', 'Dessous'] },
    { k: 'coulisse', l: 'Coulisses', t: 'choix', o: ['Standard', 'Renforcée', 'Avec aile'] },
    { k: 'position_coulisses', l: 'Coulisses posées', t: 'choix', o: ['En tableau', 'En façade'] },
    { k: 'retombee_linteau', l: 'Retombée du linteau (mm)', t: 'mm' },
    { k: 'profondeur_sous_linteau', l: 'Profondeur sous linteau (mm)', t: 'mm' },
    { k: 'reservation_coffre', l: 'Réservation pour coffre (mm)', t: 'mm', si: (v) => ['traditionnel', 'tunnel'].includes(v.type_vr) },
  ] },

  /* Volets battants, coulissants, pliants, persiennes */
  volet_battant: { titre: 'Volet', champs: [
    { k: 'remplissage', l: 'Remplissage', t: 'choix', o: [['plein', 'Plein'], ['persienne', 'Persienné'], ['semi', 'Semi-persienné'], ['lames_orientables', 'Lames orientables']] },
    { k: 'vantaux', l: 'Vantaux', t: 'choix', o: ['1', '2', '3', '4', '6'] },
    { k: 'barres', l: 'Barres et écharpes', t: 'choix', o: ['Barres', 'Barres et écharpes (Z)', 'Sans'] },
    { k: 'ferrures', l: 'Ferrures', t: 'multi', o: ['Pentures', 'Contre-pentures', 'Arrêts de volet', 'Espagnolette', 'Serrure'] },
    { k: 'gonds', l: 'Gonds', t: 'choix', o: [['existants', 'Pose sur gonds existants'], ['neufs', 'Gonds neufs'], ['precadre', 'Avec précadre']] },
    { k: 'entraxe_gonds', l: 'Dimensions des gonds et entraxes', t: 'texte', si: (v) => v.gonds === 'existants' },
    { k: 'repli', l: 'Repli / refoulement', t: 'choix', req: true, o: [['g', 'À gauche'], ['d', 'À droite'], ['g_d', 'Des deux côtés']] },
    { k: 'refoulement', l: 'Refoulement', t: 'choix', o: ['Sur façade', 'En tableau'] },
    { k: 'espace_repli', l: 'Espace disponible pour le repli (mm)', t: 'mm' },
    { k: 'obstacles_facade', l: 'Obstacles en façade (moustiquaire, garde-corps…)', t: 'texte' },
  ] },

  /* Portes */
  porte: { titre: 'Porte', champs: [
    { k: 'vitrage_porte', l: 'Porte', t: 'choix', o: ['Pleine', 'Vitrée', 'Semi-vitrée'] },
    { k: 'construction', l: 'Construction', t: 'choix', o: ['Monobloc', 'Panneau'] },
    { k: 'vantaux', l: 'Vantaux', t: 'choix', o: ['1', '2'] },
    { k: 'complements', l: 'Compléments', t: 'multi', o: ['Tierce latérale', 'Fixe latéral', 'Imposte'] },
    { k: 'vue', l: 'Sens lu en vue', t: 'choix', req: true, o: [['interieure', 'Intérieure'], ['exterieure', 'Extérieure (usage pour les portes d’entrée)']] },
    { k: 'sens', l: (v) => (Number(v.vantaux) > 1 ? 'Sens de l’ouvrant principal' : 'Sens d’ouverture'), t: 'choix', req: true, o: SENS_FR },
    { k: 'ouverture_vers', l: 'Ouverture', t: 'choix', o: [['interieure', 'Vers l’intérieur'], ['exterieure', 'Vers l’extérieur']] },
    { k: 'serrure', l: 'Serrure', t: 'choix', o: ['3 points', '5 points', '7 points', 'À relevage', 'Automatique', 'Motorisée'], si: (v, f) => f.k !== 'porte_interieure' },
    { k: 'cylindre', l: 'Cylindre', t: 'choix', o: ['Standard', 'Sécurité'], si: (v, f) => f.k !== 'porte_interieure' },
    { k: 'poignee_porte', l: 'Côté extérieur', t: 'choix', o: ['Bouton', 'Béquille', 'Barre de tirage'] },
    { k: 'acces_securite', l: 'Contrôle d’accès', t: 'multi', o: ['Visiophone', 'Digicode', 'Lecteur d’empreinte', 'Gâche électrique', 'Judas', 'Ferme-porte'], si: (v, f) => f.k !== 'porte_interieure' },
    { k: 'seuil', l: 'Seuil', t: 'choix', o: [['standard', 'Standard'], ['pmr', 'PMR']] },
    { k: 'paumelles', l: 'Paumelles', t: 'choix', o: ['Visibles', 'Invisibles'] },
  ] },

  /* Portes de garage */
  garage: { titre: 'Porte de garage', champs: [
    { k: 'config_garage', l: 'Configuration', t: 'choix', req: true, o: [['sectionnelle_plafond', 'Sectionnelle plafond'], ['sectionnelle_laterale', 'Sectionnelle latérale'], ['enroulable', 'Enroulable'], ['basculante', 'Basculante'], ['battante', 'Battante'], ['coulissante', 'Coulissante']] },
    { k: 'retombee_linteau', l: 'Retombée de linteau (mm)', t: 'mm', req: true, si: (v) => ['sectionnelle_plafond', 'enroulable', 'basculante'].includes(v.config_garage) },
    { k: 'ecoincon_g', l: 'Écoinçon gauche (mm)', t: 'mm' },
    { k: 'ecoincon_d', l: 'Écoinçon droit (mm)', t: 'mm' },
    { k: 'refoulement_plafond', l: 'Refoulement plafond / profondeur disponible (mm)', t: 'mm', req: true, si: (v) => ['sectionnelle_plafond', 'basculante'].includes(v.config_garage) },
    { k: 'refoulement_lateral', l: 'Refoulement latéral (mm)', t: 'mm', req: true, si: (v) => ['sectionnelle_laterale', 'coulissante'].includes(v.config_garage) },
    { k: 'pente_plafond', l: 'Pente du plafond', t: 'texte' },
    { k: 'options_garage', l: 'Options', t: 'multi', o: ['Portillon intégré', 'Hublots', 'Grilles de ventilation', 'Déverrouillage extérieur', 'Manœuvre de secours', 'Cellules de sécurité', 'Feu clignotant', 'Digicode'] },
    { k: 'finition_panneaux', l: 'Finition et rainurage', t: 'texte' },
    { k: 'obstacles_refoulement', l: 'Poutres, gaines ou luminaires gênant le refoulement', t: 'texte' },
  ] },

  /* Stores bannes et coffres */
  store_banne: { titre: 'Store', champs: [
    { k: 'type_banne', l: 'Type', t: 'choix', o: [['coffre_integral', 'Coffre intégral'], ['semi_coffre', 'Semi-coffre'], ['monobloc', 'Monobloc'], ['traditionnel', 'Traditionnel'], ['veranda', 'Store de véranda']] },
    { k: 'largeur_totale', l: 'Largeur totale (mm)', t: 'mm', req: true },
    { k: 'avancee', l: 'Avancée / projection (mm)', t: 'mm', req: true },
    { k: 'hauteur_pose', l: 'Hauteur de pose (mm)', t: 'mm', req: true },
    { k: 'inclinaison', l: 'Inclinaison (°)', t: 'nombre' },
    { k: 'nb_bras', l: 'Nombre de bras', t: 'choix', o: ['2', '3', '4', '5', '6'] },
    { k: 'pose_store', l: 'Pose', t: 'choix', req: true, o: ['Façade', 'Plafond', 'Sous dalle', 'Chevrons'] },
    { k: 'fixations', l: 'Platines et emplacement des fixations', t: 'texte', req: true },
    { k: 'toile', l: 'Toile', t: 'toile' },
    { k: 'type_toile', l: 'Type de toile', t: 'choix', o: ['Acrylique', 'Microperforée', 'Imperméable'] },
    { k: 'lambrequin', l: 'Lambrequin', t: 'choix', o: ['Sans', 'Fixe', 'Déroulable'] },
    { k: 'options_store', l: 'Options', t: 'multi', o: ['Capteur vent', 'Capteur soleil', 'Capteur pluie', 'Éclairage LED', 'Manœuvre de secours', 'Gouttière'] },
    { k: 'debattement', l: 'Obstacles et débattement disponible', t: 'texte' },
  ] },

  /* BSO, ZIP */
  store_vertical: { titre: 'Store', champs: [
    { k: 'type_store_v', l: 'Type', t: 'choix', o: [['bso', 'BSO'], ['zip', 'ZIP'], ['screen', 'Screen à câbles']] },
    { k: 'pose_store_v', l: 'Pose', t: 'choix', req: true, o: ['Tableau', 'Façade', 'Plafond'] },
    { k: 'lames_toile', l: 'Lames (référence, coloris)', t: 'texte', si: (v) => v.type_store_v === 'bso' },
    { k: 'toile', l: 'Toile', t: 'toile', si: (v) => v.type_store_v !== 'bso' },
    { k: 'guidage', l: 'Guidage', t: 'choix', o: ['Coulisses', 'Câbles'] },
    { k: 'coffre_store', l: 'Coffre', t: 'choix', o: ['Apparent', 'Intégré', 'Sans'] },
    { k: 'retombee_linteau', l: 'Retombée du linteau (mm)', t: 'mm' },
  ] },

  /* Stores intérieurs */
  store_interieur: { titre: 'Store intérieur', champs: [
    { k: 'type_store_int', l: 'Type', t: 'choix', o: [['enrouleur', 'Enrouleur'], ['venitien', 'Vénitien'], ['californien', 'Californien'], ['plisse', 'Plissé'], ['duette', 'Duette'], ['jour_nuit', 'Jour / nuit'], ['bateau', 'Bateau'], ['sans_percage', 'Sans perçage']] },
    { k: 'tissu', l: 'Tissu (marque, référence)', t: 'texte', placeholder: 'Ex. : Bandalux…' },
    { k: 'opacite', l: 'Opacité', t: 'choix', o: ['Transparent', 'Tamisant', 'Occultant'] },
    { k: 'pose_store_int', l: 'Pose', t: 'choix', req: true, o: ['Mur', 'Plafond', 'Sur ouvrant'] },
    { k: 'cote_manoeuvre', l: 'Côté manœuvre', t: 'choix', req: true, o: COTES },
    { k: 'commande_int', l: 'Commande', t: 'choix', o: ['Chaînette', 'Motorisation'] },
    { k: 'obstacles_int', l: 'Encombrement, obstacles et poignées', t: 'texte' },
  ] },

  /* Moustiquaires */
  moustiquaire: { titre: 'Moustiquaire', champs: [
    { k: 'type_moustiquaire', l: 'Type', t: 'choix', o: [['enroulable_verticale', 'Enroulable verticale'], ['enroulable_laterale', 'Enroulable latérale'], ['plissee', 'Plissée'], ['coulissante', 'Coulissante'], ['battante', 'Battante'], ['fixe', 'Fixe']] },
    { k: 'pose_moustiquaire', l: 'Pose', t: 'choix', o: ['Tableau', 'Façade'] },
    { k: 'refoulement_m', l: 'Côté de refoulement / sens', t: 'choix', req: true, o: COTES, si: (v) => ['enroulable_laterale', 'plissee', 'coulissante', 'battante'].includes(v.type_moustiquaire) },
    { k: 'toile_m', l: 'Type de toile', t: 'choix', o: ['Standard', 'Anti-pollen', 'Renforcée animaux'] },
    { k: 'encombrement', l: 'Encombrement coffre et coulisses', t: 'texte' },
    { k: 'compatibilite', l: 'Compatibilité poignée et volet existant', t: 'choix', o: [['ok', 'Vérifiée'], ['a_verifier', 'À vérifier']] },
  ] },

  /* Pergolas */
  pergola: { titre: 'Pergola', champs: [
    { k: 'type_pergola', l: 'Type', t: 'choix', o: [['bioclimatique', 'Bioclimatique'], ['toile', 'Toile rétractable'], ['toit_fixe', 'Toiture fixe']] },
    { k: 'implantation', l: 'Implantation', t: 'choix', req: true, o: [['adossee', 'Adossée'], ['autoportee', 'Autoportée'], ['entre_murs', 'Entre murs']] },
    { k: 'largeur', l: 'Largeur (mm)', t: 'mm', req: true },
    { k: 'profondeur', l: 'Profondeur (mm)', t: 'mm', req: true },
    { k: 'hauteur_totale', l: 'Hauteur totale (mm)', t: 'mm', req: true },
    { k: 'hauteur_sous_poutre', l: 'Hauteur sous poutre (mm)', t: 'mm' },
    { k: 'nb_poteaux', l: 'Nombre de poteaux', t: 'choix', o: ['0', '1', '2', '3', '4', '6'] },
    { k: 'entraxe_poteaux', l: 'Implantation / distance entre poteaux', t: 'texte' },
    { k: 'deport', l: 'Déport (mm)', t: 'mm' },
    { k: 'pente', l: 'Pente', t: 'texte' },
    { k: 'debord_toiture', l: 'Hauteur sous débord de toiture (mm)', t: 'mm', si: (v) => v.implantation === 'adossee' },
    { k: 'fixations_murales', l: 'Fixations murales', t: 'texte', req: true, si: (v) => v.implantation !== 'autoportee' },
    { k: 'fixations_sol', l: 'Fixations au sol / fondations', t: 'texte', req: true },
    { k: 'sens_lames', l: 'Sens des lames / ouverture', t: 'texte', si: (v) => v.type_pergola === 'bioclimatique' },
    { k: 'options_pergola', l: 'Options', t: 'multi', o: ['Lames orientables', 'Lames rétractables', 'Zones indépendantes', 'Éclairage LED', 'Stores ZIP latéraux', 'Parois vitrées', 'Chauffage', 'Capteur pluie', 'Capteur vent', 'Domotique'] },
    { k: 'coloris_lames', l: 'Coloris des lames', t: 'texte', si: (v) => v.type_pergola !== 'toile' },
    { k: 'toile', l: 'Toile', t: 'toile', si: (v) => v.type_pergola === 'toile' },
    { k: 'refoulement_toile', l: 'Sens de refoulement de la toile', t: 'choix', o: [['mur', 'Vers le mur'], ['avant', 'Vers l’avant'], ['g', 'Vers la gauche'], ['d', 'Vers la droite']], si: (v) => v.type_pergola === 'toile' },
    { k: 'evacuation', l: 'Évacuation des eaux / position des descentes', t: 'texte', req: true },
  ] },

  /* Remplacement de toile */
  toile: { titre: 'Remplacement de toile', champs: [
    { k: 'produit_support', l: 'Sur quel produit', t: 'choix', req: true, o: [['store_banne', 'Store banne / traditionnel'], ['store_coffre', 'Store coffre'], ['store_veranda', 'Store de véranda'], ['store_vertical', 'Store vertical / ZIP'], ['pergola', 'Pergola à toile']] },
    { k: 'marque_store', l: 'Marque et modèle du store existant', t: 'texte' },
    { k: 'largeur_toile', l: 'Largeur de toile (mm)', t: 'mm', req: true },
    { k: 'avancee_toile', l: (v) => (v.produit_support === 'store_vertical' ? 'Hauteur de toile (mm)' : 'Avancée / longueur de toile (mm)'), t: 'mm', req: true },
    { k: 'toile', l: 'Toile', t: 'toile', req: true },
    { k: 'lambrequin', l: 'Lambrequin', t: 'choix', o: ['Sans', 'Droit', 'Vagues', 'Déroulable'] },
    { k: 'confection', l: 'Confection (fourreau, ourlet, jonc, laize…)', t: 'texte' },
  ] },

  /* Portails, portillons */
  portail: { titre: 'Portail', champs: [
    { k: 'type_portail', l: 'Type', t: 'choix', req: true, o: [['battant', 'Battant'], ['coulissant', 'Coulissant'], ['autoportant', 'Autoportant'], ['telescopique', 'Télescopique']] },
    { k: 'vantaux', l: 'Vantaux', t: 'choix', o: ['1', '2'] },
    { k: 'remplissage_p', l: 'Remplissage', t: 'choix', o: ['Plein', 'Ajouré', 'Semi-ajouré'] },
    { k: 'forme_p', l: 'Forme', t: 'choix', o: ['Droit', 'Bombé', 'Chapeau de gendarme'] },
    { k: 'motif', l: 'Motif / remplissage / barreaux', t: 'texte' },
    { k: 'pente_terrain', l: 'Pente du terrain', t: 'texte', req: true },
    { k: 'sens_p', l: (v) => (['coulissant', 'autoportant', 'telescopique'].includes(v.type_portail) ? 'Refoulement' : 'Ouverture'), t: 'choix', req: true, o: [['g', 'Vers la gauche'], ['d', 'Vers la droite'], ['int', 'Vers l’intérieur'], ['ext', 'Vers l’extérieur']] },
    { k: 'degagement', l: 'Dégagement disponible (mm)', t: 'mm', req: true },
    { k: 'piliers', l: 'Piliers et entraxe', t: 'texte' },
    { k: 'accessoires_p', l: 'Accessoires', t: 'multi', o: ['Gonds', 'Serrure', 'Butées', 'Arrêts', 'Photocellules', 'Feu clignotant', 'Digicode', 'Interphone'] },
    { k: 'fixation', l: 'Type de fixation / support', t: 'texte', req: true },
  ] },

  /* Clôtures, garde-corps */
  cloture: { titre: 'Clôture / garde-corps', champs: [
    { k: 'remplissage_c', l: 'Remplissage', t: 'choix', o: ['Plein', 'Ajouré', 'Semi-ajouré', 'Barreaux', 'Verre'] },
    { k: 'nb_poteaux', l: 'Nombre de poteaux', t: 'nombre' },
    { k: 'entraxe', l: 'Entraxe des poteaux (mm)', t: 'mm' },
    { k: 'pente_terrain', l: 'Pente du terrain', t: 'texte' },
    { k: 'fixation', l: 'Type de fixation / support', t: 'texte', req: true },
    { k: 'hauteur_chute', l: 'Hauteur de chute (mm)', t: 'mm', req: true, si: (v, f) => f.k === 'garde_corps' },
    { k: 'securite', l: 'Contraintes de sécurité', t: 'texte', si: (v, f) => f.k === 'garde_corps' },
  ] },

  /* Motorisation (transversale) */
  motorisation: { titre: 'Motorisation et commandes', si: (v, f) => f.groupe === 'motorisation' || motorise(v), champs: [
    { k: 'marque_moteur', l: 'Marque du moteur', t: 'choix', req: true, o: MARQUES_MOTEUR },
    { k: 'type_moteur', l: 'Technologie', t: 'choix', o: [['filaire', 'Filaire'], ['rts', 'RTS'], ['io', 'io-homecontrol'], ['zigbee', 'Zigbee / autre protocole'], ['radio_prop', 'Radio propriétaire'], ['solaire', 'Solaire']] },
    { k: 'ref_moteur', l: 'Référence moteur', t: 'texte' },
    { k: 'couple', l: 'Couple (Nm)', t: 'nombre', si: est('volet_roulant', 'store_banne', 'store_vertical', 'motorisation') },
    { k: 'alimentation', l: 'Alimentation', t: 'choix', o: ['230 V', 'Solaire', 'Autre'] },
    { k: 'cote_moteur', l: 'Côté moteur', t: 'choix', req: true, o: COTES },
    { k: 'cote_cable', l: 'Sortie du câble', t: 'choix', o: COTES, si: (v) => v.alimentation !== 'Solaire' },
    { k: 'alim_presente', l: 'Alimentation électrique présente', t: 'choix', req: true, o: OUI_NON, si: (v) => v.alimentation !== 'Solaire' },
    { k: 'longueur_cable', l: 'Longueur de câble / distance alimentation (m)', t: 'nombre', si: (v) => v.alimentation !== 'Solaire' },
    { k: 'electricien', l: 'Intervention d’un électricien nécessaire', t: 'choix', o: OUI_NON },
    { k: 'securites_moteur', l: 'Réglages et sécurités', t: 'multi', o: ['Fins de course', 'Détection d’obstacles', 'Détection gel', 'Commande de secours'] },
    { k: 'commandes', l: 'Commandes', t: 'multi', o: ['Inverseur mural', 'Télécommande individuelle', 'Télécommande multicanal', 'Centralisation', 'Smartphone', 'Box domotique', 'Compatible TaHoma', 'Horloge', 'Capteur soleil', 'Capteur vent'] },
  ] },
  manoeuvre: { titre: 'Manœuvre', si: (v, f) => ['volet_roulant', 'store_banne', 'store_vertical', 'garage', 'portail', 'pergola', 'volet_battant', 'store_interieur'].includes(f.groupe), champs: [
    { k: 'manoeuvre', l: 'Manœuvre', t: 'choix', o: [['manuelle', 'Manuelle'], ['filaire', 'Électrique filaire'], ['radio', 'Radio'], ['solaire', 'Solaire'], ['hybride', 'Hybride']] },
    { k: 'cote_manoeuvre_manuelle', l: 'Côté manœuvre', t: 'choix', o: COTES, si: (v) => v.manoeuvre === 'manuelle' },
  ] },

  /* Vitrage seul, habillages, dépannage, autre */
  habillage: { titre: 'Habillage / accessoire', champs: [
    { k: 'type_habillage', l: 'Élément', t: 'multi', o: ['Tapée', 'Appui', 'Bavette', 'Habillage extérieur', 'Habillage intérieur', 'Cornière', 'Couvre-joint'] },
    { k: 'longueur', l: 'Longueur (mm)', t: 'mm', req: true },
    { k: 'profil', l: 'Profil / section', t: 'texte' },
    { k: 'quantite_ml', l: 'Mètres linéaires', t: 'nombre' },
  ] },
  depannage: { titre: 'Dépannage', champs: [
    { k: 'produit_concerne', l: 'Produit concerné', t: 'texte', req: true },
    { k: 'panne', l: 'Panne constatée', t: 'zone', req: true },
    { k: 'piece', l: 'Pièce à remplacer (référence)', t: 'texte' },
    { k: 'marque_existante', l: 'Marque / année de l’existant', t: 'texte' },
  ] },
  autre: { titre: 'Description', champs: [
    { k: 'description', l: 'Description du produit sur mesure', t: 'zone', req: true },
  ] },
};

/* ---------- Sections par groupe ---------- */
export const SECTIONS_GROUPE = {
  menuiserie: ['dimensions', 'configuration', 'ouverture', 'pose', 'finition', 'vitrage', 'profiles', 'support', 'cotes_complementaires'],
  porte: ['porte', 'dimensions', 'pose', 'vitrage', 'finition', 'motorisation', 'support', 'cotes_complementaires'],
  garage: ['garage', 'dimensions', 'pose', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  volet_roulant: ['volet_roulant', 'dimensions', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  volet_battant: ['volet_battant', 'dimensions', 'pose', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  store_banne: ['store_banne', 'dimensions', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  store_vertical: ['store_vertical', 'dimensions', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  store_interieur: ['store_interieur', 'dimensions', 'manoeuvre', 'motorisation', 'finition', 'cotes_complementaires'],
  moustiquaire: ['moustiquaire', 'dimensions', 'finition', 'support', 'cotes_complementaires'],
  pergola: ['pergola', 'manoeuvre', 'motorisation', 'finition', 'support'],
  portail: ['portail', 'dimensions', 'manoeuvre', 'motorisation', 'finition', 'support', 'cotes_complementaires'],
  cloture: ['cloture', 'dimensions', 'finition', 'support', 'cotes_complementaires'],
  motorisation: ['motorisation', 'support'],
  vitrage: ['vitrage', 'dimensions', 'support', 'cotes_complementaires'],
  habillage: ['habillage', 'dimensions', 'finition', 'cotes_complementaires'],
  depannage: ['depannage', 'dimensions', 'motorisation', 'cotes_complementaires'],
  toile: ['toile'],
  autre: ['autre', 'dimensions', 'pose', 'finition', 'support', 'cotes_complementaires'],
};

export const SUGGESTIONS_FOURNISSEURS = {
  volet_roulant: ['LAKAL', 'SOPROFEN', 'France Fermetures', 'Profalux', 'Prefal / PREFALU'],
  porte: ['Euradif', 'Zilten', 'Prefal', 'Dako'],
  store_banne: ['Gaviota', 'Marquises'],
  store_interieur: ['Bandalux'],
  motorisation: MARQUES_MOTEUR.filter((m) => m !== 'Autre'),
};

/* ---------- Check-lists avant validation ---------- */
// Check-lists courtes : seulement les points qui font rater une commande (3 à 4 par produit)
// Vérifications : au plus deux points critiques par produit (Oui / Non / À vérifier)
const CHECK_COMMUNE = [];
export const CHECKLISTS = {
  menuiserie: ['Tapées / doublage vérifiés', 'Ouverture et sens confirmés'],
  porte: ['Sens d’ouverture confirmé', 'Serrure confirmée'],
  garage: ['Linteau, écoinçons et refoulement vérifiés', 'Alimentation électrique vérifiée'],
  volet_roulant: ['Place pour le coffre vérifiée', 'Alimentation électrique vérifiée'],
  volet_battant: ['Gonds vérifiés', 'Dégagement pour le repli vérifié'],
  store_banne: ['Support vérifié', 'Hauteur de passage vérifiée'],
  store_vertical: ['Support vérifié', 'Alimentation électrique vérifiée'],
  store_interieur: ['Place disponible vérifiée'],
  moustiquaire: ['Place disponible vérifiée'],
  pergola: ['Position des poteaux vérifiée', 'Support vérifié'],
  portail: ['Pente vérifiée', 'Dégagement vérifié'],
  cloture: ['Support vérifié', 'Sécurité vérifiée'],
  motorisation: ['Alimentation électrique vérifiée'],
  vitrage: ['Composition confirmée'],
  toile: ['Référence de toile confirmée avec le client'],
  habillage: [],
  depannage: ['Pièce identifiée'],
  autre: [],
};
export const checklistDe = (famille) => [...(CHECKLISTS[FAMILLE[famille]?.groupe] || []), ...CHECK_COMMUNE];

/* ---------- Évaluation des champs visibles ---------- */
export const libelle = (champ, v, f) => (typeof champ.l === 'function' ? champ.l(v, f) : champ.l);
export function sectionsVisibles(ligne) {
  const f = FAMILLE[ligne.famille] || FAMILLE.autre;
  const v = ligne.v || {};
  return (SECTIONS_GROUPE[f.groupe] || []).map((id) => ({ id, ...SECTIONS[id] }))
    .filter((s) => !s.si || s.si(v, f))
    .map((s) => ({ ...s, champs: s.champs.filter((c) => !c.si || c.si(v, f)) }))
    .filter((s) => s.champs.length);
}
const vide = (x) => x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length);

/** Cotes principales lisibles (largeur × hauteur), quel que soit le produit */
export function cotesPrincipales(ligne) {
  const v = ligne.v || {};
  const g = FAMILLE[ligne.famille]?.groupe;
  if (g === 'pergola') return { l: v.largeur, h: v.profondeur, libelle: 'largeur × profondeur' };
  if (g === 'store_banne') return { l: v.largeur_totale, h: v.avancee, libelle: 'largeur × avancée' };
  if (g === 'habillage') return { l: v.longueur, h: null, libelle: 'longueur' };
  if (g === 'toile') return { l: v.largeur_toile, h: v.avancee_toile, libelle: 'toile' };
  if (!v.largeur_tableau && v.largeur_hors_tout) return { l: v.largeur_hors_tout, h: v.hauteur_hors_tout, libelle: 'hors tout' };
  return { l: v.largeur_tableau, h: v.hauteur_tableau, libelle: v.type_cote === 'dos_dormant' ? 'dos de dormant' : avecTypeCote(v, FAMILLE[ligne.famille] || {}) ? 'tableau' : 'largeur × hauteur' };
}

/* ---------- Moteur de contrôles ---------- */
export const NIVEAUX = { blocage: 'Blocage avant commande', verifier: 'Point à vérifier', info: 'Information' };
const n = (x) => (vide(x) ? null : Number(x));

export function controler(ligne) {
  const out = [];
  const f = FAMILLE[ligne.famille];
  if (!f) return [{ niveau: 'blocage', message: 'Famille de produit à choisir' }];
  const v = ligne.v || {};
  // 1. Champs obligatoires visibles
  // (seuls les champs de la fiche simple bloquent la validation ; les détails restent facultatifs)
  for (const c of essentielsVisibles(ligne)) if (c.req && vide(v[c.k])) out.push({ niveau: 'blocage', message: `${libelle(c, v, f)} manquant`, champ: c.k });
  // 2. Cohérence des cotes
  const lh = [n(v.largeur_haute), n(v.largeur_milieu), n(v.largeur_basse)].filter((x) => x !== null);
  if (lh.length >= 2 && Math.max(...lh) - Math.min(...lh) > 10) out.push({ niveau: 'verifier', message: `Largeurs haute / milieu / basse écartées de ${Math.max(...lh) - Math.min(...lh)} mm` });
  const hh = [n(v.hauteur_gauche), n(v.hauteur_centre), n(v.hauteur_droite)].filter((x) => x !== null);
  if (hh.length >= 2 && Math.max(...hh) - Math.min(...hh) > 10) out.push({ niveau: 'verifier', message: `Hauteurs gauche / centre / droite écartées de ${Math.max(...hh) - Math.min(...hh)} mm` });
  if (n(v.diagonale_1) && n(v.diagonale_2) && Math.abs(n(v.diagonale_1) - n(v.diagonale_2)) > 5) out.push({ niveau: 'verifier', message: `Écart de diagonales : ${Math.abs(n(v.diagonale_1) - n(v.diagonale_2))} mm (équerrage à contrôler)` });
  if (n(v.largeur_tableau) && n(v.largeur_tableau) < 150 && f.groupe !== 'cloture') out.push({ niveau: 'verifier', message: 'Largeur très faible : saisie en mm ?' });
  if (n(v.hauteur_tableau) && n(v.hauteur_tableau) < 150) out.push({ niveau: 'verifier', message: 'Hauteur très faible : saisie en mm ?' });
  if (n(v.largeur_tableau) && n(v.largeur_tableau) > 15000 && f.groupe !== 'cloture') out.push({ niveau: 'verifier', message: 'Largeur très importante : saisie en mm ?' });
  // 3. Motorisation et alimentation
  if (motorise(v) && v.alimentation !== 'Solaire' && v.manoeuvre !== 'solaire' && v.alim_presente === 'non') out.push({ niveau: 'verifier', message: 'Alimentation électrique non présente : à prévoir (électricien ?)' });
  if (v.manoeuvre === 'solaire' && v.alimentation && v.alimentation !== 'Solaire') out.push({ niveau: 'verifier', message: 'Manœuvre solaire mais alimentation indiquée en 230 V' });
  // 4. Accessibilité
  if (v.accessibilite_pmr === 'oui' && v.seuil && v.seuil !== 'pmr' && (f.groupe === 'porte' || f.k === 'porte_fenetre' || ['coulissant', 'galandage'].includes(f.k))) out.push({ niveau: 'blocage', message: 'Seuil non PMR alors que l’accessibilité est exigée' });
  // 5. Volet roulant : coffre et réservation
  if (f.groupe === 'volet_roulant' && n(v.taille_coffre) && n(v.reservation_coffre) && n(v.taille_coffre) > n(v.reservation_coffre)) out.push({ niveau: 'blocage', message: `Coffre (${v.taille_coffre} mm) plus grand que la réservation (${v.reservation_coffre} mm)` });
  // Sens : tirant / poussant cohérent avec la vue et l'ouverture (convention française)
  const versOuv = v.type_ouverture === 'anglaise' ? 'exterieure' : v.ouverture_vers;
  if (/^(tirant|poussant)/.test(v.sens || '') && versOuv && v.vue) {
    const attendu = (versOuv === 'interieure') === (v.vue === 'interieure') ? 'tirant' : 'poussant';
    if (!v.sens.startsWith(attendu)) out.push({ niveau: 'verifier', message: `Sens incohérent : ouverture vers l’${versOuv === 'interieure' ? 'intérieur' : 'extérieur'} vue de l’${v.vue === 'interieure' ? 'intérieur' : 'extérieur'} = « ${attendu} »` });
  }
  if (f.groupe === 'menuiserie' && v.vue === 'exterieure' && !coulissante(v)) out.push({ niveau: 'info', message: 'Les fenêtres se lisent d’usage en vue intérieure : vérifier que le fournisseur lit le même sens' });
  if (v.type_ouverture === 'galandage' && v.gaines === 'oui') out.push({ niveau: 'verifier', message: 'Gaines ou canalisations dans la zone du galandage : à dévier avant pose' });
  if (coulissante(v) && n(v.refoulement_dispo) && n(v.largeur_tableau) && Number(v.vantaux) >= 2 && n(v.refoulement_dispo) < n(v.largeur_tableau) / Number(v.vantaux) && v.type_ouverture === 'galandage') out.push({ niveau: 'blocage', message: `Refoulement disponible (${v.refoulement_dispo} mm) inférieur à la largeur d’un vantail (≈ ${Math.round(n(v.largeur_tableau) / Number(v.vantaux))} mm)` });
  // 6. Photos et cotes de fabrication
  if (!(ligne.photos || []).length) out.push({ niveau: 'verifier', message: 'Aucune photo technique' });
  if (n(v.largeur_tableau) && v.type_cote !== 'dos_dormant' && ['menuiserie', 'porte', 'volet_roulant', 'garage'].includes(f.groupe)) out.push({ niveau: 'info', message: 'Cotes tableau : la cote de fabrication sera déterminée selon la règle du fournisseur' });
  return out;
}

/** Contrôles du dossier de métré entier */
export function controlerMetre(m) {
  const res = (m.lignes || []).map((l) => ({ ligne: l, alertes: controler(l) }));
  const toutes = res.flatMap((r) => r.alertes);
  const generales = [];
  if (!(m.lignes || []).length) generales.push({ niveau: 'blocage', message: 'Aucune position métrée' });
  if (!m.entete?.type_chantier) generales.push({ niveau: 'verifier', message: 'Type de chantier non renseigné' });
  return {
    parLigne: res, generales,
    blocages: toutes.filter((a) => a.niveau === 'blocage').length + generales.filter((a) => a.niveau === 'blocage').length,
    verifier: toutes.filter((a) => a.niveau === 'verifier').length + generales.filter((a) => a.niveau === 'verifier').length,
  };
}

/** Une checklist est complète quand toutes ses cases sont cochées */
/** Une vérification vaut true (Oui), 'non' ou 'verifier' (À vérifier) */
export const checklistComplete = (ligne) => checklistDe(ligne.famille).every((x) => ligne.checklist?.[x] === true);

/* ---------- Fiche simple : 5 à 8 informations principales par produit ---------- */
const MOTO = ['manoeuvre', 'marque_moteur', 'cote_moteur', 'cote_cable', 'commandes'];
const DIM = ['type_cote', 'largeur_tableau', 'hauteur_tableau'];
const POSE = ['type_pose', 'position_pose'];
export const ESSENTIELS_GROUPE = {
  menuiserie: ['type_ouverture', 'vantaux', 'sens', 'sens_coulissement', 'rails', ...DIM, ...POSE, 'ailes_recouvrement', 'epaisseur_tapees', 'tapees_autre', 'refoulement_dispo', 'epaisseur_cloison', 'materiau', 'bicolore', 'coloris_int', 'coloris_ext', 'type_vitrage', 'seuil'],
  porte: ['vantaux', 'sens', ...DIM, ...POSE, 'gamme', 'bicolore', 'coloris_int', 'coloris_ext', 'serrure', 'seuil'],
  volet_roulant: ['type_vr', ...DIM, 'taille_coffre', 'coloris_ext', ...MOTO],
  volet_battant: ['vantaux', ...DIM, 'repli', 'gamme', 'coloris_ext', 'gonds'],
  garage: ['config_garage', ...DIM, 'gamme', 'retombee_linteau', 'ecoincon_g', 'ecoincon_d', 'refoulement_plafond', 'refoulement_lateral', 'coloris_ext', ...MOTO],
  store_banne: ['type_banne', 'largeur_totale', 'avancee', 'pose_store', 'hauteur_pose', 'toile', 'coloris_ext', ...MOTO],
  store_vertical: ['type_store_v', ...DIM, 'pose_store_v', 'toile', 'lames_toile', 'coloris_ext', ...MOTO],
  pergola: ['type_pergola', 'largeur', 'profondeur', 'hauteur_totale', 'implantation', 'nb_poteaux', 'coloris_ext', 'toile', 'options_pergola', ...MOTO],
  moustiquaire: ['type_moustiquaire', ...DIM, 'pose_moustiquaire', 'refoulement_m', 'coloris_ext'],
  store_interieur: ['type_store_int', ...DIM, 'pose_store_int', 'tissu', 'cote_manoeuvre'],
  portail: ['type_portail', 'largeur_tableau', 'hauteur_tableau', 'gamme', 'sens_p', 'coloris_ext', ...MOTO],
  cloture: ['largeur_tableau', 'hauteur_tableau', 'hauteur_chute', 'gamme', 'fixation', 'coloris_ext'],
  motorisation: ['marque_moteur', 'type_moteur', 'cote_moteur', 'cote_cable', 'alim_presente', 'commandes'],
  toile: ['produit_support', 'largeur_toile', 'avancee_toile', 'toile', 'lambrequin'],
};
/** Champs de la fiche simple, dans l'ordre, selon les choix déjà faits */
export function essentielsVisibles(ligne) {
  const f = FAMILLE[ligne.famille] || FAMILLE.autre;
  const tous = sectionsVisibles(ligne).flatMap((s) => s.champs);
  const liste = ESSENTIELS_GROUPE[f.groupe];
  if (!liste) return tous.filter((c) => c.req);
  return liste.map((k) => tous.find((c) => c.k === k)).filter(Boolean);
}

/* ---------- Statuts ---------- */
export const STATUTS_METRE = [
  ['a_planifier', 'À planifier', 'neutre'], ['en_cours', 'En cours', 'info'], ['incomplet', 'Incomplet', 'orange'], ['a_verifier', 'À vérifier', 'orange'],
  ['valide', 'Validé', 'vert'], ['pret_a_commander', 'Prêt à commander', 'vert'], ['commande', 'Commandé', 'neutre'],
];
export const STATUT_METRE = Object.fromEntries(STATUTS_METRE.map(([k, l, t]) => [k, { l, t }]));

/* ---------- Nouvelle position ---------- */
export function nouvellePosition(lignes, famille = 'fenetre_pvc', base = {}) {
  const num = `P${String((lignes || []).length + 1).padStart(2, '0')}`;
  const f = FAMILLE[famille];
  return {
    id: globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random()), num, famille, designation: f?.nom || '',
    piece: '', facade: '', etage: '', quantite: 1, marque: '', modele: '', ref_fournisseur: '', ref_devis: '',
    statut: 'a_verifier', v: { bicolore: 'mono', ...(f && avecTypeCote({}, f) ? { type_cote: 'tableau' } : {}), ...(f?.groupe === 'menuiserie' ? { vue: 'interieure' } : f?.groupe === 'porte' ? { vue: 'exterieure' } : {}), ...(f?.d || {}) }, photos: [], croquis: null, observations: '', checklist: {}, parent_id: null, ...base,
  };
}
/** Produits associés proposés pour une position (ex. fenêtre → volet roulant, moustiquaire) */
export const ASSOCIES = {
  menuiserie: ['volet_roulant', 'moustiquaire', 'volet_battant', 'store_interieur', 'habillage'],
  porte: ['habillage', 'motorisation'], garage: ['motorisation'], portail: ['portillon', 'motorisation'], pergola: ['store_zip', 'motorisation'], volet_roulant: ['motorisation', 'moustiquaire'],
};
export const PIECES = ['Salon', 'Séjour', 'Cuisine', 'Chambre 1', 'Chambre 2', 'Chambre 3', 'Salle de bain', 'WC', 'Bureau', 'Entrée', 'Couloir', 'Garage', 'Terrasse', 'Jardin', 'Façade'];
export { FACADES };
