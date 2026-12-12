/**
 * Reprise des positions d'un devis (ProDevis et devis équivalents, texte ou lecture OCR) pour pré-remplir le métré :
 * nombre de positions, désignation, quantité, cotes du devis, coloris, sens, pose, vitrage, gamme et fournisseur.
 * Les cotes du devis sont reprises telles quelles, à contrôler sur place : rien n'est converti.
 */
import { FAMILLE } from './metreCatalogue.js';
import { libelleRal, RAL_PAR_CODE } from './ral.js';

const sansAccent = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PRIX = String.raw`(?:\d{1,3}(?:[ .]\d{3})+|\d{1,6}),\d{2}`;
const RE_PRIX = new RegExp(String.raw`(?<![\d,])(${PRIX})\s+(${PRIX})(?:\s+\S{0,3})?\s*$`);
const RE_DIM = [
  /larg(?:eur)?\.?\s*:?\s*(\d[\d ]{1,6}?)\s*mm\s*[x×*]\s*haut(?:eur)?\.?\s*:?\s*(\d[\d ]{1,6}?)\s*mm/i,
  /\bL\.?\s*(\d{3,5})\s*(?:mm)?\s*[x×*]\s*H\.?\s*(\d{3,5})\s*(?:mm)?/,
  /\b(\d{3,5})\s*(?:mm)?\s*[x×]\s*(\d{3,5})\s*mm\b/i,
];
const FIN_BLOC = /^(dont [ée]co|d[ée]signation\b|r[èe]glement|acompte|total|bon pour accord)|fabrication fran/i;
const BRUIT = /version de la biblioth|surcharge [ée]nerg|inclus dans le prix|hauteur de poign[ée]e standard\s*$|^dont [ée]co/i;

/** Familles reconnues dans un libellé (ordre = priorité) */
const FAMILLES_TEXTE = [
  [/porte de garage.*(enroul)|enroulable.*garage/, 'garage_enroulable'], [/porte de garage.*basculant|basculante/, 'garage_basculante'], [/porte de garage|sectionnelle/, 'garage_sectionnelle'],
  [/galandage/, 'galandage'], [/coulissan|levant[- ]coulissant/, 'coulissant'], [/porte[- ]fenetre/, 'porte_fenetre'],
  [/porte de service/, 'porte_service'], [/porte interieure|bloc[- ]porte/, 'porte_interieure'], [/porte/, 'porte_entree'],
  [/volet roulant|volets roulants|\bvr\b/, 'volet_roulant'], [/persienne/, 'persienne'], [/volet coulissant/, 'volet_coulissant'], [/volet pliant/, 'volet_pliant'], [/volet/, 'volet_battant'],
  [/changement de toile|remplacement de toile|rentoilage|toile seule|toile de remplacement/, 'toile_remplacement'],
  [/\bbso\b|brise[- ]soleil/, 'bso'], [/store banne.*coffre|store coffre/, 'store_coffre'], [/store banne/, 'store_banne'], [/\bzip\b|screen/, 'store_zip'], [/store/, 'store_interieur'],
  [/pergola.*bioclim|bioclimatique/, 'pergola_bio'], [/pergola.*toile/, 'pergola_toile'], [/pergola|carport/, 'pergola_fixe'],
  [/moustiquaire/, 'moustiquaire'], [/portillon/, 'portillon'], [/portail/, 'portail'], [/cloture/, 'cloture'], [/garde[- ]corps/, 'garde_corps'],
  [/chassis fixe|fixe en dormant/, 'chassis_fixe'], [/fenetre|chassis|oscillo/, 'fenetre'], [/motorisation|moteur/, 'motorisation'],
];
export const FOURNISSEURS_CONNUS = ['LAKAL', 'SOPROFEN', 'France Fermetures', 'Profalux', 'Prefal', 'Bubendorff', 'Zilten', 'Euradif', 'Dako', 'Gaviota', 'Marquises', 'Bandalux', 'Technal', 'Schüco', 'Kawneer', 'Reynaers', 'Installux', 'Sepalumic', 'K-Line', 'Tryba', 'Kömmerling', 'Rehau', 'Veka', 'Aluplast', 'Elite Store', 'Franciaflex', 'Hörmann', 'Novoferm', 'Biossun', 'Renson', 'Somfy', 'Cetih', 'Bel’M', 'Oknoplast', 'Millet', 'Ekosol', 'Grosfillex', 'Matest', 'Wicona', 'Profils Systèmes', 'Akena', 'Swao', 'Ouvrard', 'Lorenove', 'Atlantem', 'Héroal', 'Storistes de France'];

function familleDe(texte) {
  const t = sansAccent(texte);
  for (const [re, k] of FAMILLES_TEXTE) if (re.test(t)) return k;
  return null;
}
function materiauDe(lignes) {
  const t = sansAccent(lignes.filter((l) => !/dormant (bois|existant)|pose/.test(sansAccent(l))).join(' '));
  if (/\bmixte\b|bois[ /-]alu/.test(t)) return 'Mixte bois / alu';
  if (/\balu(minium)?\b/.test(t)) return 'Aluminium';
  if (/\bpvc\b/.test(t)) return 'PVC';
  if (/\bbois\b/.test(t)) return 'Bois';
  if (/\bacier\b/.test(t)) return 'Acier';
  return '';
}
const nombre = (x) => Number(String(x).replace(/\s/g, ''));
const prix = (x) => Number(String(x).replace(/[ .]/g, '').replace(',', '.'));
function coloris(t) {
  if (!t) return '';
  const code = t.match(/\b(\d{4})\s?[a-z]?\b/i)?.[1];
  if (code && RAL_PAR_CODE[code]) return libelleRal(code);
  return t.replace(/\s+\S{1,2}$/, '').trim().slice(0, 60);
}
/** Nettoie la désignation : retire prix, quantités et restes d'OCR en fin de ligne */
function nettoyer(t) {
  let s = String(t).replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
  const mots = s.split(' ');
  while (mots.length > 1 && /^([—>\-–]+|\p{L}{1,2}\d?|\d{1,3}|[^\p{L}\d]+)$/u.test(mots[mots.length - 1])) mots.pop();
  return mots.join(' ').replace(/[\s,;:—–-]+$/, '');
}

/** Valeurs du métré déduites des lignes d'options du devis */
function options(puces, famille) {
  const v = {};
  const tout = puces.join('\n');
  const t = sansAccent(tout);
  const g = FAMILLE[famille]?.groupe;
  const m = (re) => tout.match(re);
  const vt = t.match(/(\d)\s*vantaux?/); if (vt && ['menuiserie', 'porte', 'volet_battant', 'portail'].includes(g)) v.vantaux = vt[1];
  const rl = t.match(/(\d)\s*rails?/); if (rl && g === 'menuiserie') v.rails = rl[1];
  const vue = t.match(/vue (int|ext)/); if (vue) v.vue = vue[1] === 'int' ? 'interieure' : 'exterieure';
  const sens = t.match(/(droite?|gauche)\s+(tirant|poussant)|(tirant|poussant)\s+(droite?|gauche)/);
  if (sens) { const s = sens[2] || sens[3]; const c = (sens[1] || sens[4]).startsWith('d') ? 'd' : 'g'; v.sens = `${s}_${c}`; }
  const princ = t.match(/ouvrant principal [aà] (droite|gauche)/); if (princ) { v.vantail_principal = princ[1][0]; if (famille === 'coulissant' || famille === 'galandage') v.vantail_service = princ[1][0]; }
  if ((famille === 'coulissant' || famille === 'galandage') && Number(v.vantaux) >= 2 && /2 rails|deux vantaux coulissants|coulissant 2 vantaux/.test(t)) v.sens_coulissement = 'central';
  if (v.sens && Number(v.vantaux) > 1 && !v.vantail_principal) v.vantail_principal = v.sens.slice(-1);
  if (/ouverture interieure/.test(t)) v.ouverture_vers = 'interieure'; else if (/ouverture exterieure/.test(t)) v.ouverture_vers = 'exterieure';
  if (/oscillo/.test(t) && g === 'menuiserie') v.type_ouverture = 'oscillo';
  // Coloris
  const ci = m(/couleur int[ée]rieure[^:]*:\s*(.+)/i)?.[1];
  const ce = m(/co[uo]l[eo]ur ext[ée]ri[eo]ure[^:]*:\s*(.+)/i)?.[1];
  const cu = m(/(?:couleur|teinte)(?: de la menuiserie)?\s*:\s*(.+)/i)?.[1];
  const cInt = coloris(ci || cu), cExt = ce && !/idem/i.test(ce) ? coloris(ce) : cInt;
  if (cInt && cExt && cInt !== cExt) Object.assign(v, { bicolore: 'bi', coloris_int: cInt, coloris_ext: cExt });
  else if (cInt || cExt) v.coloris_ext = cInt || cExt;
  // Pose et cotes
  const lignePose = sansAccent(puces.find((l) => /^pos[ec]\b|\bpos[ec] (en|cn|sur)\b/i.test(sansAccent(l))) || '');
  if (/renovation|sur dormant (bois|existant)/.test(lignePose)) v.type_pose = 'renovation';
  else if (/depose totale/.test(lignePose)) v.type_pose = 'depose_totale';
  else if (/neuf|neuve/.test(lignePose)) v.type_pose = 'neuf';
  if (/applique/.test(lignePose)) v.position_pose = /exterieur/.test(lignePose) ? 'applique_ext' : 'applique_int';
  else if (/tunnel/.test(lignePose)) v.position_pose = 'tunnel';
  else if (/feuillure/.test(lignePose)) v.position_pose = 'feuillure';
  // Rénovation : ailes et habillages ; neuf : tapées d'isolation
  const aile = t.match(/aile(?:s)? (?:de recouvrement )?(?:de )?(\d{2,3})\s*mm/);
  if (aile) v.ailes_recouvrement = ['25', '30', '40', '50', '60', '70', '80', '100'].includes(aile[1]) ? aile[1] : undefined;
  const hab = [];
  if (/corni[eè]re/.test(t)) hab.push('Cornières');
  if (/bavette/.test(t)) hab.push('Bavette d’appui');
  if (/habillage (de )?tableau/.test(t)) hab.push('Habillage de tableau');
  if (/habillage (de )?linteau/.test(t)) hab.push('Habillage de linteau');
  if (/couvre[- ]?joint[^\n]*ext/.test(t)) hab.push('Couvre-joint extérieur');
  if (hab.length) { v.habillage_ext = hab; const l = puces.find((x) => /corni|bavette|habillage/i.test(x)); if (l) v.habillage_ext_dim = l.replace(/\s+\S{1,2}$/, '').slice(0, 120); }
  const tap = t.match(/tap[ée]es?[^\n\d]{0,25}(\d{2,3})\s*mm/);
  if (tap) { if (['100', '120', '140', '160', '180', '200', '220'].includes(tap[1])) v.epaisseur_tapees = tap[1]; else { v.epaisseur_tapees = 'autre'; v.tapees_autre = tap[1]; } }
  if (/dos de dormant|dimensions? fabrication|cotes? fabrication|hors tout/.test(t)) v.type_cote = 'dos_dormant';
  else if (/dimensions? (tableau|passage)/.test(t)) v.type_cote = 'tableau';
  // Vitrage
  const vit = m(/(double|triple) vitrage([^:\n]*)(?::\s*([^\n]+))?/i);
  if (vit && ['menuiserie', 'porte', 'vitrage'].includes(g)) { v.type_vitrage = vit[1].toLowerCase(); v.composition = (vit[3] || vit[2]).replace(/\s+\S{1,2}$/, '').trim().slice(0, 60); }
  // Gamme et motorisation
  const gamme = m(/gamme\s+([A-Z0-9][\p{L}\d'’ .-]{1,30})/iu)?.[1]; if (gamme && !/eligible|éligible/i.test(gamme)) v.gamme = gamme.trim().replace(/\s+\S{1,2}$/, '').replace(/\s+\S{1,2}$/, '').trim();
  if (/somfy|simu|\bnice\b|becker/.test(t)) v.marque_moteur = ['SOMFY', 'SIMU', 'Nice', 'Becker'].find((x) => t.includes(x.toLowerCase()));
  if (/solaire/.test(t)) v.manoeuvre = 'solaire'; else if (/radio|\bio\b|rts/.test(t)) v.manoeuvre = 'radio'; else if (/filaire|interrupteur/.test(t)) v.manoeuvre = 'filaire'; else if (/sangle/.test(t)) v.manoeuvre = 'manuelle';
  return v;
}

/**
 * @returns {{ positions: Array<{designation, quantite, famille, v, extrait}>, fournisseur: string|null }}
 */
export function extrairePositionsDevis(texte) {
  const lignes = String(texte || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const dims = [];
  lignes.forEach((l, i) => { for (const re of RE_DIM) { const x = l.match(re); if (x) { dims.push({ i, l: nombre(x[1]), h: nombre(x[2]) }); break; } } });
  const positions = [];
  let debut = 0;
  dims.forEach((d, k) => {
    const config = lignes[d.i - 1] || '';
    // Options : lignes qui suivent les cotes, jusqu'à la fin du bloc ou la position suivante
    const limite = k + 1 < dims.length ? dims[k + 1].i - 1 : lignes.length;
    const puces = [];
    for (let j = d.i + 1; j < limite; j++) { if (FIN_BLOC.test(lignes[j])) break; puces.push(lignes[j].replace(/^[.\-–•»*·]\s*/, '')); }
    // Désignation : titre du produit dans les lignes qui précèdent (le plus proche d'abord)
    const avant = lignes.slice(debut, d.i - 1).filter((l) => !FIN_BLOC.test(l));
    let famille = familleDe(config);
    let titre = famille ? config : '';
    for (let j = avant.length - 1; j >= 0 && !famille; j--) { const f = familleDe(avant[j]); if (f) { famille = f; titre = avant[j]; } }
    const mat = materiauDe([config, titre, ...avant.filter((l) => familleDe(l) || /gamme/i.test(l))]);
    if (famille === 'fenetre') famille = { Aluminium: 'fenetre_alu', Bois: 'fenetre_bois', 'Mixte bois / alu': 'fenetre_mixte' }[mat] || 'fenetre_pvc';
    famille = famille || 'autre';
    // Quantité : nombre devant le prix unitaire et le total (contrôlée par total / PU)
    let quantite = 1;
    const px = config.match(RE_PRIX);
    if (px) { const pu = prix(px[1]), tot = prix(px[2]); if (pu > 0 && Math.round(tot / pu) >= 1) quantite = Math.round(tot / pu); }
    let designation = nettoyer(px ? config.slice(0, px.index) : config);
    const nomFamille = (FAMILLE[famille]?.nom || 'Produit').replace(/ PVC$/, mat === 'PVC' ? ' PVC' : '');
    if (!familleDe(designation)) designation = `${nomFamille}${designation ? ` — ${designation}` : ''}`;
    const v = { ...options([config, ...puces], famille), largeur_tableau: String(d.l), hauteur_tableau: String(d.h) };
    if (mat || FAMILLE[famille]?.groupe === 'menuiserie') v.materiau = mat;
    if (FAMILLE[famille]?.groupe === 'pergola') { v.largeur = String(d.l); v.profondeur = String(d.h); delete v.largeur_tableau; delete v.hauteur_tableau; }
    // Lignes d'options lisibles uniquement (on écarte les restes de lecture : trop courts, peu de lettres)
    const lisible = (p) => (p.match(/\p{L}/gu) || []).length >= 6 && (p.match(/\p{L}/gu) || []).length / p.length > 0.5;
    const extrait = puces.filter((p) => p.length > 3 && lisible(p) && !/^[\d\s,.;]+$/.test(p) && !BRUIT.test(p)).map((p) => p.replace(/\s+\S{1,2}$/, '')).join('\n');
    positions.push({ designation: designation.slice(0, 120), quantite, famille, v, extrait });
    debut = d.i + 1 + puces.length;
  });
  // Devis sans cotes (ex. « Pergola bioclimatique 4 x 3 m ») : lignes de produit avec prix
  if (!positions.length) {
    for (const l of lignes) {
      const px = l.match(RE_PRIX);
      const f = familleDe(l);
      if (!px || !f) continue;
      const famille = f === 'fenetre' ? 'fenetre_pvc' : f;
      const designation = l.slice(0, px.index).replace(/\s+/g, ' ').trim();
      const m = l.slice(0, px.index).match(/(\d+(?:[.,]\d+)?)\s*m?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*m\b/i);
      const v = {};
      if (m) { const a = String(Math.round(Number(m[1].replace(',', '.')) * 1000)), b = String(Math.round(Number(m[2].replace(',', '.')) * 1000)); if (FAMILLE[famille]?.groupe === 'pergola') Object.assign(v, { largeur: a, profondeur: b }); else Object.assign(v, { largeur_tableau: a, hauteur_tableau: b }); }
      positions.push({ designation: nettoyer(designation), quantite: Math.max(1, Math.round(prix(px[2]) / prix(px[1])) || 1), famille, v, extrait: '' });
    }
  }
  // Fournisseur : marque citée le plus souvent dans le devis
  const t = sansAccent(texte);
  const comptes = FOURNISSEURS_CONNUS.map((f) => [f, (t.match(new RegExp(`\\b${sansAccent(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) || []).length]).filter(([, n]) => n);
  comptes.sort((a, b) => b[1] - a[1]);
  const fournisseur = comptes[0]?.[0] || null;
  if (fournisseur) for (const p of positions) p.v.fournisseur = p.v.fournisseur || fournisseur;
  return { positions, fournisseur };
}
