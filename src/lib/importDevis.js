// Lecture des exports de devis (ProDevis ou autre) : Excel/CSV et PDF — fonctions testées
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Champs reconnus et expressions pour retrouver les colonnes d'après leur intitulé */
export const CHAMPS = [
  ['ref', 'N° de devis', /(^|\b)(n°|no|num|numero|ref|reference)\b.*|^devis$|n° ?devis|numero de devis/],
  ['date', 'Date du devis', /^date( du| de)? ?(devis|creation|edition)?$|date devis|date de creation/],
  ['nom', 'Nom du client', /^(client|nom|nom du client|nom client|raison sociale|societe|destinataire)$|nom client|client nom/],
  ['civilite', 'Civilité', /^civ|^titre$/],
  ['prenom', 'Prénom', /prenom/],
  ['telephone', 'Téléphone', /tel|portable|mobile|gsm/],
  ['email', 'E-mail', /mail/],
  ['adresse', 'Adresse', /^adresse|adresse ?(1|chantier|client)?$/],
  ['code_postal', 'Code postal', /code ?postal|^cp$/],
  ['ville', 'Ville', /ville|commune|localite/],
  ['intitule', 'Objet / désignation', /objet|libelle|designation|projet|intitule|affaire/],
  ['ht', 'Montant HT', /(total|montant|prix)? ?h\.?t\.?$|hors taxe|total ht|montant ht/],
  ['ttc', 'Montant TTC', /t\.?t\.?c\.?|toutes taxes/],
  ['tva', 'Taux de TVA', /taux ?(de )?tva|^tva ?%?$/],
  ['achat', 'Prix d’achat / coût', /achat|revient|cout|debours/],
  ['statut', 'Statut', /statut|etat|situation|accepte|signe/],
  ['commercial', 'Commercial', /commercial|vendeur|representant|suivi par/],
];

/** Détecte la ligne d'en-tête et associe chaque champ à une colonne */
export function detecterColonnes(lignes) {
  let iEntete = lignes.findIndex((l) => l.filter((c) => typeof c === 'string' && c.trim().length > 1).length >= 3);
  if (iEntete < 0) iEntete = 0;
  const entetes = (lignes[iEntete] || []).map((c) => norm(c));
  const map = {};
  const pris = new Set();
  for (const [cle, , re] of CHAMPS) {
    const i = entetes.findIndex((h, j) => h && !pris.has(j) && re.test(h));
    if (i >= 0) { map[cle] = i; pris.add(i); }
  }
  return { iEntete, entetes: lignes[iEntete] || [], map };
}

/** « 12 345,67 € » → 12345.67 */
export function nombreFr(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return null;
  let s = String(v).replace(/[€\s  ]/g, '').replace(/[^\d,.\-]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Date Excel (numéro de série) ou JJ/MM/AAAA → AAAA-MM-JJ */
export function dateIso(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  if (v instanceof Date && !Number.isNaN(v)) return v.toISOString().slice(0, 10);
  const m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const iso = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? iso[0] : null;
}

/** Statut libre → étape LMS */
export function etapeDepuisStatut(s) {
  const t = norm(s);
  if (!t) return 'devis';
  if (/refus|perdu|annul|abandon|sans suite/.test(t)) return 'perdu';
  if (/accept|sign|valid|command|gagn|bon pour accord/.test(t)) return 'devis_signe';
  if (/brouillon|en cours de redaction|prospect/.test(t)) return 'prospect';
  return 'devis';
}

/** Convertit les lignes d'un tableau en devis normalisés */
export function lignesVersDevis(lignes, { iEntete, map }) {
  const val = (l, k) => (map[k] === undefined ? null : l[map[k]]);
  return lignes.slice(iEntete + 1).map((l) => {
    const ht = nombreFr(val(l, 'ht'));
    const ttc = nombreFr(val(l, 'ttc'));
    let tva = nombreFr(val(l, 'tva'));
    if (tva !== null && tva < 1) tva *= 100;
    if (tva === null && ht && ttc) tva = Math.round(((ttc / ht) - 1) * 1000) / 10;
    const montantHt = ht ?? (ttc && tva !== null ? Math.round((ttc / (1 + tva / 100)) * 100) / 100 : null);
    return {
      ref: val(l, 'ref') !== null ? String(val(l, 'ref')).trim() : null,
      date: dateIso(val(l, 'date')),
      ...decouperNom(val(l, 'nom'), val(l, 'prenom'), val(l, 'civilite')),
      telephone: val(l, 'telephone') ? String(val(l, 'telephone')).trim() : null,
      email: val(l, 'email') ? String(val(l, 'email')).trim() : null,
      adresse: val(l, 'adresse') ? String(val(l, 'adresse')).trim() : null,
      code_postal: val(l, 'code_postal') ? String(val(l, 'code_postal')).trim() : null,
      ville: val(l, 'ville') ? String(val(l, 'ville')).trim() : null,
      intitule: val(l, 'intitule') ? String(val(l, 'intitule')).trim() : null,
      ht: montantHt, tva: [5.5, 10, 20].includes(tva) ? tva : (tva ? Math.round(tva * 10) / 10 : 10),
      achat: nombreFr(val(l, 'achat')),
      statut: val(l, 'statut') ? String(val(l, 'statut')).trim() : null,
      etape: etapeDepuisStatut(val(l, 'statut')),
      commercial: val(l, 'commercial') ? String(val(l, 'commercial')).trim() : null,
    };
  }).filter((d) => d.nom && (d.ht || d.ref));
}

/** Lit le texte d'un PDF de devis et en extrait numéro, totaux et date */
export function analyserTextePdf(texte) {
  const t = texte.replace(/ | /g, ' ');
  const ref = t.match(/devis\s*(?:n[°o]\.?|num[ée]ro|r[ée]f\.?)?\s*[:#]?\s*([A-Z]{0,4}[-/ ]?\d[\w\-/]{2,})/i)?.[1]?.trim() || null;
  // Les totaux du pied de devis (le dernier trouvé) : les en-têtes de colonnes « Total HT » n'ont pas de montant
  const dernier = (re) => { const ms = [...t.matchAll(re)]; return ms.length ? nombreFr(ms[ms.length - 1][1]) : null; };
  const ht = dernier(/total\s*(?:net\s*)?h\.?\s*t\.?\s*[:€=]?\s*(\d[\d .,]*\d)/gi) ?? dernier(/montant\s*h\.?\s*t\.?\s*[:€=]?\s*(\d[\d .,]*\d)/gi);
  const ttc = dernier(/(?:total|net\s*[àa]\s*payer|montant)\s*t\.?\s*t\.?\s*c\.?\s*[:€=]?\s*(\d[\d .,]*\d)/gi);
  // Repli : montant hors taxes = TTC − total de la TVA (devis où « Total HT » est séparé de son montant)
  const tva = dernier(/total\s*t\.?\s*v\.?\s*a\.?\s*[:€=]?\s*(\d[\d .,]*\d)/gi);
  if (ht === null && ttc !== null && tva !== null && tva < ttc) return { ref, ht: Math.round((ttc - tva) * 100) / 100, ttc, date: dateIso(t.match(/(?:date|le)\s*:?\s*(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})/i)?.[1]) };
  const date = dateIso(t.match(/(?:date|le)\s*:?\s*(\d{1,2}[/.]\d{1,2}[/.]\d{2,4})/i)?.[1]);
  return { ref, ht, ttc, date };
}

/** « Votre contact : Maltzeff Xavier Fréjus » → profil de l'équipe correspondant (nom et prénom retrouvés) */
export function contactDevis(texte, equipe = []) {
  const l = String(texte || '').match(/(?:votre contact|votre interlocuteur|commercial|suivi par|contact)\s*:\s*([^\n]{3,60})/i)?.[1];
  if (!l) return null;
  const n = norm(l);
  const trouve = equipe.filter((u) => u.nom && norm(u.nom).length > 1 && n.includes(norm(u.nom)) && (!u.prenom || n.includes(norm(u.prenom))));
  return trouve[0] || equipe.find((u) => u.nom && n.includes(norm(u.nom))) || null;
}

/** Devine la famille de produit d'après l'objet du devis */
export function familleDepuisTexte(s) {
  const t = norm(s);
  const regles = [
    [/pergola/, 'pergola'], [/\bbso\b|brise.?soleil/, 'bso'], [/store.?banne|banne/, 'store_banne'], [/store/, 'store_interieur'],
    [/volets? ?roulants?|\bvr\b/, 'volets_roulants'], [/volet|persienne/, 'volets_battants'], [/porte.?(de )?garage|sectionnelle/, 'porte_garage'],
    [/porte.?d.?entree|porte entree/, 'porte_entree'], [/coulissant|baie/, 'baie_coulissante'], [/portail/, 'portail'], [/cloture/, 'cloture'],
    [/garde.?corps/, 'garde_corps'], [/carport/, 'carport'], [/moustiquaire/, 'moustiquaire'],
    [/\balu/, 'menuiserie_alu'], [/\bbois\b/, 'menuiserie_bois'], [/pvc|fenetre|menuiserie/, 'menuiserie_pvc'],
  ];
  return regles.find(([re]) => re.test(t))?.[1] || 'autre';
}

/** Rang d'une étape : on ne fait jamais reculer un chantier lors d'une mise à jour */
const RANG = ['prospect', 'devis', 'devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse', 'cloture'];
export function etapeApresImport(actuelle, importee) {
  if (actuelle === importee) return actuelle;
  if (importee === 'perdu') return ['prospect', 'devis'].includes(actuelle) ? 'perdu' : actuelle;
  if (actuelle === 'perdu') return importee === 'devis_signe' ? importee : actuelle;
  return RANG.indexOf(importee) > RANG.indexOf(actuelle) ? importee : actuelle;
}

/** Clé de rapprochement client */
export const cleTel = (s) => String(s || '').replace(/\D/g, '').replace(/^33/, '0').slice(-9);
export const cleNom = (nom, prenom) => norm(`${nom || ''} ${prenom || ''}`).replace(/[^a-z ]/g, '').trim();

/**
 * Extrait la fiche client d'un devis PDF (texte reconstitué ligne par ligne).
 * On repère le bloc destinataire (civilité ou mention « Client »), puis l'adresse,
 * le code postal / ville, le téléphone et l'e-mail dans les lignes qui suivent.
 * Les lignes de l'entreprise émettrice (SIRET, RCS, IBAN…) sont écartées.
 */
function analyserClientPdfBrut(texte, { exclure = [] } = {}) {
  const lignes = texte.replace(/ | /g, ' ').split(/\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const emetteur = /siret|siren|r\.?c\.?s|ape|naf|capital|iban|bic|tva intra|menuiseries du soleil|www\.|site/i;
  const exclus = exclure.filter(Boolean).map((x) => norm(x));
  const ok = (v) => v && !exclus.some((x) => x && norm(v).includes(x));
  const reCiv = /^(?:client\s*:?\s*)?(m\.? et mme|monsieur et madame|mr et mme|m\.|mr\.?|mme\.?|madame|monsieur|mlle|ste|société|sarl|sas|sci|eurl)\s+(.+)$/i;
  let i = lignes.findIndex((l) => reCiv.test(l) && !emetteur.test(l));
  let civilite = null, nom = null, prenom = null, societe = null;
  if (i < 0) {
    const j = lignes.findIndex((l) => /^(client|destinataire|adresse de facturation)\s*:?/i.test(l));
    if (j >= 0) {
      const reste = lignes[j].replace(/^(client|destinataire|adresse de facturation)\s*:?\s*/i, '');
      i = reste ? j : j + 1;
      if (reste) lignes[j] = reste;
    }
  }
  if (i >= 0 && lignes[i]) {
    const m = lignes[i].match(reCiv);
    let brut = lignes[i];
    if (m) {
      const c = norm(m[1]).replace(/\./g, '');
      if (/^(ste|societe|sarl|sas|sci|eurl)$/.test(c)) { societe = lignes[i]; brut = m[2]; }
      else { civilite = /et/.test(c) ? 'M. et Mme' : /^(mme|madame|mlle)$/.test(c) ? 'Mme' : 'M.'; brut = m[2]; }
    }
    const mots = brut.split(' ').filter(Boolean);
    const maj = mots.filter((w) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w));
    if (maj.length && maj.length < mots.length) { nom = maj.join(' '); prenom = mots.filter((w) => !maj.includes(w)).join(' ') || null; }
    else if (mots.length > 1 && !societe) { nom = mots.slice(-1).join(' '); prenom = mots.slice(0, -1).join(' '); }
    else nom = brut;
    if (societe) nom = brut;
  }
  const fenetre = i >= 0 ? lignes.slice(i + 1, i + 9).filter((l) => !emetteur.test(l)) : [];
  const reCp = /\b(\d{5})\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' -]+?)(?:\s+cedex.*)?$/i;
  let adresse = null, code_postal = null, ville = null;
  const iCp = fenetre.findIndex((l) => reCp.test(l));
  if (iCp >= 0) {
    const m = fenetre[iCp].match(reCp);
    code_postal = m[1]; ville = m[2].trim();
    const avant = fenetre[iCp].slice(0, m.index).trim();
    const lignesAdr = fenetre.slice(0, iCp).filter((l) => !/@|t[ée]l|port|mob/i.test(l));
    adresse = [...lignesAdr, avant].filter(Boolean).join(', ') || null;
  }
  const chercher = (re, zone) => { for (const l of zone) { const m = l.match(re); if (m && ok(m[0])) return m[0]; } return null; };
  const reTel = /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/;
  const reMail = /[\w.+-]+@[\w-]+\.[\w.-]+/;
  const autres = lignes.filter((l) => !emetteur.test(l));
  const telephone = chercher(reTel, fenetre) || null;
  const email = chercher(reMail, fenetre) || (i >= 0 ? chercher(reMail, autres.slice(i)) : null);
  const objet = lignes.map((l) => l.match(/^(?:objet|affaire|projet|d[ée]signation du projet)\s*:?\s*(.{3,})$/i)?.[1]).find(Boolean) || null;
  return { civilite, nom, prenom, societe, adresse, code_postal, ville, telephone, email, objet };
}

/**
 * Extrait la fiche client d'un devis PDF. Les devis ProDevis portent une ligne
 * « Adresse du chantier : NOM - rue - CP VILLE », plus fiable que le bloc destinataire
 * (souvent mêlé aux coordonnées de l'entreprise quand le PDF est une image).
 */
export function analyserClientPdf(texte, opts = {}) {
  const base = analyserClientPdfBrut(texte, opts);
  const lignes = texte.replace(/ | /g, ' ').split(/\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const ligne = lignes.find((l) => /^adresse du chantier\s*:/i.test(l));
  if (ligne) {
    const morceaux = ligne.replace(/^adresse du chantier\s*:\s*/i, '').split(/\s+-(?:\s+-)*\s+/).map((x) => x.replace(/^-\s*/, '').trim()).filter(Boolean);
    const iCp = morceaux.findIndex((x) => /^\d{5}\s+\S/.test(x));
    if (iCp >= 1) {
      const qui = morceaux[0];
      const m = morceaux[iCp].match(/^(\d{5})\s+(.+)$/);
      base.code_postal = m[1]; base.ville = m[2].trim();
      base.adresse = morceaux.slice(1, iCp).join(', ') || base.adresse;
      const soc = qui.match(/^(sarl|sas|sasu|sci|eurl|sa|ste|société|ets|entreprise)\s+(.+)$/i);
      const civ = qui.match(/^(m\.? et mme|monsieur et madame|m\.|mr\.?|mme\.?|madame|monsieur|mlle)\s+(.+)$/i);
      if (soc) { base.societe = qui; base.nom = soc[2]; base.prenom = null; base.civilite = null; }
      else if (civ) {
        const c = civ[1].toLowerCase().replace(/\./g, '');
        base.civilite = /et/.test(c) ? 'M. et Mme' : /^(mme|madame|mlle)$/.test(c) ? 'Mme' : 'M.';
        const mots = civ[2].split(' ');
        const maj = mots.filter((w) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w));
        if (maj.length && maj.length < mots.length) { base.nom = maj.join(' '); base.prenom = mots.filter((w) => !maj.includes(w)).join(' '); }
        else { base.nom = civ[2]; }
      } else if (!base.nom) base.nom = qui;
    }
  }
  // Encadré en haut à droite des devis ProDevis : n° de devis, code client, téléphone du client
  const iCode = lignes.findIndex((l) => /code client/i.test(l));
  const codeClient = lignes[iCode]?.match(/code client\s*:?\s*([A-Z]{2,5}\d{4,})/i)?.[1];
  if (codeClient) base.code_client = codeClient;
  if (iCode >= 0) {
    const exclus = (opts.exclure || []).filter(Boolean).map((x) => String(x).replace(/\D/g, '').slice(-9));
    for (const l of lignes.slice(iCode, iCode + 3)) {
      if (/fr[ée]jus|fax|standard/i.test(l)) continue;
      // Tous groupements acceptés (06 78 71 61 84, 06 7871 6184, 0678716184, /06…)
      const m = l.match(/t[ée]l[^:]*:?\s*\/?\s*((?:\+33\s?|0)\s*[1-9](?:[\s./-]*\d){8})/i) || l.match(/((?:\+33\s?|0)[1-9](?:[\s./-]*\d){8})/);
      if (!m) continue;
      const chiffres = m[1].replace(/\D/g, '').replace(/^33/, '0');
      if (chiffres.length === 10 && !exclus.includes(chiffres.slice(-9))) { base.telephone = chiffres.replace(/(\d{2})(?=\d)/g, '$1 '); break; }
    }
  }
  // Coordonnées de l'entreprise émettrice, jamais celles du client
  const telEntreprise = new Set(lignes.filter((l) => /t[ée]l\.?\s*:?\s*fr[ée]jus|fax|standard/i.test(l))
    .flatMap((l) => [...l.matchAll(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/g)].map((m) => m[0].replace(/\D/g, '').slice(-9))));
  if (base.telephone && telEntreprise.has(base.telephone.replace(/\D/g, '').slice(-9))) base.telephone = null;
  if (base.email && /menuiseriesdusoleil|profusion/i.test(base.email)) base.email = null;
  // Repli : premier portable (06 / 07) et première adresse e-mail du document qui ne sont ni à l'entreprise ni à l'équipe
  const exclusTel = new Set([...telEntreprise, ...(opts.exclure || []).filter(Boolean).map((x) => String(x).replace(/\D/g, '').slice(-9))]);
  const exclusMail = (opts.exclure || []).filter((x) => /@/.test(String(x || ''))).map((x) => String(x).toLowerCase());
  if (!base.telephone) {
    for (const m of texte.matchAll(/(?:\+33\s?|0)[67](?:[\s.-]?\d{2}){4}/g)) { const k = m[0].replace(/\D/g, '').slice(-9); if (!exclusTel.has(k)) { base.telephone = m[0].replace(/[.-]/g, ' ').trim(); break; } }
  }
  if (!base.email) {
    for (const m of texte.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)) { const e = m[0].toLowerCase().replace(/[.]+$/, ''); if (!/menuiseriesdusoleil|profusion|prodevis|no-?reply/.test(e) && !exclusMail.includes(e)) { base.email = e; break; } }
  }
  // Objet : première ligne de désignation après l'en-tête du tableau
  if (!base.objet) {
    const iDes = lignes.findIndex((l) => /^d[ée]signation\b/i.test(l));
    const suivante = iDes >= 0 ? lignes.slice(iDes + 1).find((l) => /[a-z]{3}/i.test(l) && !/^(qt|pu|total|tva)/i.test(l) && !/[ée]ligible|prime\s*r[ée]nov|\bcee\b|les menuiseries/i.test(l)) : null;
    if (suivante) base.objet = suivante.slice(0, 120);
  }
  return base;
}

/** « M. MARTIN Jean » → civilité M., nom MARTIN, prénom Jean (si le prénom n'a pas sa propre colonne) */
export function decouperNom(nomBrut, prenomBrut, civBrut) {
  let nom = nomBrut ? String(nomBrut).trim() : null;
  let prenom = prenomBrut ? String(prenomBrut).trim() : null;
  let civilite = civBrut ? String(civBrut).trim() : null;
  if (!nom) return { nom: null, prenom, civilite };
  const m = nom.match(/^(m\.? et mme|monsieur et madame|mr et mme|m\.|mr\.?|mme\.?|madame|monsieur|mlle)\s+(.+)$/i);
  if (m) { nom = m[2]; civilite ||= m[1]; }
  if (civilite) { const c = norm(civilite).replace(/\./g, ''); civilite = /et/.test(c) ? 'M. et Mme' : /^(mme|madame|mlle)/.test(c) ? 'Mme' : /^(m|mr|monsieur)$/.test(c) ? 'M.' : civilite; }
  if (!prenom) {
    const mots = nom.split(/\s+/);
    const maj = mots.filter((w) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w));
    if (maj.length && maj.length < mots.length) { nom = maj.join(' '); prenom = mots.filter((w) => !maj.includes(w)).join(' '); }
  }
  return { nom, prenom: prenom || null, civilite: civilite || null };
}
