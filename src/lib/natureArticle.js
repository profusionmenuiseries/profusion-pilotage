// Classement automatique d'un article de stock : consommable, outillage ou produit fournisseur, et sa catégorie.
export const NATURES = [
  ['consommable', 'Consommables'],
  ['outillage', 'Outillage'],
  ['produit', 'Produits fournisseurs'],
];
export const CATEGORIES_NATURE = {
  consommable: ['Fixation (vis, chevilles, rivets)', 'Colles, mastics, mousses', 'Adhésifs et rubans', 'Forets, lames, disques', 'Nettoyage et entretien', 'Protection et EPI', 'Autre consommable'],
  outillage: ['Électroportatif', 'Outillage à main', 'Mesure et traçage', 'Rangement et équipement', 'Autre outillage'],
  produit: ['Menuiseries', 'Volets et motorisations', 'Portails et clôtures', 'Stores et pergolas', 'Habillages et accessoires', 'Pièces SAV', 'Autre produit'],
};

const sa = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const REGLES = [
  // [nature, catégorie, mots-clés]
  // Mots sans ambiguïté d'un volet roulant (avant « lame », « axe »…, qui désignent aussi des consommables)
  ['produit', 'Volets et motorisations', /\b(volets?|enroul\w*|coulisses?|caisson|lame finale|tablier|oximo|somfy|simu|bubendorff|motorisation|bso)\b/],
  ['outillage', 'Électroportatif', /\b(riveteuse|perceuse|visseuse|perfo|perforateur|meuleuse|scie (sauteuse|circulaire|sabre)|ponceuse|decoupeur|batterie|chargeur|aspirateur|agrafeuse electr)/],
  ['outillage', 'Mesure et traçage', /\b(metre|niveau|laser|equerre|telemetre|cordeau|crayon|traceur|pied a coulisse)\b/],
  ['outillage', 'Rangement et équipement', /\b(ceinture|caisse a outil|coffret|valise|sacoche|porte[- ]outil|escabeau|echelle|treteau|etabli|servante|chariot|poche|holster)\b/],
  ['outillage', 'Outillage à main', /\b(cisaille|ciseau|marteau|maillet|tournevis|pince|cle\b|cles\b|cutter|scie|lime|rape|serre[- ]joint|pistolet a (silicone|mastic|mousse)|riveteuse manuelle|tenaille|arrache|levier|pied de biche|spatule|couteau|balai|manche|pelle|raclette|embout|douille|jeu de)\b/],
  ['consommable', 'Forets, lames, disques', /\b(foret|meche|lame|disque|abrasif|papier de verre|scie cloche|trepan)\b/],
  ['consommable', 'Fixation (vis, chevilles, rivets)', /\b(vis|cheville|rivet|boulon|ecrou|rondelle|clou|agrafe|piton|tire[- ]fond|patte|equerre de fixation|tige filetee|fixation|easyclas|classicfix|bxfix)\b/],
  ['consommable', 'Colles, mastics, mousses', /\b(silicone|mastic|mousse|colle|resine|joint|polyurethane|pu\b|acrylique)\b/],
  ['consommable', 'Adhésifs et rubans', /\b(adhesif|ruban|scotch|double[- ]face|masquage|bande|film)\b/],
  ['consommable', 'Nettoyage et entretien', /\b(nettoyant|degraissant|lingette|chiffon|essuie|papier|savon|lubrifiant|degrippant|aerosol|pulve|produit d'entretien|alcool)\b/],
  ['consommable', 'Protection et EPI', /\b(gant|lunette|masque|casque|bouchon|protection|bache|carton|polyane|distributeur)\b/],
  ['produit', 'Volets et motorisations', /\b(volet|moteur|motorisation|telecommande|coffre|lame finale|tablier|somfy|simu|bubendorff|axe|treuil|manivelle|inverseur)\b/],
  ['produit', 'Portails et clôtures', /\b(portail|portillon|cloture|claustra|pilier|garde[- ]corps|grille)\b/],
  ['produit', 'Stores et pergolas', /\b(store|pergola|toile|lambrequin|bras|banne|screen|brise[- ]soleil)\b/],
  ['produit', 'Menuiseries', /\b(fenetre|porte|baie|coulissant|chassis|vitrage|menuiserie|seuil|dormant|ouvrant|bloc[- ]porte|porte d'entree|velux)\b/],
  ['produit', 'Habillages et accessoires', /\b(couvre[- ]joint|tapee|cornieres?|profile|profil|bavette|appui|precadre|habillage)\b/],
];

/** `familles` : familles de produits du fournisseur (non vide = fabricant de produits) */
export function classerArticle(designation, { familles = [] } = {}) {
  const d = sa(designation);
  for (const [nature, categorie, re] of REGLES) if (re.test(d)) {
    // Chez un fabricant (Cadiou, Lakal…), un mot ambigu (« lame », « joint ») reste un produit
    if (familles?.length && nature === 'consommable' && /\b(lame|joint|bande|profil)\b/.test(d)) return { nature: 'produit', categorie: 'Habillages et accessoires' };
    return { nature, categorie };
  }
  if (familles?.length) return { nature: 'produit', categorie: 'Autre produit' };
  return { nature: 'consommable', categorie: 'Autre consommable' };
}
