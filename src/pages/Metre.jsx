import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Navigation, Phone, Plus, Copy, Trash2, Camera, PenLine, Check, Printer, Ruler, Eraser, Undo2, CheckCircle2 as CloudCheck, CloudUpload, FileDown } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { lienGps, lienWaze, dateHeureFr } from '../lib/format.js';
import { Bouton, Badge, Champ, Modal, Chargement, Erreur, useToast, useConfirm, BoutonsPhotos } from '../components/ui.jsx';
import { ImageStockee, televerser, PadSignature } from '../components/Partages.jsx';
import { signalerMaj } from '../components/Formulaires.jsx';
import { ChampRal } from '../components/metre/Champs.jsx';
import { extrairePositionsDevis } from '../lib/devisPositions.js';
import { textePdf } from '../lib/lirePdf.js';

/* ---------- Référentiel du métré ---------- */
export const PRODUITS = [
  ['fenetre', 'Fenêtre'], ['porte_fenetre', 'Porte-fenêtre'], ['coulissant', 'Baie coulissante'], ['galandage', 'Baie à galandage'], ['fixe', 'Châssis fixe'],
  ['fenetre_toit', 'Fenêtre de toit'],
  ['porte_entree', 'Porte d’entrée'], ['porte_service', 'Porte de service'], ['porte_garage', 'Porte de garage'],
  ['volet_roulant', 'Volet roulant'], ['volet_battant', 'Volets battants'], ['persienne', 'Persiennes'], ['bso', 'BSO (brise-soleil orientable)'],
  ['store_banne', 'Store banne'], ['toile', 'Changement de toile'], ['store_screen', 'Store vertical / screen'], ['store_interieur', 'Store intérieur'], ['pergola', 'Pergola bioclimatique'], ['carport', 'Carport'],
  ['moustiquaire', 'Moustiquaire'], ['portail', 'Portail'], ['portillon', 'Portillon'], ['cloture', 'Clôture'], ['garde_corps', 'Garde-corps'], ['autre', 'Autre'],
];
/** Produits mesurés en longueur (linéaire) plutôt qu'en largeur de baie */
const LINEAIRES = ['cloture', 'garde_corps'];
/** Formes cintrées : fenêtres, portes-fenêtres, châssis, portes, volets battants, persiennes */
const AVEC_FORME = ['fenetre', 'porte_fenetre', 'fixe', 'coulissant', 'porte_entree', 'porte_service', 'volet_battant', 'persienne'];
const FORMES = [['rectangulaire', 'Rectangulaire'], ['surbaisse', 'Arc surbaissé (cintre surbaissé)'], ['plein_cintre', 'Plein cintre'], ['anse_panier', 'Anse de panier']];
const NOM_FORME = Object.fromEntries(FORMES);
const cintre = (l) => AVEC_FORME.includes(l.produit) && l.forme && l.forme !== 'rectangulaire';
/** Flèche de l'arc (mm) = hauteur au sommet − hauteur aux naissances */
const flecheDe = (l) => (Number(l.hauteur) && Number(l.hauteur_naissance) ? Number(l.hauteur) - Number(l.hauteur_naissance) : null);
/** Produits avec une avancée (projection) */
const AVANCEE = ['store_banne', 'pergola', 'carport'];
const TYPES_GARAGE = [['sectionnelle', 'Sectionnelle'], ['enroulable', 'Enroulable'], ['basculante', 'Basculante'], ['battante', 'Battante'], ['coulissante', 'Coulissante latérale']];
const TYPES_PORTAIL = [['battant', 'Battant'], ['coulissant', 'Coulissant']];
const IMPLANTATIONS = [['adossee', 'Adossée au mur'], ['autoportee', 'Autoportée'], ['entre_murs', 'Entre murs']];
const TYPES_STORE_INT = [['enrouleur', 'Enrouleur'], ['venitien', 'Vénitien'], ['plisse', 'Plissé'], ['californien', 'Bandes verticales'], ['bateau', 'Bateau']];
const NOM_PRODUIT = Object.fromEntries(PRODUITS);
/** Sens d'ouverture : tirant / poussant, gauche / droite (côté des paumelles), lu dans la vue choisie */
const SENS4 = [['tirant_g', 'Tirant gauche'], ['tirant_d', 'Tirant droit'], ['poussant_g', 'Poussant gauche'], ['poussant_d', 'Poussant droit']];
const NOM_SENS = Object.fromEntries(SENS4);
const VUES = [['interieure', 'Vue intérieure'], ['exterieure', 'Vue extérieure']];
/** Anciennes saisies « droite / gauche » = tirant droit / gauche */
const sensDe = (l) => (l.sens === 'droite' ? 'tirant_d' : l.sens === 'gauche' ? 'tirant_g' : l.sens || '');
const avecSens = (l) => ['porte_entree', 'porte_service', 'portillon', 'volet_battant', 'persienne'].includes(l.produit)
  || (['fenetre', 'porte_fenetre'].includes(l.produit) && ['battant', 'oscillo_battant'].includes(l.ouverture))
  || (l.produit === 'portail' && l.type_portail !== 'coulissant') || (l.produit === 'porte_garage' && l.type_garage === 'battante');
const MENUISERIE = ['fenetre', 'porte_fenetre', 'coulissant', 'galandage', 'fixe', 'fenetre_toit'];
const OUVERTURES = [['battant', 'À la française'], ['oscillo_battant', 'Oscillo-battant'], ['soufflet', 'Soufflet'], ['coulissant', 'Coulissant'], ['fixe', 'Fixe']];
const OUVERTURES_CHOIX = [['battant', 'À la française'], ['soufflet', 'Soufflet / abattant'], ['fixe', 'Fixe']];
const REFERENCES = [['tableau', 'Tableau'], ['dos_dormant', 'Dos de dormant'], ['fabrication', 'Cote de fabrication'], ['hors_tout', 'Hors tout']];
const POSES = [['renovation', 'Rénovation (sur dormant existant)'], ['depose_totale', 'Dépose totale'], ['applique', 'Neuf en applique'], ['tunnel', 'Neuf en tunnel'], ['feuillure', 'En feuillure']];
/* Pose des fenêtres : rénovation (ailes, habillages) ou neuf / dépose totale (position, tapées) */
const NATURES = [['renovation', 'Rénovation'], ['neuf', 'Neuf'], ['depose_totale', 'Dépose totale']];
const POSITIONS = [['applique', 'Applique intérieure'], ['applique_ext', 'Applique extérieure'], ['tunnel', 'Tunnel (en tableau)'], ['feuillure', 'Feuillure']];
const NOM_POSITION = Object.fromEntries(POSITIONS);
const LARGEURS_AILES = ['', 'Sans aile', '25 mm', '30 mm', '40 mm', '50 mm', '60 mm', '70 mm', '80 mm', '100 mm'];
const HABILLAGES = ['', 'Aucun', '3 côtés 40 × 60 + 100 × 100 en partie basse', 'Dormant 4 côtés', 'Cornières', 'Bavette d’appui', 'Cornières + bavette', 'Habillage tableau'];
const SECTIONS_CORNIERE = ['', '20 × 20', '20 × 40', '30 × 30', '30 × 50', '40 × 40', '40 × 60', '50 × 50', 'Autre (en remarque)'];
const TAPEES = ['', 'Sans tapée', '100 mm', '120 mm', '140 mm', '160 mm', '180 mm', '200 mm', '220 mm', 'Autre (en remarque)'];
/** Nature de la pose, y compris pour les ouvertures saisies avant cette version */
const natureDe = (l) => l.nature || (l.pose === 'renovation' ? 'renovation' : l.pose === 'depose_totale' ? 'depose_totale' : 'neuf');
/** Résumé de la pose d'une fenêtre (carte et fiche imprimée) */
function resumePose(l) {
  const n = natureDe(l);
  if (n === 'renovation') return ['Rénovation', l.ailes && `ailes ${l.ailes}${l.ailes_cotes ? ` sur ${l.ailes_cotes}` : ''}`, l.ailes_cotes === '3 côtés' && l.seuil_pmr === 'Oui' && 'seuil PMR', l.habillage && l.habillage !== 'Aucun' && l.habillage, l.section_corniere && `cornières ${l.section_corniere}`].filter(Boolean).join(' · ');
  return [n === 'neuf' ? 'Neuf' : 'Dépose totale', NOM_POSITION[l.pose], l.tapees && `tapées ${l.tapees}`].filter(Boolean).join(' · ');
}
const MATIERES = ['PVC', 'Aluminium', 'Bois', 'Mixte bois-alu', 'Acier'];
const VITRAGES = ['4/20/4 standard', 'Phonique', 'Sécurité (feuilleté)', 'Opaque / dépoli', 'Triple vitrage', 'Sans objet'];
const VOLETS = [['aucun', 'Aucun'], ['vr_integre', 'Volet roulant intégré'], ['vr_renovation', 'Volet roulant rénovation'], ['vr_exterieur', 'Volet roulant extérieur']];
const MANOEUVRES = [['manuelle', 'Manuelle'], ['filaire', 'Électrique filaire'], ['radio', 'Électrique radio'], ['solaire', 'Solaire']];

/* ---------- Informations propres à chaque produit (quelques champs, simples) ---------- */
const GD = [['gauche', 'Gauche'], ['droite', 'Droite']];
const ON = [['', '—'], ['oui', 'Oui'], ['non', 'Non']];
const NEUF = (l) => ['applique', 'tunnel', 'feuillure'].includes(l.pose);
const RENO = (l) => l.pose === 'renovation';
const SPEC_FENETRE = [
  ['petits_bois', 'Petits-bois', 'choix', ['', 'Aucun', '2 carreaux', '4 carreaux', '6 carreaux', '8 carreaux', '9 carreaux', 'Traverse haute']],
  ['poignee', 'Poignée', 'choix', ['', 'Standard', 'Centrée', 'À clé', 'Sécurité enfant']],
];
const SPECIFIQUES = {
  fenetre: SPEC_FENETRE,
  porte_fenetre: [['seuil', 'Seuil', 'choix', ['', 'Standard', 'PMR']], ...SPEC_FENETRE],
  fixe: SPEC_FENETRE.filter(([k]) => k !== 'poignee'),
  fenetre_toit: [['modele', 'Marque / modèle', 'texte'], ['ouverture_toit', 'Ouverture', 'choix', ['', 'Rotation', 'Projection', 'Rotation + projection']], ['raccord', 'Raccord de couverture', 'choix', ['', 'Tuiles', 'Ardoises', 'Plat']]],
  coulissant: [['rails', 'Rails', 'choix', ['', '2 rails', '3 rails']], ['vantail_service', 'Vantail de service (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['seuil', 'Seuil', 'choix', ['', 'Standard', 'PMR']]],
  galandage: [['vantail_service', 'Refoulement vers (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['cloison', 'Épaisseur de cloison (mm)', 'mm'], ['refoulement', 'Place de refoulement (mm)', 'mm'], ['seuil', 'Seuil', 'choix', ['', 'Standard', 'PMR']]],
  porte_entree: [['modele', 'Modèle', 'texte'], ['serrure', 'Serrure', 'choix', ['', '3 points', '5 points', 'Automatique', 'À relevage', 'Motorisée']], ['cylindre', 'Cylindre', 'choix', ['', 'Standard', 'Sécurité']], ['seuil', 'Seuil', 'choix', ['', 'Standard', 'PMR']], ['lateral', 'Fixe latéral / tierce', 'choix', ['', 'Non', 'À gauche', 'À droite', 'Des deux côtés']]],
  porte_service: [['serrure', 'Serrure', 'choix', ['', '3 points', '5 points', 'Simple']], ['seuil', 'Seuil', 'choix', ['', 'Standard', 'PMR']]],
  porte_garage: [['modele', 'Modèle', 'texte'], ['sens_garage', 'Sens d’ouverture (vu de l’intérieur)', 'choix', ['', 'Sans objet (sectionnelle plafond, enroulable, basculante)', 'Latérale, refoulement à gauche', 'Latérale, refoulement à droite', 'Battante, service à gauche', 'Battante, service à droite']], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['linteau', 'Retombée de linteau (mm)', 'mm'], ['ecoincon_g', 'Écoinçon gauche (mm)', 'mm'], ['ecoincon_d', 'Écoinçon droit (mm)', 'mm'], ['profondeur', 'Profondeur disponible (mm)', 'mm'], ['portillon', 'Portillon intégré', 'choix', ON], ['hublots', 'Hublots', 'choix', ON]],
  volet_roulant: [['type_vr', 'Type', 'choix', ['', 'Rénovation', 'Traditionnel', 'Monobloc', 'Bloc-baie', 'Coffre tunnel']], ['pose_vr', 'Pose', 'choix', ['', 'Sous linteau', 'Sous linteau inversé', 'En façade', 'En tableau']], ['coffre', 'Coffre', 'choix', ['', '137 mm', '150 mm', '165 mm', '180 mm', '205 mm', '250 mm', 'Pan coupé', 'Quart de rond', 'Carré']], ['lame', 'Lame', 'choix', ['', 'PVC', 'Aluminium', 'Aluminium ajourée']], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['sortie_cable', 'Sortie de câble (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['commande', 'Commande', 'choix', ['', 'Inverseur', 'Télécommande', 'Centralisation', 'Domotique']]],
  volet_battant: [['vantaux_volet', 'Vantaux', 'choix', ['', '1', '2', '3', '4']], ['modele_volet', 'Modèle', 'choix', ['', 'Plein (cadre)', 'Barres et écharpe', 'Persienné', 'Semi-persienné', 'Panneaux']], ['gonds', 'Gonds', 'choix', ['', 'Existants conservés', 'Neufs à sceller', 'Neufs à visser', 'Sur précadre']], ['gond_diametre', 'Gonds existants : diamètre (mm)', 'mm', null, (l) => l.gonds === 'Existants conservés'], ['gond_deport', 'Gonds existants : déport / scellement (mm)', 'mm', null, (l) => l.gonds === 'Existants conservés'], ['accessoires', 'Accessoires', 'choix', ['', 'Arrêts + espagnolette', 'Arrêts + crémone', 'Arrêts + loqueteau', 'Pentures + arrêts + espagnolette']], ['couleur_accessoires', 'Couleur des ferrures', 'choix', ['', 'Noir', 'Blanc', 'Identique au volet']]],
  persienne: [['vantaux_volet', 'Vantaux', 'choix', ['', '1', '2', '3', '4', '6']], ['sens_volet', 'Repli', 'choix', ['', 'En tableau', 'En façade', 'À gauche', 'À droite', 'Des deux côtés']], ['gonds', 'Fixation', 'choix', ['', 'Gonds existants', 'Gonds neufs', 'Sur précadre']], ['accessoires', 'Accessoires', 'choix', ['', 'Arrêts + espagnolette', 'Arrêts + crémone']]],
  bso: [['lame_bso', 'Lames', 'choix', ['', 'C80', 'Z90', 'S90', 'Autre']], ['pose_bso', 'Pose', 'choix', ['', 'En tableau', 'En façade', 'Sous linteau']], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['commande', 'Commande', 'choix', ['', 'Inverseur', 'Télécommande', 'Centralisation', 'Domotique']]],
  store_banne: [['type_store_b', 'Type', 'choix', ['', 'Coffre intégral', 'Semi-coffre', 'Monobloc', 'Traditionnel', 'Store de véranda']], ['pose_store', 'Pose', 'choix', ['', 'Façade', 'Plafond / sous dalle', 'Chevrons', 'Sur pieds']], ['hauteur_pose', 'Hauteur de fixation (mm)', 'mm'], ['toile', 'Toile (référence)', 'texte', 'Ex. : Dickson Orchestra U171'], ['lambrequin', 'Lambrequin', 'choix', ['', 'Sans', 'Droit', 'Vagues', 'Déroulable']], ['hauteur_lambrequin', 'Hauteur du lambrequin (mm)', 'mm', null, (l) => l.lambrequin && l.lambrequin !== 'Sans'], ['finition_lambrequin', 'Finition du lambrequin', 'choix', ['', 'Brut', 'Ourlé', 'Sur jonc'], (l) => ['Droit', 'Vagues'].includes(l.lambrequin)], ['couleur_toile', 'Couleur / coloris de la toile', 'texte', 'Ex. : écru, rayé gris…'], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['capteur', 'Capteur', 'choix', ['', 'Aucun', 'Vent', 'Vent + soleil']]],
  toile: [['produit_toile', 'Sur quel store', 'choix', ['', 'Store banne', 'Store coffre', 'Store de véranda', 'Store vertical', 'Pergola']], ['toile', 'Toile (référence)', 'texte', 'Ex. : Dickson Orchestra U171'], ['couleur_toile', 'Couleur / coloris de la toile', 'texte'], ['haut_toile', 'Haut de toile', 'choix', ['', 'Jonc', 'Fourreau', 'Ourlet', 'Bande auto-agrippante']], ['bas_toile', 'Bas de toile', 'choix', ['', 'Fourreau (barre de charge)', 'Jonc', 'Ourlet']], ['lambrequin', 'Lambrequin', 'choix', ['', 'Sans', 'Droit', 'Vagues']], ['finition_lambrequin', 'Lambrequin : brut ou sur jonc', 'choix', ['', 'Brut', 'Ourlé', 'Sur jonc'], (l) => ['Droit', 'Vagues'].includes(l.lambrequin)], ['hauteur_lambrequin', 'Hauteur du lambrequin (mm)', 'mm', null, (l) => ['Droit', 'Vagues'].includes(l.lambrequin)], ['marque_store', 'Marque / modèle du store existant', 'texte']],
  store_screen: [['type_screen', 'Type', 'choix', ['', 'ZIP', 'Câbles']], ['pose_store', 'Pose', 'choix', ['', 'En tableau', 'En façade', 'Plafond']], ['toile', 'Toile (référence)', 'texte'], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]]],
  store_interieur: [['fixation_int', 'Fixation', 'choix', ['', 'Mur', 'Plafond', 'Sur ouvrant', 'Sans perçage']], ['tissu', 'Tissu (référence)', 'texte'], ['opacite', 'Opacité', 'choix', ['', 'Tamisant', 'Occultant', 'Jour / nuit']], ['cote_manoeuvre', 'Côté manœuvre (vu de l’intérieur)', 'choix', [['', '—'], ...GD]]],
  pergola: [['type_pergola', 'Type', 'choix', ['', 'Bioclimatique', 'Toile rétractable', 'Toiture fixe']], ['sens_pergola', 'Sens des lames / refoulement de la toile (vu de l’intérieur)', 'choix', ['', 'Vers le mur', 'Vers l’avant', 'Vers la gauche', 'Vers la droite']], ['cote_moteur', 'Côté moteur (vu de l’intérieur)', 'choix', [['', '—'], ...GD]], ['hauteur_poutre', 'Hauteur sous poutre (mm)', 'mm'], ['poteaux', 'Poteaux (nombre et position)', 'texte', 'Ex. : 2 poteaux en façade avant'], ['evacuation', 'Évacuation des eaux', 'texte', 'Ex. : descente poteau avant gauche'], ['options_pergola', 'Options', 'texte', 'LED, stores ZIP, capteur pluie/vent…']],
  carport: [['poteaux', 'Poteaux (nombre et position)', 'texte'], ['evacuation', 'Évacuation des eaux', 'texte']],
  moustiquaire: [['type_moustiquaire', 'Type', 'choix', ['', 'Enroulable verticale', 'Enroulable latérale', 'Plissée', 'Fixe', 'Battante']], ['pose_mous', 'Pose', 'choix', ['', 'En tableau', 'En applique', 'Sur dormant']], ['refoulement_mous', 'Sens / refoulement (vu de l’intérieur)', 'choix', ['', 'Vers la gauche', 'Vers la droite', 'Vers le haut']]],
  portail: [['modele', 'Modèle', 'texte'], ['refoulement_portail', 'Refoulement (portail coulissant)', 'choix', ['', 'À gauche', 'À droite'], (l) => l.type_portail === 'coulissant'], ['service_portail', 'Vantail de service', 'choix', ['', 'À gauche', 'À droite'], (l) => l.type_portail !== 'coulissant'], ['pente', 'Pente du terrain', 'choix', ['', 'Plat', 'Montante', 'Descendante']], ['piliers', 'Piliers', 'choix', ['', 'Existants', 'À créer']]],
  portillon: [['modele', 'Modèle', 'texte'], ['serrure', 'Serrure', 'choix', ['', 'Simple', 'Électrique']]],
  cloture: [['modele', 'Modèle', 'texte']],
  garde_corps: [['modele', 'Modèle', 'texte'], ['chute', 'Hauteur de chute (mm)', 'mm'], ['support_gc', 'Support', 'choix', ['', 'Sur dalle', 'En nez de dalle', 'Sur muret', 'Entre tableaux']]],
};
/** Résumé lisible des informations propres au produit (fiche imprimée, cartes) */
const resumeSpecifique = (l) => [...(cintre(l) ? [`${NOM_FORME[l.forme]}${flecheDe(l) !== null ? `, flèche ${flecheDe(l)} mm` : ''}`] : []), ...(SPECIFIQUES[l.produit] || []).filter(([k, , , , si]) => l[k] && (!si || si(l))).map(([k, lab, t]) => `${lab.replace(/ \(.*\)$/, '')} : ${l[k]}${t === 'mm' ? ' mm' : ''}`)];

// Aucune présélection : chaque point est choisi par le métreur (type de cote, matière, RAL, vitrage…)
const nouvelleLigne = (n) => ({
  id: crypto.randomUUID?.() || String(Date.now() + Math.random()), repere: `Ouverture ${n}`, produit: 'fenetre', quantite: 1,
  largeur: '', hauteur: '', reference: '', pose: '', ouverture: '', vantaux: '', sens: '', vue: '', forme: '',
  matiere: '', couleur_int: '', couleur_ext: '', vitrage: '', volet: '', manoeuvre: '',
  allege: '', avancee: '', implantation: '', type_garage: '', type_portail: '', type_store: '', fixation: '',
  remarques: '', photos: [], croquis: null,
});

/** Points à renseigner avant de pouvoir valider la position */
const AVEC_COULEUR_INT = (l) => MENUISERIE.includes(l.produit) || ['porte_entree', 'porte_service', 'porte_garage'].includes(l.produit);
const MOTORISE = (l) => l.manoeuvre && l.manoeuvre !== 'manuelle';
const LIES_MOTEUR = ['cote_moteur', 'sortie_cable', 'commande', 'capteur'];
export function pointsManquants(l) {
  const m = [];
  const vide = (k) => l[k] === undefined || l[k] === null || String(l[k]).trim() === '';
  const menuiserie = MENUISERIE.includes(l.produit);
  const exiger = (cond, k, nom) => { if (cond && vide(k)) m.push(nom); };
  exiger(true, 'repere', 'Repère');
  exiger(true, 'largeur', LINEAIRES.includes(l.produit) ? 'Longueur' : 'Largeur');
  exiger(!LINEAIRES.includes(l.produit), 'hauteur', 'Hauteur');
  exiger(true, 'reference', 'Type de cote (cote prise en)');
  exiger(AVANCEE.includes(l.produit), 'avancee', 'Avancée');
  exiger(['pergola', 'carport'].includes(l.produit), 'implantation', 'Implantation');
  exiger(l.produit === 'porte_garage', 'type_garage', 'Type de porte');
  exiger(l.produit === 'portail', 'type_portail', 'Type de portail');
  exiger(l.produit === 'store_interieur', 'type_store', 'Type de store');
  exiger(AVEC_FORME.includes(l.produit), 'forme', 'Forme');
  exiger(cintre(l), 'hauteur_naissance', 'Hauteur aux naissances');
  exiger(['porte_entree', 'porte_service', 'porte_garage', 'volet_roulant', 'moustiquaire'].includes(l.produit), 'pose', 'Type de pose');
  exiger(menuiserie && !['fixe', 'coulissant', 'galandage'].includes(l.produit), 'ouverture', 'Type d’ouverture');
  exiger(menuiserie && l.produit !== 'fixe', 'vantaux', 'Nombre de vantaux');
  if (avecSens(l)) { if (!sensDe(l)) m.push('Sens d’ouverture'); exiger(true, 'vue', 'Vue (intérieure / extérieure)'); }
  if (menuiserie) {
    exiger(true, 'nature', 'Pose (rénovation / neuf / dépose totale)');
    if (l.nature === 'renovation') { exiger(true, 'ailes_cotes', 'Ailes de recouvrement'); exiger(true, 'ailes', 'Largeur des ailes'); exiger(true, 'habillage', 'Habillage extérieur'); exiger(l.ailes_cotes === '3 côtés', 'seuil_pmr', 'Seuil PMR'); exiger(/^Cornières/.test(l.habillage || ''), 'section_corniere', 'Section des cornières'); }
    else if (l.nature) { if (!NOM_POSITION[l.pose]) m.push('Position de pose'); exiger(['applique', 'applique_ext'].includes(l.pose), 'tapees', 'Épaisseur des tapées'); }
    exiger(true, 'vitrage', 'Vitrage'); exiger(true, 'volet', 'Volet'); exiger(l.produit === 'fenetre', 'allege', 'Hauteur d’allège');
  }
  exiger(true, 'matiere', 'Matière');
  exiger(AVEC_COULEUR_INT(l), 'couleur_int', 'Couleur intérieure (RAL)');
  exiger(true, 'couleur_ext', AVEC_COULEUR_INT(l) ? 'Couleur extérieure (RAL)' : 'Couleur (RAL)');
  exiger(['volet_roulant', 'bso', 'store_banne', 'store_screen', 'store_interieur', 'pergola', 'porte_garage', 'portail', 'fenetre_toit'].includes(l.produit) || (l.volet && l.volet !== 'aucun'), 'manoeuvre', 'Manœuvre');
  for (const [k, label, t, , si] of SPECIFIQUES[l.produit] || []) {
    if (t !== 'choix' || (si && !si(l))) continue;
    if (LIES_MOTEUR.includes(k) && !MOTORISE(l) && l.produit !== 'porte_garage') continue;
    exiger(true, k, label.replace(/ \(.*\)$/, ''));
  }
  const opts = optionsDevis(l); const nonCochees = opts.filter((x) => !l.devis_coches?.[x]).length;
  if (nonCochees) m.push(`${nonCochees} option(s) du devis à confirmer`);
  return m;
}

/** Position saisie avec le module détaillé (format « famille / v ») → format simple */
const FAMILLE_V1 = {
  fenetre_pvc: 'fenetre', fenetre_alu: 'fenetre', fenetre_bois: 'fenetre', fenetre_mixte: 'fenetre', oscillo: 'fenetre', forme_speciale: 'fixe', chassis_fixe: 'fixe',
  porte_fenetre: 'porte_fenetre', coulissant: 'coulissant', galandage: 'galandage', porte_entree: 'porte_entree', porte_service: 'porte_service',
  garage_sectionnelle: 'porte_garage', garage_enroulable: 'porte_garage', garage_basculante: 'porte_garage', volet_roulant: 'volet_roulant',
  volet_battant: 'volet_battant', volet_coulissant: 'volet_battant', volet_pliant: 'volet_battant', persienne: 'persienne', bso: 'bso',
  store_banne: 'store_banne', store_coffre: 'store_banne', store_veranda: 'store_banne', toile_remplacement: 'toile', store_zip: 'store_screen',
  store_interieur: 'store_interieur', pergola_bio: 'pergola', pergola_toile: 'pergola', pergola_fixe: 'pergola', moustiquaire: 'moustiquaire',
  portail: 'portail', portillon: 'portillon', cloture: 'cloture', garde_corps: 'garde_corps',
};
export function versV1(l) {
  if (l.produit || !l.famille) return l;
  const v = l.v || {};
  const ouv = { francaise: 'battant', anglaise: 'battant', oscillo: 'oscillo_battant', soufflet: 'soufflet', abattant: 'soufflet', coulissant: 'coulissant', levant_coulissant: 'coulissant', galandage: 'coulissant', fixe: 'fixe' }[v.type_ouverture];
  const pose = v.type_pose === 'neuf' ? ({ applique_int: 'applique', applique_ext: 'applique', tunnel: 'tunnel', feuillure: 'feuillure' }[v.position_pose] || 'applique') : (v.type_pose || 'renovation');
  return {
    ...nouvelleLigne(1), id: l.id, repere: [l.piece, l.designation].filter(Boolean).join(' · ') || l.num || 'Ouverture',
    produit: FAMILLE_V1[l.famille] || 'autre', quantite: Number(l.quantite) || 1,
    largeur: String(v.largeur_tableau || v.largeur_totale || v.largeur || v.largeur_toile || ''), hauteur: String(v.hauteur_tableau || v.hauteur_totale || v.hauteur_pose || v.avancee_toile || ''),
    avancee: String(v.avancee || v.profondeur || ''), reference: v.type_cote === 'dos_dormant' ? 'dos_dormant' : 'tableau', pose,
    ouverture: ouv || 'battant', vantaux: Number(v.vantaux) || 1, sens: v.sens || '', vue: v.vue || 'interieure',
    matiere: v.materiau || 'PVC', couleur_int: v.coloris_int || v.coloris_ext || 'Blanc', couleur_ext: v.coloris_ext || 'Blanc',
    manoeuvre: v.manoeuvre || 'manuelle', implantation: v.implantation || 'adossee', type_portail: ['coulissant', 'autoportant', 'telescopique'].includes(v.type_portail) ? 'coulissant' : 'battant',
    remarques: [l.observations, l.v?.toile?.reference ? `Toile : ${l.v.toile.collection} ${l.v.toile.nom} ${l.v.toile.reference}` : ''].filter(Boolean).join(' · '),
    photos: (l.photos || []).map((p) => (typeof p === 'string' ? p : p.chemin)).filter(Boolean), croquis: l.croquis || null,
    nature: v.type_pose === 'renovation' || v.type_pose === 'depose_partielle' ? 'renovation' : v.type_pose === 'depose_totale' ? 'depose_totale' : v.type_pose === 'neuf' ? 'neuf' : undefined,
    ailes: v.ailes_recouvrement ? (v.ailes_recouvrement === 'sans' ? 'Sans aile' : `${v.ailes_recouvrement} mm`) : undefined,
    habillage: (v.habillage_ext || []).includes('Cornières') && (v.habillage_ext || []).includes('Bavette d’appui') ? 'Cornières + bavette' : (v.habillage_ext || [])[0],
    tapees: v.epaisseur_tapees && v.epaisseur_tapees !== 'autre' ? `${v.epaisseur_tapees} mm` : undefined,
    detail: { famille: l.famille, num: l.num, piece: l.piece, designation: l.designation, v: l.v, checklist: l.checklist }, // saisie détaillée conservée
  };
}

/* ---------- Schéma coté, dessiné d'après les données saisies ---------- */
export function SchemaOuverture({ l, taille = 240, cotes = true }) {
  const L = Number(l.largeur) || 1000, H = Number(l.hauteur) || 1200;
  const k = Math.min((taille - 70) / L, (taille - 60) / H);
  const w = Math.max(40, L * k), h = Math.max(40, H * k);
  const x0 = 20, y0 = 14;
  const trait = { stroke: '#0F2A3D', strokeWidth: 1.6, fill: 'none' };
  const fin = { stroke: '#0F2A3D', strokeWidth: 1, fill: 'none' };
  const verre = { fill: '#DCEBF5', stroke: '#0F2A3D', strokeWidth: 1 };
  const elts = [];
  const p = l.produit;
  const vantaux = Math.max(1, Math.min(4, Number(l.vantaux) || 1));
  if (MENUISERIE.includes(p) || p === 'porte_service') {
    const ouv = p === 'fixe' ? 'fixe' : (p === 'coulissant' || p === 'galandage') ? 'coulissant' : l.ouverture;
    const n = ouv === 'fixe' ? 1 : vantaux;
    const lv = w / n;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * lv, m = 5;
      elts.push(<rect key={`v${i}`} x={x + m} y={y0 + m} width={lv - 2 * m} height={h - 2 * m} {...verre} />);
      if (ouv === 'battant' || ouv === 'oscillo_battant') {
        // Symbole vue intérieure : les traits partent des paumelles et se rejoignent côté poignée
        // (1 vantail : selon le sens ; 2 vantaux et plus : paumelles sur les côtés extérieurs)
        const droite = n === 1 ? /_d$/.test(sensDe(l)) : i >= n / 2;
        const charn = droite ? x + lv - m : x + m, oppose = droite ? x + m : x + lv - m;
        elts.push(<polyline key={`t${i}`} points={`${charn},${y0 + m} ${oppose},${y0 + h / 2} ${charn},${y0 + h - m}`} {...fin} strokeDasharray={/^poussant/.test(sensDe(l)) ? '5 4' : undefined} />);
        if (ouv === 'oscillo_battant' && (n === 1 || i === n - 1)) elts.push(<polyline key={`o${i}`} points={`${x + m},${y0 + h - m} ${x + lv / 2},${y0 + m} ${x + lv - m},${y0 + h - m}`} {...fin} />);
      } else if (ouv === 'soufflet') {
        elts.push(<polyline key={`s${i}`} points={`${x + m},${y0 + h - m} ${x + lv / 2},${y0 + m} ${x + lv - m},${y0 + h - m}`} {...fin} />);
      } else if (ouv === 'coulissant') {
        const y = y0 + h / 2, dir = n === 1 ? 1 : i < n / 2 ? 1 : -1, cx = x + lv / 2;
        elts.push(<line key={`f${i}`} x1={cx - 12 * dir} y1={y} x2={cx + 12 * dir} y2={y} {...fin} markerEnd="url(#fleche)" />);
      } else if (ouv === 'fixe') {
      }
    }
    if (n > 1 && ouv !== 'coulissant') for (let i = 1; i < n; i++) elts.push(<line key={`m${i}`} x1={x0 + i * lv} y1={y0} x2={x0 + i * lv} y2={y0 + h} {...trait} />);
    if (l.volet && l.volet !== 'aucun') elts.push(<rect key="coffre" x={x0} y={y0 - 10} width={w} height={10} fill="#F2B832" stroke="#0F2A3D" strokeWidth="1" />);
  } else if (p === 'porte_entree' || p === 'portillon') {
    elts.push(<rect key="v" x={x0 + 5} y={y0 + 5} width={w - 10} height={h - 5} fill="#E8EEF2" stroke="#0F2A3D" strokeWidth="1" />);
    const hx = /_d$/.test(sensDe(l)) ? x0 + 14 : x0 + w - 14;
    elts.push(<circle key="p" cx={hx} cy={y0 + h * 0.55} r="3.5" fill="#0F2A3D" />);
  } else if (['porte_garage', 'volet_roulant', 'bso', 'store_screen', 'store_interieur'].includes(p)) {
    const lames = p === 'porte_garage' ? 5 : 10;
    for (let i = 1; i < lames; i++) elts.push(<line key={`l${i}`} x1={x0} y1={y0 + (h * i) / lames} x2={x0 + w} y2={y0 + (h * i) / lames} {...fin} />);
    if (p !== 'porte_garage' && p !== 'store_interieur') elts.push(<rect key="coffre" x={x0} y={y0 - 10} width={w} height={10} fill="#F2B832" stroke="#0F2A3D" strokeWidth="1" />);
  } else if (p === 'volet_battant' || p === 'persienne') {
    elts.push(<line key="m" x1={x0 + w / 2} y1={y0} x2={x0 + w / 2} y2={y0 + h} {...trait} />);
    for (let i = 1; i < 6; i++) { elts.push(<line key={`a${i}`} x1={x0 + 6} y1={y0 + (h * i) / 6} x2={x0 + w / 2 - 6} y2={y0 + (h * i) / 6} {...fin} />); elts.push(<line key={`b${i}`} x1={x0 + w / 2 + 6} y1={y0 + (h * i) / 6} x2={x0 + w - 6} y2={y0 + (h * i) / 6} {...fin} />); }
  } else if (p === 'pergola' || p === 'store_banne' || p === 'carport' || p === 'toile') {
    for (let i = 1; i < 8; i++) elts.push(<line key={`r${i}`} x1={x0 + (w * i) / 8} y1={y0} x2={x0 + (w * i) / 8} y2={y0 + h} {...fin} />);
  } else if (p === 'cloture' || p === 'garde_corps' || p === 'portail') {
    const n = Math.max(6, Math.round(w / 9));
    for (let i = 1; i < n; i++) elts.push(<line key={`b${i}`} x1={x0 + (w * i) / n} y1={y0 + 4} x2={x0 + (w * i) / n} y2={y0 + h - 4} {...fin} />);
    if (p === 'portail') elts.push(l.type_portail === 'coulissant'
      ? <line key="f" x1={x0 + w / 2 - 14} y1={y0 + h / 2} x2={x0 + w / 2 + 14} y2={y0 + h / 2} stroke="#0F2A3D" strokeWidth="2" markerEnd="url(#fleche)" />
      : <line key="m" x1={x0 + w / 2} y1={y0} x2={x0 + w / 2} y2={y0 + h} stroke="#0F2A3D" strokeWidth="2.4" />);
  } else if (p === 'moustiquaire') {
    for (let i = 1; i < 10; i++) { elts.push(<line key={`h${i}`} x1={x0} y1={y0 + (h * i) / 10} x2={x0 + w} y2={y0 + (h * i) / 10} stroke="#9AA8B2" strokeWidth=".6" />); elts.push(<line key={`v${i}`} x1={x0 + (w * i) / 10} y1={y0} x2={x0 + (w * i) / 10} y2={y0 + h} stroke="#9AA8B2" strokeWidth=".6" />); }
  }
  const t = (v) => (v ? `${v}` : '?');
  return (
    <svg className="schema-ouverture" viewBox={`0 0 ${taille} ${taille}`} width={taille} height={taille} role="img" aria-label={`Schéma ${NOM_PRODUIT[p] || ''} ${t(l.largeur)} × ${t(l.hauteur)} mm`}>
      <defs><marker id="fleche" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#0F2A3D" /></marker></defs>
      {cintre(l) ? (() => {
        // Hauteur de l'arc à l'échelle : flèche relevée, sinon valeur type selon la forme
        const fm = flecheDe(l);
        const f = Math.min(h * 0.75, fm ? fm * k : l.forme === 'plein_cintre' ? w / 2 : l.forme === 'anse_panier' ? w * 0.3 : w * 0.16);
        const d = `M${x0},${y0 + h} L${x0},${y0 + f} A${w / 2},${f} 0 0 1 ${x0 + w},${y0 + f} L${x0 + w},${y0 + h} Z`;
        const id = `cintre-${String(l.id || '').replace(/\W/g, '')}-${taille}`;
        return (<>
          <defs><clipPath id={id}><path d={d} /></clipPath></defs>
          <g clipPath={`url(#${id})`}>{elts}</g>
          <path d={d} {...trait} strokeWidth="2.4" />
          <line x1={x0} y1={y0 + f} x2={x0 + w} y2={y0 + f} stroke="#0F2A3D" strokeWidth=".8" strokeDasharray="3 3" />
        </>);
      })() : (<>
        <rect x={x0} y={y0} width={w} height={h} {...trait} strokeWidth="2.4" />
        {elts}
      </>)}
      {cotes && <text x={4} y={taille - 4} fontSize="10" fill="#536370">{[avecSens(l) && NOM_SENS[sensDe(l)], l.vue === 'exterieure' ? 'vue extérieure' : 'vue intérieure'].filter(Boolean).join(' · ')}</text>}
      {cotes && (
        <g fontSize="12" fill="#B4432E" stroke="none" fontWeight="600">
          <line x1={x0} y1={y0 + h + 14} x2={x0 + w} y2={y0 + h + 14} stroke="#B4432E" strokeWidth="1" />
          <line x1={x0} y1={y0 + h + 9} x2={x0} y2={y0 + h + 19} stroke="#B4432E" />
          <line x1={x0 + w} y1={y0 + h + 9} x2={x0 + w} y2={y0 + h + 19} stroke="#B4432E" />
          <text x={x0 + w / 2} y={y0 + h + 30} textAnchor="middle">{t(l.largeur)}</text>
          <line x1={x0 + w + 12} y1={y0} x2={x0 + w + 12} y2={y0 + h} stroke="#B4432E" strokeWidth="1" />
          <line x1={x0 + w + 7} y1={y0} x2={x0 + w + 17} y2={y0} stroke="#B4432E" />
          <line x1={x0 + w + 7} y1={y0 + h} x2={x0 + w + 17} y2={y0 + h} stroke="#B4432E" />
          <text x={x0 + w + 18} y={y0 + h / 2} transform={`rotate(90 ${x0 + w + 18} ${y0 + h / 2})`} textAnchor="middle">{t(l.hauteur)}</text>
        </g>
      )}
    </svg>
  );
}

/* ---------- Croquis à main levée ---------- */
function Croquis({ onValider, onFermer }) {
  const ref = useRef();
  const dessin = useRef(false);
  const traits = useRef([]);
  const [couleur, setCouleur] = useState('#0F2A3D');
  const [vide, setVide] = useState(true);
  const redessiner = useCallback(() => {
    const c = ref.current; const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(2, 2);
    // Quadrillage léger, pour dessiner droit
    ctx.strokeStyle = '#E3E9ED'; ctx.lineWidth = 1;
    for (let x = 0; x < c.width / 2; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height / 2); ctx.stroke(); }
    for (let y = 0; y < c.height / 2; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width / 2, y); ctx.stroke(); }
    for (const t of traits.current) {
      ctx.strokeStyle = t.c; ctx.lineWidth = t.c === '#fff' ? 16 : 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); t.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }
  }, []);
  useEffect(() => { const c = ref.current; const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2; redessiner(); }, [redessiner]);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e) => { dessin.current = true; traits.current.push({ c: couleur, p: [pos(e)] }); ref.current.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!dessin.current) return; traits.current[traits.current.length - 1].p.push(pos(e)); setVide(false); redessiner(); };
  const up = () => { dessin.current = false; };
  const annuler = () => { traits.current.pop(); setVide(!traits.current.length); redessiner(); };
  const valider = () => ref.current.toBlob((b) => onValider(new File([b], `croquis-${Date.now()}.png`, { type: 'image/png' })), 'image/png');
  return (
    <div className="croquis">
      <div className="croquis-outils">
        {[['#0F2A3D', 'Noir'], ['#B4432E', 'Rouge'], ['#2A5F8F', 'Bleu']].map(([c, nom]) => <button key={c} type="button" className={couleur === c ? 'choisi' : ''} style={{ '--c': c }} onClick={() => setCouleur(c)} aria-label={`Crayon ${nom}`}><i /></button>)}
        <button type="button" className={couleur === '#fff' ? 'choisi' : ''} onClick={() => setCouleur('#fff')} aria-label="Gomme"><Eraser size={18} /></button>
        <button type="button" onClick={annuler} aria-label="Annuler le dernier trait"><Undo2 size={18} /></button>
      </div>
      <canvas ref={ref} className="croquis-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <div className="actions-bas"><Bouton variante="secondaire" onClick={onFermer}>Annuler</Bouton><Bouton icone={Check} onClick={valider} disabled={vide}>Enregistrer le croquis</Bouton></div>
    </div>
  );
}

/* ---------- Cohérence avec le devis : écart de cotes au-delà de 30 mm ---------- */
const ECART_MAX = 30;
function ecartsDevis(l) {
  const out = [];
  for (const [k, kd, nom] of [['largeur', 'devis_largeur', 'largeur'], ['hauteur', 'devis_hauteur', 'hauteur']]) {
    const a = Number(l[k]), d = Number(l[kd]);
    if (a && d && Math.abs(a - d) > ECART_MAX) out.push(`${nom} ${a} mm au lieu de ${d} mm au devis (${a > d ? '+' : ''}${a - d} mm)`);
  }
  return out;
}
const texteEcart = (l) => ecartsDevis(l).join(' ; ');

/* ---------- Options du devis : seulement ce que la fiche ne demande pas déjà ---------- */
// Ce que le client doit valider : couleurs, vitrage, poignées, clés, seuil, petits-bois, aération, accessoires, modèle, toile, lambrequin, motorisation…
const OPTION_ESSENTIELLE = /couleur|coloris|teinte|\bral\b|vitrage|vitr[ée]|opaque|d[ée]poli|feuillet|s[ée]curit|phonique|poign[ée]e|cuvette|b[ée]quille|\bcl[ée]s?\b|serrure|cylindre|seuil|pmr|petits?[- ]?bois|croisillon|a[ée]ration|entr[ée]e d.air|grille|ventil|ferme[- ]porte|limiteur|entreb[âa]illeur|moteur|motoris|t[ée]l[ée]commande|commande|capteur|\bled\b|[ée]clairage|cr[ée]mone|verrou|moustiquaire|volet|lames?\b|coffre|coulisse|tablier|toile|lambrequin|jonc|ourlet|fourreau|armature|structure|accessoire|espagnolette|arr[êe]ts?\b|penture|gonds?\b|barres?\b|[ée]charpe|persienn|mod[èe]le|hublot|portillon|panneau|imposte|tierce|fixe lat|tirage|heurtoir|judas/i;
const PAS_OPTION = /corni[eè]re|bavette|habillage|couvre[- ]?joint|dormant|pose en|pose sur|^dimensions?\b|\buw\b|\bsw\b|\bug\b|tlw|performance|surcharge|biblioth|[ée]co[- ]?contribution|fabrication|garantie|hauteur de poign[ée]e standard|[ée]ligible|aev|intercalaire|ouvrant principal|\btirant\b|\bpoussant\b|vue int[ée]rieure\)?$/i;
const optionsDevis = (l) => (l.devis_lignes || []).filter((x) => OPTION_ESSENTIELLE.test(x) && !PAS_OPTION.test(x));

/* ---------- Reprise du devis : une ouverture par produit, avec ses lignes d'options à cocher ---------- */
function RepriseDevis({ chantierId, existantes = [], onAjouter, onFermer }) {
  const [message, setMessage] = useState('Recherche du devis dans le dossier…');
  const [liste, setListe] = useState(null);
  const lire = useCallback(async (fichiers) => {
    setListe(null);
    try {
      const toutes = [];
      for (const f of fichiers) {
        setMessage(`Lecture de ${f.name}…`);
        toutes.push(...extrairePositionsDevis(await textePdf(f, setMessage, { toutesPages: true })).positions);
      }
      // Rattachement proposé : ouverture existante de mêmes cotes (sinon même rang), sinon nouvelle ouverture
      const prises = new Set();
      setListe(toutes.map((p, i) => {
        const L = String(p.v.largeur_tableau || p.v.largeur || ''), H = String(p.v.hauteur_tableau || p.v.profondeur || '');
        let cible = existantes.find((e) => !prises.has(e.id) && e.largeur === L && e.hauteur === H);
        if (!cible && existantes.length === toutes.length) cible = existantes[i];
        if (cible) prises.add(cible.id);
        return { ...p, garder: true, cible: cible?.id || '' };
      }));
      if (!toutes.length) setMessage('Aucune ligne de produit reconnue dans ce devis.');
    } catch (e) { setMessage(`Lecture impossible : ${e.message}`); setListe([]); }
  }, []);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('pieces_jointes').select('chemin, nom, mime').eq('entite', 'chantier').eq('entite_id', chantierId).eq('dossier', 'devis').order('created_at', { ascending: false }).limit(3);
      const pdfs = (data || []).filter((d) => /pdf/i.test(d.mime || '') || /\.pdf$/i.test(d.nom || ''));
      if (!pdfs.length) { setMessage('Aucun devis PDF dans le dossier : choisissez le fichier.'); setListe([]); return; }
      const fichiers = [];
      for (const d of pdfs) { const { data: b } = await supabase.storage.from('documents').download(d.chemin); if (b) fichiers.push(new File([b], d.nom || 'devis.pdf', { type: 'application/pdf' })); }
      lire(fichiers);
    })();
  }, [chantierId, lire]);
  const choisir = <label className="btn btn-secondaire"><FileDown size={16} /> Choisir le devis PDF<input type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) lire(f); }} /></label>;
  if (liste === null) return <p className="discret"><span className="rotation spin" /> {message}</p>;
  if (!liste.length) return <div className="pile"><p className="discret">{message}</p><div className="actions-bas">{choisir}<Bouton variante="secondaire" onClick={onFermer}>Fermer</Bouton></div></div>;
  const gardees = liste.filter((p) => p.garder);
  return (
    <div className="pile">
      <p><b>{liste.length} produit(s)</b> trouvé(s) dans le devis. Pour chacun, ses lignes (options, accessoires, aérations…) sont ajoutées à l’ouverture choisie, ou créent une nouvelle ouverture. Elles se cochent ensuite avec le client.</p>
      <div className="reprise-liste">
        {liste.map((p, i) => (
          <label key={i} className={`reprise-ligne ${p.garder ? '' : 'ecartee'}`}>
            <input type="checkbox" checked={p.garder} onChange={(e) => setListe((l) => l.map((x, j) => (j === i ? { ...x, garder: e.target.checked } : x)))} />
            <span className="reprise-corps"><b>{p.designation}</b><span className="discret">{p.v.largeur_tableau || p.v.largeur || '?'} × {p.v.hauteur_tableau || p.v.profondeur || '?'} mm · {p.quantite} u · {optionsDevis({ devis_lignes: (p.extrait || '').split('\n') }).length} option(s) à confirmer</span>
              {existantes.length > 0 && <select value={p.cible} onChange={(e) => setListe((l) => l.map((x, j) => (j === i ? { ...x, cible: e.target.value } : x)))} aria-label="Rattacher à"><option value="">Nouvelle ouverture</option>{existantes.map((e, k) => <option key={e.id} value={e.id}>Ajouter les options à : {k + 1}. {e.repere} ({e.largeur || '?'} × {e.hauteur || '?'})</option>)}</select>}
            </span>
          </label>
        ))}
      </div>
      <div className="actions-bas">{choisir}<Bouton variante="secondaire" onClick={onFermer}>Annuler</Bouton><Bouton icone={Plus} disabled={!gardees.length} onClick={() => onAjouter(gardees)}>Reprendre {gardees.length} produit(s)</Bouton></div>
    </div>
  );
}

/* ---------- Saisie d'une ouverture ---------- */
function FormLigne({ ligne, chantierId, onChange, onFermer }) {
  const confirmerEcart = useConfirm();
  const { profil } = useAuth();
  const toast = useToast();
  const [l, setL] = useState(ligne);
  const [croquis, setCroquis] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const maj = (patch) => setL((x) => { const n = { ...x, ...patch }; onChange(n); return n; });
  const set = (k) => (e) => maj({ [k]: e.target.value });
  const menuiserie = MENUISERIE.includes(l.produit);
  const ajouterPhotos = async (fichiers) => {
    setEnvoi(true);
    try {
      const chemins = [];
      for (const f of fichiers) chemins.push(await televerser(f, { entite: 'chantier', id: chantierId, dossier: 'metre', auteur: profil.id }));
      maj({ photos: [...(l.photos || []), ...chemins] });
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const enregistrerCroquis = async (f) => {
    setEnvoi(true);
    try { const chemin = await televerser(f, { entite: 'chantier', id: chantierId, dossier: 'metre', auteur: profil.id }); maj({ croquis: chemin }); setCroquis(false); }
    catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const manquants = pointsManquants(l);
  const choix = (k, options) => <select id={`m-${k}`} className={l[k] === '' || l[k] == null ? 'a-choisir' : ''} value={l[k] ?? ''} onChange={set(k)}>{!options.some((o) => (Array.isArray(o) ? o[0] : o) === '') && <option value="" disabled>— Choisir —</option>}{options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[0] === '' && o[1] === '—' ? '— Choisir —' : o[1]}</option> : <option key={o} value={o}>{o === '' ? '— Choisir —' : o}</option>))}</select>;
  const mm = (k, label) => <Champ label={label}><input id={`m-${k}`} inputMode="numeric" value={l[k]} onChange={(e) => maj({ [k]: e.target.value.replace(/[^\d]/g, '') })} placeholder="mm" /></Champ>;
  return (
    <div className="metre-form">
      <div className="metre-apercu">
        <SchemaOuverture l={l} taille={260} />
        <span className="discret">{NOM_PRODUIT[l.produit]} · {l.largeur || '?'} × {l.hauteur || '?'} mm{l.quantite > 1 ? ` · ×${l.quantite}` : ''}</span>
      </div>
      <div className="formulaire">
        <Champ label="Repère (pièce, façade…)"><input id="m-repere" value={l.repere} onChange={set('repere')} /></Champ>
        <Champ label="Produit">{choix('produit', PRODUITS)}</Champ>
        {mm('largeur', LINEAIRES.includes(l.produit) ? 'Longueur (mm)' : l.produit === 'toile' ? 'Largeur de toile (mm)' : 'Largeur (mm)')}
        {mm('hauteur', l.produit === 'toile' ? 'Longueur / avancée de toile (mm)' : 'Hauteur (mm)')}
        {(l.devis_largeur || l.devis_hauteur) && <p className={`champ champ-large ecart-devis ${ecartsDevis(l).length ? 'alerte' : ''}`}>{ecartsDevis(l).length ? `⚠ Écart avec le devis : ${texteEcart(l)}. Vérifiez la cote avant de valider.` : `Devis : ${l.devis_largeur || '?'} × ${l.devis_hauteur || '?'} mm — cotes cohérentes.`}</p>}
        {AVANCEE.includes(l.produit) && mm('avancee', 'Avancée / projection (mm)')}
        {['pergola', 'carport'].includes(l.produit) && <Champ label="Implantation">{choix('implantation', IMPLANTATIONS)}</Champ>}
        {l.produit === 'porte_garage' && <Champ label="Type de porte">{choix('type_garage', TYPES_GARAGE)}</Champ>}
        {['portail', 'portillon'].includes(l.produit) && l.produit === 'portail' && <Champ label="Type de portail">{choix('type_portail', TYPES_PORTAIL)}</Champ>}
        {l.produit === 'store_interieur' && <Champ label="Type de store">{choix('type_store', TYPES_STORE_INT)}</Champ>}
        {['cloture', 'garde_corps', 'portail', 'portillon', 'pergola', 'carport'].includes(l.produit) && <Champ label="Sol / fixation"><input id="m-fixation" value={l.fixation || ''} onChange={set('fixation')} placeholder="Ex. : dalle béton, terre, muret, fixation à l’anglaise…" /></Champ>}
        <Champ label="Cote prise en">{choix('reference', REFERENCES)}</Champ>
        {AVEC_FORME.includes(l.produit) && <Champ label="Forme"><select id="m-forme" className={l.forme ? '' : 'a-choisir'} value={l.forme || ''} onChange={(e) => maj({ forme: e.target.value })}><option value="" disabled>— Choisir —</option>{FORMES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>}
        {cintre(l) && mm('hauteur_naissance', 'Hauteur aux naissances (côtés, mm)')}
        {cintre(l) && <p className="champ champ-large discret" style={{ margin: 0 }}>Hauteur = cote au sommet de l’arc. {flecheDe(l) !== null ? `Flèche de l’arc : ${flecheDe(l)} mm.` : 'Relevez aussi la hauteur aux naissances pour connaître la flèche.'}{l.forme === 'plein_cintre' && Number(l.largeur) && flecheDe(l) !== null && Math.abs(flecheDe(l) - Number(l.largeur) / 2) > 20 ? ` ⚠ Un plein cintre a normalement une flèche égale à la demi-largeur (${Math.round(Number(l.largeur) / 2)} mm).` : ''}</p>}
        <Champ label="Quantité"><input id="m-quantite" inputMode="numeric" value={l.quantite} onChange={(e) => maj({ quantite: Number(e.target.value.replace(/\D/g, '')) || 1 })} /></Champ>
        {['porte_entree', 'porte_service', 'porte_garage', 'volet_roulant', 'moustiquaire'].includes(l.produit) && <Champ label="Type de pose">{choix('pose', POSES)}</Champ>}
        {menuiserie && !['fixe', 'coulissant', 'galandage'].includes(l.produit) && <Champ label="Type d’ouverture"><select id="m-ouverture" className={l.ouverture ? '' : 'a-choisir'} value={l.ouverture === 'oscillo_battant' ? 'battant' : l.ouverture || ''} onChange={(e) => maj({ ouverture: e.target.value })}><option value="" disabled>— Choisir —</option>{OUVERTURES_CHOIX.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>}
        {menuiserie && ['battant', 'oscillo_battant'].includes(l.ouverture) && !['fixe', 'coulissant', 'galandage'].includes(l.produit) && <Champ label="Oscillo-battant"><select id="m-oscillo" value={l.ouverture === 'oscillo_battant' ? 'oui' : 'non'} onChange={(e) => maj({ ouverture: e.target.value === 'oui' ? 'oscillo_battant' : 'battant' })}><option value="non">Non</option><option value="oui">Oui</option></select></Champ>}
        {menuiserie && l.produit !== 'fixe' && <Champ label="Vantaux">{choix('vantaux', [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}</Champ>}
        {avecSens(l) && <Champ label={menuiserie && Number(l.vantaux) > 1 ? 'Sens d’ouverture de l’ouvrant principal' : Number(l.vantaux_volet) > 1 ? 'Sens d’ouverture du vantail de service' : 'Sens d’ouverture'}><select id="m-sens" className={sensDe(l) ? '' : 'a-choisir'} value={sensDe(l)} onChange={(e) => maj({ sens: e.target.value })}><option value="" disabled>— Choisir —</option>{SENS4.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>}
        {avecSens(l) && <Champ label="Vue"><select id="m-vue" className={l.vue ? '' : 'a-choisir'} value={l.vue || ''} onChange={(e) => maj({ vue: e.target.value })}><option value="" disabled>— Choisir —</option>{VUES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>}
        {menuiserie && (
          <>
            <Champ label="Pose"><select id="m-nature" className={l.nature ? '' : 'a-choisir'} value={l.nature || ''} onChange={(e) => { const n = e.target.value; maj({ nature: n, pose: n === 'renovation' ? 'renovation' : (NOM_POSITION[l.pose] ? l.pose : '') }); }}><option value="" disabled>— Choisir —</option>{NATURES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>
            {!l.nature ? null : l.nature === 'renovation' ? (
              <>
                <Champ label="Ailes de recouvrement">{choix('ailes_cotes', [['', '— Choisir —'], ['4 côtés', '4 côtés'], ['3 côtés', '3 côtés (sans appui)']])}</Champ>
                <Champ label="Largeur des ailes">{choix('ailes', LARGEURS_AILES)}</Champ>
                <Champ label="Habillage extérieur">{choix('habillage', HABILLAGES)}</Champ>
                {l.ailes_cotes === '3 côtés' && <Champ label="Seuil PMR">{choix('seuil_pmr', [['', '— Choisir —'], ['Non', 'Non'], ['Oui', 'Oui']])}</Champ>}
                {/^Cornières/.test(l.habillage || '') && <Champ label="Section des cornières (mm)">{choix('section_corniere', SECTIONS_CORNIERE)}</Champ>}
              </>
            ) : (
              <>
                <Champ label="Position de pose"><select id="m-pose" className={NOM_POSITION[l.pose] ? '' : 'a-choisir'} value={NOM_POSITION[l.pose] ? l.pose : ''} onChange={(e) => maj({ pose: e.target.value })}><option value="" disabled>— Choisir —</option>{POSITIONS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>
                {['applique', 'applique_ext'].includes(l.pose) && <Champ label="Épaisseur des tapées d’isolation">{choix('tapees', TAPEES)}</Champ>}
              </>
            )}
          </>
        )}
        <Champ label="Matière">{choix('matiere', MATIERES)}</Champ>
        {(menuiserie || ['porte_entree', 'porte_service', 'porte_garage'].includes(l.produit)) && <Champ label="Couleur intérieure"><ChampRal id="m-ci" valeur={l.couleur_int} onChange={(x) => maj({ couleur_int: x })} /></Champ>}
        <Champ label={menuiserie || ['porte_entree', 'porte_service', 'porte_garage'].includes(l.produit) ? 'Couleur extérieure' : ['store_banne', 'pergola', 'carport', 'store_screen'].includes(l.produit) ? 'Couleur de l’armature' : ['volet_battant', 'persienne', 'volet_roulant', 'bso'].includes(l.produit) ? 'Couleur du volet' : 'Couleur'}><ChampRal id="m-ce" valeur={l.couleur_ext} onChange={(x) => maj({ couleur_ext: x })} /></Champ>
        {menuiserie && <Champ label="Vitrage">{choix('vitrage', VITRAGES)}</Champ>}
        {menuiserie && <Champ label="Volet">{choix('volet', VOLETS)}</Champ>}
        {(['volet_roulant', 'bso', 'store_banne', 'store_screen', 'store_interieur', 'pergola', 'porte_garage', 'portail', 'fenetre_toit'].includes(l.produit) || (l.volet && l.volet !== 'aucun')) && <Champ label="Manœuvre">{choix('manoeuvre', MANOEUVRES)}</Champ>}
        {menuiserie && mm('allege', 'Hauteur d’allège (mm)')}
        {(SPECIFIQUES[l.produit] || []).filter(([, , , , si]) => !si || si(l)).map(([k, label, t, o]) => (
          t === 'mm' ? <span key={k} style={{ display: 'contents' }}>{mm(k, label)}</span>
            : t === 'choix' ? <Champ key={k} label={label}>{choix(k, o)}</Champ>
              : <Champ key={k} label={label}><input id={`m-${k}`} value={l[k] || ''} onChange={set(k)} placeholder={typeof o === 'string' ? o : ''} /></Champ>
        ))}
        {optionsDevis(l).length > 0 && (
          <div className="champ champ-large options-devis">
            <span className="champ-label">Options du devis à confirmer avec le client ({optionsDevis(l).filter((x) => l.devis_coches?.[x]).length} / {optionsDevis(l).length})</span>
            {optionsDevis(l).map((x) => (
              <label key={x}><input type="checkbox" checked={!!l.devis_coches?.[x]} onChange={(e) => maj({ devis_coches: { ...l.devis_coches, [x]: e.target.checked } })} /> {x}</label>
            ))}
          </div>
        )}
        <Champ label="Remarques (finitions, accès, dépose, électricité…)" large><textarea id="m-remarques" rows={2} value={l.remarques} onChange={set('remarques')} /></Champ>
      </div>
      <div className="metre-medias">
        <BoutonsPhotos libelle="Photo" nombre={l.photos?.length || 0} onFichiers={(f) => ajouterPhotos(f)} />
        <Bouton variante="secondaire" icone={PenLine} onClick={() => setCroquis(true)}>{l.croquis ? 'Refaire le croquis' : 'Croquis à main levée'}</Bouton>
        {envoi && <span className="discret">Envoi…</span>}
      </div>
      {(l.photos?.length > 0 || l.croquis) && (
        <div className="metre-vignettes">
          {l.croquis && <figure><ImageStockee chemin={l.croquis} alt="Croquis" /><figcaption>Croquis</figcaption></figure>}
          {(l.photos || []).map((c) => <figure key={c}><ImageStockee chemin={c} alt="Photo" /><button type="button" className="lien" onClick={() => maj({ photos: l.photos.filter((x) => x !== c) })}>Retirer</button></figure>)}
        </div>
      )}
      {croquis && <Modal titre="Croquis" onClose={() => setCroquis(false)} large><Croquis onValider={enregistrerCroquis} onFermer={() => setCroquis(false)} /></Modal>}
      {!l.fait && manquants.length > 0 && (
        <div className="metre-manquants" role="status"><b>Pour valider cette position, complétez :</b> {manquants.join(' · ')}</div>
      )}
      <div className="actions-bas">
        {l.fait
          ? <><span className="produit-valide"><CloudCheck size={18} /> Produit validé</span><Bouton variante="fantome" onClick={() => maj({ fait: false })}>Annuler la validation</Bouton><Bouton onClick={onFermer}>Fermer</Bouton></>
          : <><Bouton variante="secondaire" onClick={onFermer}>Enregistrer et fermer</Bouton><Bouton variante="valider" icone={Check} disabled={manquants.length > 0} title={manquants.length ? `À compléter : ${manquants.join(', ')}` : ''} onClick={async () => { if (manquants.length) return; if (ecartsDevis(l).length && !(await confirmerEcart(`Écart avec le devis : ${texteEcart(l)}. Avez-vous bien revérifié la cote ?`, { titre: 'Cotes différentes du devis', libelle: 'Oui, cote vérifiée' }))) return; maj({ fait: true }); onFermer(); }}>{manquants.length ? `Valider (${manquants.length} point${manquants.length > 1 ? 's' : ''} à compléter)` : 'Valider ce produit'}</Bouton></>}
      </div>
    </div>
  );
}

/* ---------- Signature du client sur le métré ---------- */
function SignatureClient({ m, chantierId, client, verrouille, onSigne }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState(client || '');
  const [envoi, setEnvoi] = useState(false);
  const e = m.entete || {};
  const signer = async (fichier) => {
    setEnvoi(true);
    try {
      const chemin = await televerser(fichier, { entite: 'chantier', id: chantierId, dossier: 'metre', auteur: profil.id });
      await onSigne({ ...e, signature: chemin, signataire: nom.trim() || client || 'Client', signe_le: new Date().toISOString() });
      setOuvert(false); toast('Signature du client enregistrée');
    } catch (er) { toast(er.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="carte signature-metre">
      <div className="carte-tete"><h2>Validation du client</h2>{e.signature ? <Badge ton="vert">Signé</Badge> : <Badge ton="orange">À faire signer</Badge>}</div>
      <p className="discret">Le client confirme les cotes, sens d’ouverture, couleurs et options de chaque produit ci-dessus.</p>
      {e.signature ? (
        <div className="signature-faite">
          <ImageStockee chemin={e.signature} alt="Signature du client" />
          <span>Signé par <b>{e.signataire}</b> le {dateHeureFr(e.signe_le)}</span>
          {!verrouille && <Bouton taille="petit" variante="fantome" onClick={() => setOuvert(true)}>Refaire la signature</Bouton>}
        </div>
      ) : !verrouille && <Bouton icone={PenLine} onClick={() => setOuvert(true)}>Faire signer le client</Bouton>}
      {ouvert && (
        <Modal titre="Signature du client" onClose={() => setOuvert(false)}>
          <Champ label="Nom du signataire"><input value={nom} onChange={(ev) => setNom(ev.target.value)} /></Champ>
          <p className="discret">Je valide le métré : cotes, sens d’ouverture (vue intérieure sauf mention contraire), couleurs et options.</p>
          {envoi ? <p>Enregistrement…</p> : <PadSignature onValider={signer} libelle="Valider la signature" />}
        </Modal>
      )}
    </div>
  );
}

/* ---------- Page du métré d'un dossier ---------- */
export default function Metre() {
  const { id } = useParams();
  const toast = useToast();
  const confirmer = useConfirm();
  const { profil } = useAuth();
  const [ch, setCh] = useState(null);
  const [m, setM] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [edition, setEdition] = useState(null);
  const [reprise, setReprise] = useState(false);
  const [etat, setEtat] = useState('ok'); // ok | envoi | erreur
  const minuteur = useRef(null);

  const charger = useCallback(async () => {
    try {
      const c = await q(supabase.from('chantiers').select('id, numero, intitule, adresse, code_postal, ville, etape, clients(civilite, nom, prenom, societe, telephone)').eq('id', id).single());
      setCh(c);
      const { data } = await supabase.from('metres').select('*').eq('chantier_id', id).maybeSingle();
      setM(data ? { ...data, lignes: (data.lignes || []).map(versV1) } : { chantier_id: id, lignes: [], remarques: '', acces: '', statut: 'en_cours' });
    } catch (e) { setErreur(e.message); }
  }, [id]);
  useEffect(() => { charger(); }, [charger]);

  // Enregistrement automatique, une seconde après la dernière saisie
  const sauver = useCallback((nouveau) => {
    clearTimeout(minuteur.current);
    setEtat('envoi');
    minuteur.current = setTimeout(async () => {
      const { data, error } = await supabase.from('metres').upsert({ chantier_id: id, lignes: nouveau.lignes, remarques: nouveau.remarques || null, acces: nouveau.acces || null }, { onConflict: 'chantier_id' }).select('*').single();
      if (error) { setEtat('erreur'); toast('Enregistrement impossible : ' + error.message, 'erreur'); return; }
      setEtat('ok'); setM((x) => ({ ...x, id: data.id, statut: data.statut }));
    }, 900);
  }, [id, toast]);
  const modifier = (patch) => setM((x) => { const n = { ...x, ...patch }; sauver(n); return n; });
  const majLigne = (l) => modifier({ lignes: m.lignes.map((x) => (x.id === l.id ? l : x)) });
  const ajouter = (modele) => {
    const l = modele ? { ...modele, id: crypto.randomUUID?.() || String(Date.now()), repere: `${modele.repere} (copie)`, photos: [], croquis: null, fait: false } : nouvelleLigne(m.lignes.length + 1);
    modifier({ lignes: [...m.lignes, l] }); setEdition(l);
  };
  const reprendreDevis = (liste) => {
    const lignesDe = (p) => [...new Set((p.extrait || '').split('\n').map((x) => x.trim()).filter(Boolean))];
    let lignes = [...m.lignes]; let nouvelles = 0, completees = 0;
    for (const p of liste) {
      if (p.cible) {
        lignes = lignes.map((x) => (x.id === p.cible ? { ...x, devis_largeur: String(p.v.largeur_tableau || p.v.largeur || ''), devis_hauteur: String(p.v.hauteur_tableau || p.v.profondeur || ''), devis_lignes: [...new Set([...(x.devis_lignes || []), ...lignesDe(p)])], devis_coches: x.devis_coches || {} } : x));
        completees += 1;
      } else {
        // Quantité > 1 : une ouverture par unité, pour métrer chacune (cotes et vitrage peuvent différer)
        const n = Math.max(1, Number(p.quantite) || 1);
        for (let k = 1; k <= n; k++) {
          lignes.push({ ...versV1({ id: crypto.randomUUID?.() || String(Date.now() + Math.random()), famille: p.famille, designation: p.designation, quantite: 1, v: p.v }), repere: n > 1 ? `${p.designation} (${k}/${n})` : p.designation, devis_largeur: String(p.v.largeur_tableau || p.v.largeur || ''), devis_hauteur: String(p.v.hauteur_tableau || p.v.profondeur || ''), devis_lignes: lignesDe(p), devis_coches: {} });
          nouvelles += 1;
        }
      }
    }
    modifier({ lignes }); setReprise(false);
    toast([completees && `${completees} ouverture(s) complétée(s) avec les options du devis`, nouvelles && `${nouvelles} nouvelle(s) ouverture(s)`].filter(Boolean).join(' · '));
  };
  const detailler = (l) => {
    const n = Number(l.quantite) || 1;
    const base = l.repere.replace(/ \(\d+\/\d+\)$/, '');
    const copies = Array.from({ length: n }, (_, k) => ({ ...l, id: k === 0 ? l.id : (crypto.randomUUID?.() || String(Date.now() + Math.random() + k)), quantite: 1, repere: `${base} (${k + 1}/${n})`, fait: false, ...(k > 0 ? { photos: [], croquis: null, devis_coches: {} } : {}) }));
    const i = m.lignes.findIndex((x) => x.id === l.id);
    modifier({ lignes: [...m.lignes.slice(0, i), ...copies, ...m.lignes.slice(i + 1)] });
    toast(`${n} ouvertures à métrer séparément`);
  };
  const supprimer = async (l) => { if (await confirmer(`Supprimer « ${l.repere} » du métré ?`, { danger: true, libelle: 'Supprimer' })) modifier({ lignes: m.lignes.filter((x) => x.id !== l.id) }); };
  const enregistrerEntete = async (entete) => {
    clearTimeout(minuteur.current);
    const { data, error } = await supabase.from('metres').upsert({ chantier_id: id, lignes: m.lignes, remarques: m.remarques || null, acces: m.acces || null, entete }, { onConflict: 'chantier_id' }).select('*').single();
    if (error) throw new Error(error.message);
    setM((x) => ({ ...x, id: data.id, entete: data.entete }));
  };
  const valider = async () => {
    if (!m.entete?.signature && !(await confirmer('Le client n’a pas encore signé le métré. Valider quand même ?', { titre: 'Signature du client', libelle: 'Valider sans signature' }))) return;
    const nonValides = m.lignes.filter((l) => !l.fait);
    // Le métreur ne peut pas valider un métré dont des positions sont incomplètes ; seule la direction peut passer outre
    if (nonValides.length && !['direction', 'responsable'].includes(profil?.role)) return toast(`Validez d’abord chaque position (${nonValides.map((l) => l.repere).join(', ')}) : certains points ne sont pas renseignés.`, 'erreur');
    if (nonValides.length && !(await confirmer(`${nonValides.length} produit(s) pas encore validé(s) (sans ✓) : ${nonValides.map((l) => l.repere).join(', ')}. Valider le métré quand même ?`, { titre: 'Produits non validés', libelle: 'Valider quand même' }))) return;
    const ecarts = m.lignes.filter((l) => ecartsDevis(l).length);
    if (ecarts.length && !(await confirmer(`Cotes différentes du devis :\n${ecarts.map((l) => `• ${l.repere} : ${texteEcart(l)}`).join('\n')}\n\nCes écarts ont-ils été vérifiés ?`, { titre: 'Écarts avec le devis', libelle: 'Oui, vérifiés' }))) return;
    if (!m.entete?.temps?.heures && !(await confirmer('Le temps de pose n’est pas estimé (durée et nombre de poseurs). Valider quand même ?', { titre: 'Temps de travail', libelle: 'Valider quand même' }))) return;
    const incompletes = m.lignes.filter((l) => !l.largeur || !l.hauteur);
    if (incompletes.length && !(await confirmer(`${incompletes.length} ouverture(s) sans largeur ou hauteur. Valider quand même ?`, { libelle: 'Valider' }))) return;
    try {
      clearTimeout(minuteur.current);
      const { data } = await supabase.from('metres').upsert({ chantier_id: id, lignes: m.lignes, remarques: m.remarques || null, acces: m.acces || null }, { onConflict: 'chantier_id' }).select('id').single();
      const { error } = await supabase.rpc('valider_metre', { p_metre: data.id });
      if (error) throw new Error(error.message);
      toast('Métré validé : le dossier passe à « Métré » et le bureau est prévenu'); signalerMaj(); charger();
    } catch (e) { toast(e.message, 'erreur'); }
  };

  if (erreur) return <Erreur message={erreur} onReessayer={charger} />;
  if (!ch || !m) return <Chargement />;
  const cl = ch.clients || {};
  const client = cl.societe || [cl.civilite, cl.prenom, cl.nom].filter(Boolean).join(' ');
  const adresse = [ch.adresse, ch.code_postal, ch.ville].filter(Boolean).join(' ');
  const valide = m.statut === 'valide';
  const total = m.lignes.reduce((s, l) => s + (Number(l.quantite) || 1), 0);

  return (
    <div className="metre-page">
      <div className="metre-tete">
        <Link to={`/chantiers/${id}`} className="metre-retour"><ArrowLeft size={16} /> Dossier {ch.numero}</Link>
        <h1><Ruler size={24} /> Métré — {client}</h1>
        <p className="discret">{ch.intitule}{adresse ? ` · ${adresse}` : ''}</p>
        <div className="metre-actions-tete">
          {adresse && <a className="btn btn-secondaire" href={lienWaze(adresse)} target="_blank" rel="noreferrer"><Navigation size={16} /> Waze</a>}
          {adresse && <a className="btn btn-secondaire" href={lienGps(adresse)} target="_blank" rel="noreferrer">Maps</a>}
          {cl.telephone && <a className="btn btn-secondaire" href={`tel:${cl.telephone.replace(/\s/g, '')}`}><Phone size={16} /> Appeler</a>}
          <Bouton variante="secondaire" icone={Printer} onClick={() => window.print()}>Imprimer la fiche</Bouton>
          <span className={`metre-etat ${etat}`}>{etat === 'envoi' ? <><CloudUpload size={15} /> Enregistrement…</> : etat === 'erreur' ? 'Non enregistré' : <><CloudCheck size={15} /> Enregistré</>}</span>
          {valide && <Badge ton="vert">Validé{m.valide_le ? ` le ${dateHeureFr(m.valide_le)}` : ''}</Badge>}
        </div>
      </div>

      <div className="carte formulaire">
        <Champ label="Accès au chantier (étage, stationnement, contraintes)" large><input id="m-acces" value={m.acces || ''} onChange={(e) => modifier({ acces: e.target.value })} /></Champ>
        <Champ label="Remarques générales" large><textarea id="m-rq" rows={2} value={m.remarques || ''} onChange={(e) => modifier({ remarques: e.target.value })} /></Champ>
        {(() => {
          // Temps de travail estimé par le métreur : repris dans les heures prévues du dossier à la validation
          const t = m.entete?.temps || {};
          const jours = Number(t.jours) || 0, poseurs = Number(t.poseurs) || 0, hj = Number(t.heures_jour) || 8;
          const calc = Math.round(jours * poseurs * hj * 10) / 10;
          const maj = (v) => {
            const n = { ...t, ...v };
            const h = Math.round((Number(n.jours) || 0) * (Number(n.poseurs) || 0) * (Number(n.heures_jour) || 8) * 10) / 10;
            const entete = { ...(m.entete || {}), temps: { ...n, heures: h || null } };
            setM((x) => ({ ...x, entete }));
            enregistrerEntete(entete).catch((e) => toast(e.message, 'erreur'));
          };
          return (
            <>
              <div className="separateur champ-large">Temps de travail estimé (pose){valide && <span className="discret" style={{ fontWeight: 400 }}> — modifiable après validation : les heures prévues du dossier suivent</span>}</div>
              <Champ label="Durée sur place"><select id="m-jours" value={t.jours ?? ''} onChange={(e) => maj({ jours: e.target.value })}>
                <option value="">— Choisir —</option>{[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10, 12, 15].map((j) => <option key={j} value={j}>{j < 1 ? '½ journée' : `${String(j).replace('.', ',')} jour${j > 1 ? 's' : ''}`}</option>)}
              </select></Champ>
              <Champ label="Nombre de poseurs"><select id="m-poseurs" value={t.poseurs ?? ''} onChange={(e) => maj({ poseurs: e.target.value })}>
                <option value="">— Choisir —</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} poseur{n > 1 ? 's' : ''}</option>)}
              </select></Champ>
              <Champ label="Heures par jour" aide={calc ? `Soit ${String(calc).replace('.', ',')} h de pose au total : reprises dans les heures prévues du dossier à la validation du métré.` : 'Le total sert au planning et au calcul de la marge.'}>
                <input id="m-hj" inputMode="decimal" value={t.heures_jour ?? 8} onChange={(e) => maj({ heures_jour: e.target.value.replace(',', '.') })} />
              </Champ>
              <Champ label="Matériel / remarque pour la pose (nacelle, échafaudage…)"><input id="m-tmat" value={t.materiel || ''} onChange={(e) => maj({ materiel: e.target.value })} /></Champ>
            </>
          );
        })()}
      </div>

      <div className="metre-liste">
        {m.lignes.map((l, i) => (
          <article key={l.id} className={`metre-ligne ${l.fait ? 'ligne-validee' : ''}`}>
            <button type="button" className="metre-ligne-schema" onClick={() => !valide && setEdition(l)} aria-label={`Modifier ${l.repere}`}><SchemaOuverture l={l} taille={150} />{l.fait && <span className="coche-validee" title="Produit validé"><Check size={22} strokeWidth={3} /></span>}</button>
            <div className="metre-ligne-corps">
              <strong>{i + 1}. {l.repere}{l.fait && <span className="texte-valide"> ✓ Validé</span>}</strong>
              <span>{NOM_PRODUIT[l.produit]}{l.quantite > 1 ? ` × ${l.quantite}` : ''} — <b>{l.largeur || '?'} × {l.hauteur || '?'}</b> mm{REFERENCES.find(([k]) => k === l.reference) ? ` (${REFERENCES.find(([k]) => k === l.reference)[1].toLowerCase()})` : ""}</span>
              <span className="discret">{[l.avancee && AVANCEE.includes(l.produit) && `avancée ${l.avancee} mm`, l.produit === 'porte_garage' && TYPES_GARAGE.find(([k]) => k === l.type_garage)?.[1], l.produit === 'portail' && TYPES_PORTAIL.find(([k]) => k === l.type_portail)?.[1], l.produit === 'store_interieur' && TYPES_STORE_INT.find(([k]) => k === l.type_store)?.[1], ['pergola', 'carport'].includes(l.produit) && IMPLANTATIONS.find(([k]) => k === l.implantation)?.[1], l.matiere, l.couleur_int === l.couleur_ext ? l.couleur_int : `${l.couleur_int} / ${l.couleur_ext}`, MENUISERIE.includes(l.produit) && (MENUISERIE.includes(l.produit) ? resumePose(l) : POSES.find(([k]) => k === l.pose)?.[1]), l.volet && l.volet !== 'aucun' && VOLETS.find(([k]) => k === l.volet)?.[1]].filter(Boolean).join(' · ')}</span>
              {resumeSpecifique(l).length > 0 && <span className="discret">{resumeSpecifique(l).join(' · ')}</span>}
              {optionsDevis(l).length > 0 && (
                <details className="options-carte" open={!optionsDevis(l).every((x) => l.devis_coches?.[x])}>
                  <summary><Badge ton={optionsDevis(l).every((x) => l.devis_coches?.[x]) ? 'vert' : 'orange'}>Options du devis : {optionsDevis(l).filter((x) => l.devis_coches?.[x]).length} / {optionsDevis(l).length} confirmées</Badge></summary>
                  {optionsDevis(l).map((x) => <label key={x}><input type="checkbox" disabled={valide} checked={!!l.devis_coches?.[x]} onChange={(e) => majLigne({ ...l, devis_coches: { ...l.devis_coches, [x]: e.target.checked } })} /> {x}</label>)}
                </details>
              )}
              {l.remarques && <span className="discret">{l.remarques}</span>}
              {(!l.largeur || !l.hauteur) && <Badge ton="orange">Cotes à compléter</Badge>}
              {ecartsDevis(l).length > 0 && <Badge ton="rouge">⚠ Écart avec le devis : {texteEcart(l)}</Badge>}
              {!valide && (
                <div className="metre-ligne-actions">
                  <Bouton taille="petit" variante="secondaire" onClick={() => setEdition(l)}>Modifier</Bouton>
                  {Number(l.quantite) > 1 && <Bouton taille="petit" variante="soleil" onClick={() => detailler(l)}>Métrer chacune ({l.quantite})</Bouton>}
                  <Bouton taille="petit" variante="fantome" icone={Copy} onClick={() => ajouter(l)}>Dupliquer</Bouton>
                  <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(l)} aria-label="Supprimer" />
                </div>
              )}
            </div>
          </article>
        ))}
        {!valide && <button type="button" className="metre-ajout" onClick={() => ajouter()}><Plus size={22} /> Ajouter une ouverture</button>}
        {!valide && <button type="button" className="metre-ajout metre-ajout-devis" onClick={() => setReprise(true)}><FileDown size={22} /> Reprendre les produits du devis</button>}
      </div>

      {m.lignes.length > 0 && <SignatureClient m={m} chantierId={id} client={client} verrouille={valide} onSigne={enregistrerEntete} />}

      {!valide && m.lignes.length > 0 && (
        <div className="metre-validation">
          <span>{m.lignes.filter((x) => x.fait).length} / {m.lignes.length} produit(s) validé(s) · {total} élément{total > 1 ? 's' : ''}</span>
          <Bouton variante="soleil" icone={Check} onClick={valider}>Valider le métré</Bouton>
        </div>
      )}

      {reprise && <Modal titre="Reprendre les produits du devis" onClose={() => setReprise(false)} large><RepriseDevis chantierId={id} existantes={m.lignes} onAjouter={reprendreDevis} onFermer={() => setReprise(false)} /></Modal>}
      {edition && (
        <Modal titre={edition.repere || 'Ouverture'} onClose={() => setEdition(null)} large>
          <FormLigne ligne={edition} chantierId={id} onChange={majLigne} onFermer={() => setEdition(null)} />
        </Modal>
      )}
    </div>
  );
}

/** Résumé du métré dans la fiche du dossier */
const NOM_NATURE = Object.fromEntries(NATURES);
/** Tableau des cotes, lisible sur le chantier par les poseurs */
function TableauCotes({ lignes }) {
  return (
    <div className="table-zone cotes-pose"><table>
      <thead><tr><th>Repère</th><th>Produit</th><th className="num">Qté</th><th className="num">L × H (mm)</th><th>Pose</th><th>Couleur</th><th>À savoir</th></tr></thead>
      <tbody>{lignes.map((l) => (
        <tr key={l.id}>
          <td><strong>{l.repere}</strong></td>
          <td>{NOM_PRODUIT[l.produit] || l.produit}{l.vantaux ? ` · ${l.vantaux} vtl` : ''}{sensDe(l) ? ` · ${NOM_SENS[sensDe(l)] || sensDe(l)}` : ''}</td>
          <td className="num">{l.quantite || 1}</td>
          <td className="num"><strong>{l.largeur || '?'} × {l.hauteur || (l.avancee ? `av. ${l.avancee}` : LINEAIRES.includes(l.produit) ? '—' : '?')}</strong>{l.reference ? <div className="discret">{l.reference === 'dos_dormant' ? 'dos de dormant' : 'tableau'}</div> : null}</td>
          <td>{[NOM_NATURE[l.nature], NOM_POSITION[l.pose], l.tapees && `tapées ${l.tapees}`, l.ailes && `ailes ${l.ailes}`, l.habillage].filter(Boolean).join(' · ') || '—'}</td>
          <td>{[l.couleur_ext, l.couleur_int && l.couleur_int !== l.couleur_ext ? `int. ${l.couleur_int}` : null].filter(Boolean).join(' / ') || '—'}</td>
          <td style={{ maxWidth: 260 }}>{[...resumeSpecifique(l), l.vitrage && `vitrage ${l.vitrage}`, l.volet && l.volet !== 'aucun' && `volet ${l.volet}`, l.manoeuvre && l.manoeuvre !== 'manuelle' && l.manoeuvre, l.remarques].filter(Boolean).join(' · ') || '—'}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export function BlocMetre({ chantierId, etape, titre, ouvertParDefaut = false }) {
  const [m, setM] = useState(undefined);
  const { profil } = useAuth();
  const toast = useToast();
  const [papiers, setPapiers] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const chargerPapiers = useCallback(() => supabase.from('pieces_jointes').select('id, nom, chemin, mime, created_at').eq('entite', 'chantier').eq('entite_id', chantierId).eq('dossier', 'metre_papier').order('created_at').then(({ data }) => setPapiers(data || [])), [chantierId]);
  useEffect(() => { supabase.from('metres').select('id, statut, lignes, valide_le, entete').eq('chantier_id', chantierId).maybeSingle().then(({ data }) => setM(data ? { ...data, lignes: (data.lignes || []).map(versV1) } : null)); chargerPapiers(); }, [chantierId, chargerPapiers]);
  // Métré fait sur papier : photos ou PDF déposés dans le dossier
  const deposer = async (fichiers) => {
    setEnvoi(true);
    try { for (const f of fichiers) await televerser(f, { entite: 'chantier', id: chantierId, dossier: 'metre_papier', auteur: profil.id }); toast(fichiers.length > 1 ? `${fichiers.length} pages de métré papier déposées` : 'Métré papier déposé'); chargerPapiers(); }
    catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const ouvrir = async (p) => { const { data, error } = await supabase.storage.from('documents').createSignedUrl(p.chemin, 600); if (error) return toast(error.message, 'erreur'); window.open(data.signedUrl, '_blank', 'noopener'); };
  const validerPapier = async () => {
    try { await q(supabase.from('chantiers').update({ etape: 'metrage' }).eq('id', chantierId).in('etape', ['prospect', 'devis', 'devis_signe'])); toast('Métré papier validé : le dossier passe à « Métré »'); signalerMaj(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  if (m === undefined) return null;
  const n = (m?.lignes || []).reduce((s, l) => s + (Number(l.quantite) || 1), 0);
  return (
    <div className="carte">
      <div className="carte-tete"><h2><Ruler size={16} /> {titre || 'Métré'}</h2>{m ? <Badge ton={m.statut === 'valide' ? 'vert' : 'orange'}>{m.statut === 'valide' ? 'Validé' : 'En cours'}</Badge> : <Badge>À faire</Badge>}</div>
      {m?.lignes?.length > 0 && (
        <div className="metre-resume">
          {m.lignes.slice(0, 6).map((l) => <div key={l.id}><SchemaOuverture l={l} taille={90} cotes={false} /><small>{l.repere}<br />{l.largeur || '?'} × {l.hauteur || '?'}</small></div>)}
          {m.lignes.length > 6 && <small className="discret">+ {m.lignes.length - 6} autre(s)</small>}
        </div>
      )}
      {m?.lignes?.length > 0 && <p style={{ margin: '8px 0 0' }}><Badge ton={m.lignes.every((l) => l.fait) ? 'vert' : 'orange'}>✓ {m.lignes.filter((l) => l.fait).length} / {m.lignes.length} produits validés</Badge> <Badge ton={m.entete?.signature ? 'vert' : 'orange'}>{m.entete?.signature ? `Signé par ${m.entete.signataire}` : 'Signature client à faire'}</Badge>{m.entete?.temps?.heures ? <> <Badge ton="info">Pose estimée : {String(m.entete.temps.jours).replace('.', ',')} j × {m.entete.temps.poseurs} poseur{m.entete.temps.poseurs > 1 ? 's' : ''} = {String(m.entete.temps.heures).replace('.', ',')} h</Badge></> : <> <Badge ton="orange">Temps de pose à estimer</Badge></>}</p>}
      {m?.lignes?.length > 0 && (
        <details className="cotes-details" open={ouvertParDefaut}>
          <summary>Voir toutes les cotes ({m.lignes.length} position{m.lignes.length > 1 ? 's' : ''})</summary>
          <TableauCotes lignes={m.lignes} />
        </details>
      )}
      <p className="discret" style={{ margin: '8px 0' }}>{m ? `${n} élément(s) métré(s)${m.valide_le ? `, validé le ${dateHeureFr(m.valide_le)}` : ''}.` : 'Le métreur saisit les cotes sur place, avec schéma et photos.'}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn btn-primaire" to={`/metre/${chantierId}`}><Ruler size={16} /> {m ? 'Ouvrir le métré' : 'Faire le métré'}</Link>
        <label className="btn btn-secondaire" style={{ cursor: 'pointer' }}><FileDown size={16} /> {envoi ? 'Envoi…' : 'Déposer un métré papier'}
          <input type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={(e) => { const x = [...e.target.files]; e.target.value = ''; if (x.length) deposer(x); }} />
        </label>
      </div>
      {papiers.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <strong style={{ fontSize: 14 }}>Métré papier ({papiers.length} page{papiers.length > 1 ? 's' : ''})</strong>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            {papiers.map((p) => (/^image\//.test(p.mime || '') ? (
              <button key={p.id} type="button" onClick={() => ouvrir(p)} title={p.nom} style={{ border: '1px solid var(--bordure, #ddd)', borderRadius: 8, padding: 0, width: 84, height: 84, overflow: 'hidden', background: 'none', cursor: 'pointer' }}><ImageStockee chemin={p.chemin} alt={p.nom} /></button>
            ) : <Bouton key={p.id} taille="petit" variante="secondaire" onClick={() => ouvrir(p)}>{p.nom}</Bouton>))}
          </div>
          {!m && ['prospect', 'devis', 'devis_signe'].includes(etape) && <Bouton taille="petit" variante="soleil" icone={Check} onClick={validerPapier} style={{ marginTop: 8 }}>Valider le métré papier</Bouton>}
        </div>
      )}
      <p className="discret" style={{ margin: '6px 0 0', fontSize: 12 }}>Métré fait sur papier : prenez-le en photo ou glissez le PDF ici, il reste dans le dossier.</p>
    </div>
  );
}
