// Extraction des lignes de produits d'une facture fournisseur (texte PDF ligne par ligne) :
// référence, désignation, quantité, unité, prix unitaire HT net, total HT.
// Gère : n° de position en tête de ligne, codes article, unité avant ou après la quantité, colonne TVA %,
// remises et éco-contributions sur les lignes suivantes, désignations sur deux lignes, articles offerts.
const nombre = (s, pointDecimal = false) => {
  if (s === undefined || s === null) return null;
  let t = String(s).replace(/[\s  ]/g, '');
  if (pointDecimal && !t.includes(',')) { const v = Number(t); return Number.isFinite(v) ? v : null; }
  if (/,\d+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{3}(\.|$)/.test(t)) t = t.replace(/\./g, '');
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const MOTS_UNITES = 'u|un|unit[ée]s?|pce?s?|pi[eè]ces?|pc|pcs|m|ml|m2|m²|kg|l|lot|bte|bo[iî]te|rlx|ro|rouleaux?|ens|sac|cart|carton|paq|paquet|as|st|jeu|kit|cdt|colis|unite';
const reUniteApres = new RegExp(`^\\s*(${MOTS_UNITES})\\b`, 'i');
const reUniteFin = new RegExp(`\\s(${MOTS_UNITES})$`, 'i');
const EXCLUS = /\b(total|sous[- ]total|net\s*à\s*payer|montant|acompte|remise\s*globale|frais\s*de\s*port|port\s*(?:ht|ttc)?\b|escompte|échéance|iban|bic|capital|siret|siren|rcs|page\s*\d|report|base\s*ht|reste\s*à|r[ée]f[ée]rence\s*de\s*paiement|détails?)\b/i;
const TAUX_TVA = [2.1, 5.5, 10, 20];

export function lignesFacture(texte) {
  const lignes = String(texte || '').replace(/ | /g, ' ').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  // Factures « par position » (Lakal…) : un produit = un bloc, ses options dedans, son total en fin de bloc
  const parPos = lignesParPosition(lignes);
  if (parPos) return parPos;
  // Tableaux « code - désignation | N° | LxH | unité | qté | prix | réf. commande » (Palagina…)
  const tab = lignesTableauDimensions(lignes);
  if (tab) return tab;
  const res = [];
  let precedent = null; // dernier produit lu : les lignes suivantes peuvent le compléter
  let dernier = null; // dernier produit lu, jusqu'aux totaux (éco-contribution et cotes un peu plus bas)
  const reMilliers = /(\d{1,3}(?:[ .]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(\s*%)?/g;
  const reSimple = /(\d+(?:[.,]\d+)?)(\s*%)?/g;
  for (const l of lignes) {
    // Remise ou éco-contribution qui s'applique au produit précédent
    const ajust = l.match(/^([+-])\s*(?:remise|rabais|eco|éco|contribution|participation|d[ée]ee|taxe)[^\d-]*(?:\(\s*(\d+(?:[.,]\d+)?)\s*%\s*\))?.*?(-?\d+(?:[.,]\d+)?)\s*€?$/i);
    if (ajust && precedent) {
      const v = Math.abs(nombre(ajust[3]) || 0);
      precedent.total_ht = Math.round((precedent.total_ht + (ajust[1] === '-' ? -v : v)) * 100) / 100;
      if (precedent.quantite > 0) precedent.prix_unitaire_ht = Math.round((precedent.total_ht / precedent.quantite) * 10000) / 10000;
      continue;
    }
    if (/^#|^[+-]\s/.test(l)) continue;
    // « 0613003 Eco contribution 0.280 0.28 » : s'ajoute au produit au-dessus
    const eco = l.match(/^(?:\S+\s+)?(?:[ée]co[- ]?(?:contribution|participation|part)|d[ée]ee)\b.*?(\d+(?:[.,]\d+)?)\s*€?$/i);
    if (eco && dernier) {
      dernier.total_ht = Math.round((dernier.total_ht + (nombre(eco[1], true) || 0)) * 100) / 100;
      if (dernier.quantite > 0) dernier.prix_unitaire_ht = Math.round((dernier.total_ht / dernier.quantite) * 10000) / 10000;
      continue;
    }
    // Cotes de fabrication (« 2165 Ht MACONNERIE », « 905 Lg MACONNERIE ») : ajoutées à la désignation
    const cote = l.match(/^(\d{3,4})\s*(ht|haut(?:eur)?|lg|larg(?:eur)?)\b/i);
    if (cote && dernier) {
      const k = /^h/i.test(cote[2]) ? 'H' : 'L';
      if (!new RegExp(`\\b${k} \\d`).test(dernier.designation)) dernier.designation += `${k === 'H' ? ' — ' : ' x '}${k} ${cote[1]}`;
      continue;
    }
    if (EXCLUS.test(l) || l.length < 6) {
      // Les totaux ferment la liste ; un pied ou un en-tête de page ne coupe pas le produit en cours (remise en haut de page suivante)
      if (/\b(total|net\s*à\s*payer|montant|base\s*ht|reste\s*à)\b/i.test(l)) { precedent = null; dernier = null; }
      continue;
    }
    if (/^net\s*facture\b/i.test(l)) { precedent = null; dernier = null; continue; }
    // Point décimal à 3 chiffres (« 322.296 ») : on essaie aussi la lecture décimale
    const r = analyserLigne(l, reMilliers) || analyserLigne(l, reSimple) || analyserLigne(l, reSimple, true);
    if (r) { res.push(r); precedent = r; dernier = r; continue; }
    if (/^(facture|pos\.?\s|d[ée]signation|r[ée]f\.?\s)/i.test(l)) continue;
    // Suite de désignation (ex. « 25MM », « BIMAT30MM ») juste sous le produit
    if (precedent && /^[A-Z0-9Ø°][A-Z0-9 ,./°xX×Ø'-]{1,30}$/.test(l) && !/\d{6,}/.test(l)) {
      precedent.designation = `${precedent.designation} ${l}`.replace(/\s*[-–.]\s*$/, "").trim();
      continue;
    }
    precedent = null;
  }
  // Frais de livraison, transport, surcharges : jamais mis en stock
  return res.filter((x) => !FRAIS.test(x.designation));
}

function analyserLigne(l, reNb, pointDecimal = false) {
  const nbs = [];
  for (const m of l.matchAll(reNb)) nbs.push({ v: nombre(m[1], pointDecimal), pct: !!m[2], debut: m.index, fin: m.index + m[0].length });
  if (nbs.length < 3) return null;
  const dernier = nbs[nbs.length - 1];
  if (l.slice(dernier.fin).replace(/[€\s]/g, '') !== '' || dernier.pct) return null;
  const total = dernier.v;
  if (total === null || total < 0) return null;
  const avant = nbs.slice(Math.max(0, nbs.length - 7), -1).filter((n) => n.v !== null);
  const pcts = avant.filter((n) => n.pct);
  const valeurs = avant.filter((n) => !n.pct);
  const egal = (a, b) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.015);
  // Un pourcentage peut être une remise ou la colonne TVA : on garde l'interprétation qui tombe juste
  const remises = [0, ...pcts.map((p) => p.v).filter((v) => v > 0 && v < 100)];
  const juste = (q, pu) => {
    if (!(q > 0) || pu === null || pu < 0) return null;
    for (const r of remises) if (egal(q * pu * (1 - r / 100), total)) return r;
    return null;
  };
  let choix = null;
  for (let j = valeurs.length - 1; j >= 1 && !choix; j--) {
    for (let i = j - 1; i >= Math.max(0, j - 3) && !choix; i--) {
      const q = valeurs[i], pu = valeurs[j];
      let r = juste(q.v, pu.v);
      if (r !== null) { choix = { q, pu, net: pu.v * (1 - r / 100) }; break; }
      r = juste(pu.v, q.v);
      if (r !== null && Number.isInteger(pu.v)) { choix = { q: pu, pu: q, net: q.v * (1 - r / 100) }; break; }
      // qté, PU brut, PU net, total
      if (j === valeurs.length - 1 && i === j - 1 && valeurs[j - 2] && egal(valeurs[j - 2].v * pu.v, total)) choix = { q: valeurs[j - 2], pu: q, net: pu.v };
    }
  }
  if (!choix) return null;
  // Article offert (prix 0) : la quantité est un entier juste avant le PU nul
  if (total === 0 && !(choix.pu.v === 0 && Number.isInteger(choix.q.v))) return null;
  if (choix.q.v > 100000 || (pcts.some((p) => TAUX_TVA.includes(p.v)) && choix.q.debut > pcts[0].debut)) return null;

  const premier = Math.min(choix.q.debut, choix.pu.debut);
  let libelle = l.slice(0, premier).trim();
  let unite = 'u';
  const um = l.slice(choix.q.fin).match(reUniteApres);
  if (um) unite = normaliserUnite(um[1]);
  const uf = libelle.match(reUniteFin);
  if (uf) { unite = normaliserUnite(uf[1]); libelle = libelle.slice(0, -uf[0].length).trim(); }
  // N° de position en tête (10, 20, 30…)
  libelle = libelle.replace(/^\d{1,4}\s+(?=[A-Za-zÀ-ÿ])/, '');
  // Codes article en fin (ex. « 01DB4501_01 243765 ») ou en tête (ex. « 0890 100 Mousse… »)
  const codes = [];
  const estCode = (t) => /\d/.test(t) && /^[A-Z0-9][A-Z0-9._/-]{2,}$/i.test(t) && !/^\d{1,4}([.,]\d+)?(mm|cm|m|ml|l|v|w|kg|°c)$/i.test(t) && !/^\d+([.,]\d+)?[xX×]\d+/.test(t) && !/[a-z]{3,}/.test(t);
  let mots = libelle.split(' ');
  while (mots.length > 1 && estCode(mots[mots.length - 1])) codes.unshift(mots.pop());
  let reference = codes.length ? codes[codes.length - 1] : null;
  if (!reference) {
    const rm = mots.join(' ').match(/^([A-Z0-9][A-Z0-9.\-/_]{2,24}(?: \d{3})?)\s+(.{3,})$/i);
    if (rm && /\d/.test(rm[1]) && !/[a-z]{3,}/.test(rm[1])) { reference = rm[1]; mots = rm[2].split(' '); }
  }
  // Code article en toutes lettres répété dans la désignation (« JUPITER VOLET JUPITER… »)
  if (!reference && mots.length > 2 && /^[A-Z][A-Z0-9-]{3,}$/.test(mots[0]) && mots.slice(1).includes(mots[0])) reference = mots.shift();
  libelle = mots.join(' ').replace(/\s*[-–.]\s*$/, '').trim();
  if (!/[a-zà-ÿ]{3,}/i.test(libelle)) return null;
  return { reference, designation: libelle, quantite: choix.q.v, unite, prix_unitaire_ht: Math.round(choix.net * 10000) / 10000, total_ht: total };
}

function normaliserUnite(u) {
  const x = u.toLowerCase();
  if (/^m[l]?$/.test(x)) return 'm';
  if (/m2|m²/.test(x)) return 'm²';
  if (/^ro$|rlx|rouleau/.test(x)) return 'rouleau';
  if (/bte|bo[iî]te/.test(x)) return 'boîte';
  if (/lot|jeu|kit|^as$|ens/.test(x)) return 'lot';
  return 'u';
}

/**
 * Factures structurées par position :
 *   10 Elément rénovation LAKAL / (type RS) alu… / Larg. 100,0 x Haut. 132,0 cm / options chiffrées… / Votre Pos. No.: 1
 *   1,00 pce 297,14 297,14            ← total net de la position (sans désignation, ou « comme exécution précédente »)
 * On rend une ligne par produit, dimensions dans la désignation, options et caractéristiques dans `details`.
 */
function lignesParPosition(lignes) {
  const reTete = /^(\d{1,3}0)\s+([A-Za-zÀ-ÿ].{3,})$/;
  const reTotal = /^(?:comme ex[ée]cution pr[ée]c[ée]dente\s+)?(\d+(?:,\d+)?)\s*(pce|pcs|pc|u|st|m|m2|m²|ens|jeu)?\s+(\d[\d .]*,\d{2})\s+(\d[\d .]*,\d{2})\s*€?$/i;
  const prix = /\d[\d .]*,\d{2}\s*€?$/;
  const BRUIT = /^(remise|nomenclature|n° douan|nomenclature douani|[ée]co[- ]?contribution|d[ée]ee|total|valeur nette|montant|t\.?v\.?a|poids|paiement|page \d|pos\.?\s|facture|commande no|r[ée]gion|bon de livraison)/i;
  const res = [];
  let pos = null;
  let hausse = 0;
  for (const l of lignes) {
    const h = l.match(/^(?:hausse|majoration|suppl[ée]ment (?:mati[eè]re|alu))\s+(\d+(?:,\d+)?)\s*%/i);
    if (h) { hausse = nombre(h[1]) || 0; continue; }
    const t = l.match(reTete);
    if (t && !prix.test(l)) { pos = { numero: t[1], titre: t[2].trim(), desc: [], options: [], dims: null, repere: null }; continue; }
    if (!pos) continue;
    const tot = l.match(reTotal);
    if (tot) {
      const quantite = nombre(tot[1]) || 1;
      const total = nombre(tot[4]) || 0;
      const sens = (x) => x.replace(/\s*,\s*$/, '').trim();
      const base = [pos.titre, pos.desc[0]].filter(Boolean).join(' ');
      const designation = `${base}${pos.dims ? ` — ${pos.dims}` : ''}`;
      // « comme exécution précédente » : mêmes caractéristiques que le produit d'avant
      const prec = res[res.length - 1];
      const memeQue = /comme ex[ée]cution/i.test(l) && prec ? prec.details.filter((x) => !/^Position \S+ du bon/.test(x)) : [];
      const details = [...new Set([pos.repere && `Position ${pos.repere} du bon de commande`, ...pos.desc.slice(1).map(sens), ...pos.options, ...memeQue].filter(Boolean))];
      res.push({ reference: null, designation, quantite, unite: 'u', prix_unitaire_ht: Math.round((total / quantite) * 10000) / 10000, total_ht: total, details, position: pos.numero });
      pos = null;
      continue;
    }
    const d = l.match(/larg(?:eur|\.)?\s*([\d,]+)\s*[x×]\s*haut(?:eur|\.)?\s*([\d,]+)\s*(cm|mm)?/i);
    if (d) { const c = (x) => x.replace(/,0+$/, ''); pos.dims = `L ${c(d[1])} × H ${c(d[2])} ${d[3] || 'cm'}`; continue; }
    const rp = l.match(/^votre pos(?:ition)?\.?\s*(?:no\.?|n°)?\s*:?\s*(.+)$/i);
    if (rp) { pos.repere = rp[1].trim(); continue; }
    if (BRUIT.test(l)) continue;
    if (prix.test(l)) {
      // Option ou composant chiffré : on garde son nom, pas son prix (déjà dans le total de la position)
      const nom = l.replace(/\s+\d+(?:,\d+)?\s*(pce|pcs|pc|u|st)?\s+(net\s+)?[\d .]+,\d{2}(\s+(net\s+)?[\d .]+,\d{2})?\s*€?$/i, '').replace(/^\+\s*value\s+/i, '').trim();
      if (nom && !/^[\d\s,.%-]+$/.test(nom)) pos.options.push(nom.replace(/^manoeuvre\s*:/i, 'Manœuvre :'));
      continue;
    }
    if (EXCLUS.test(l) || /iban|bic|gmbh|hrb|telefon|www\.|@|gesch|unternehmen|heiko|no\.? client|num[ée]ro \d|^date \d|^[a-z]{1,2} - \d{4,5}|^(sas|sarl|eurl|sa|sasu) /i.test(l)) continue;
    pos.desc.push(l);
  }
  if (res.length < 1) return null;
  // Hausse générale (ex. « Hausse 3,20 % ») répartie sur chaque produit
  if (hausse) res.forEach((r) => { r.total_ht = Math.round(r.total_ht * (1 + hausse / 100) * 100) / 100; r.prix_unitaire_ht = Math.round((r.total_ht / r.quantite) * 10000) / 10000; r.details.push(`Hausse fournisseur ${String(hausse).replace('.', ',')} % incluse`); });
  return res;
}

/**
 * Bon de livraison (souvent scanné, sans prix) : une ligne par position livrée.
 *   « 1 |MISTRAL27 VOLET MISTRAL 27 mm ALUMINIUM 1 UN|Sur Pal N°1 14.611 0.084 »
 *   « 1380 Ht MACONNERIE,cote fab = 1370 » / « 880 Lg MACONNERIE, cote fab = 865 » → dimensions
 * Les caractéristiques communes (avant la 1re position : coloris, ferrage…) sont ajoutées à chaque produit.
 */
/** Bon de sortie Oknoplast (WZF/…) : « 1 OP-001-BKZ-KD 155 OFG - … - Porte d'entrée 10 / Drzwi … szt 1,00 89,56 » puis « 890 x 2245, 001, Biały (order pos. -1) » */
const COULEURS_PL = { bialy: 'Blanc', biały: 'Blanc', biala: 'Blanc', biała: 'Blanc', biaty: 'Blanc', czarny: 'Noir', antracyt: 'Anthracite', szary: 'Gris', zloty: 'Chêne doré', złoty: 'Chêne doré', orzech: 'Noyer', mahon: 'Acajou', winchester: 'Winchester' };
const MOTS_PL = [[/klamka\s+d\S*owa/i, 'Poignée de porte'], [/klamka okienna/i, 'Poignée de fenêtre'], [/klamka/i, 'Poignée'], [/wkładka|wkladka/i, 'Cylindre'], [/zawias/i, 'Paumelle'], [/parapet/i, 'Appui'], [/listwa/i, 'Baguette'], [/nawiewnik/i, 'Entrée d’air']];
const couleurPl = (t) => { const k = String(t || '').toLowerCase().replace(/[^a-ząćęłńóśźż]/g, ''); return COULEURS_PL[k] || (/^bia[łlt][aąy]$/.test(k) ? 'Blanc' : null); };
export function lignesOknoplast(texte) {
  const t = String(texte || '');
  if (!/oknoplast|WZF\/\d{4}\//i.test(t)) return [];
  const lignes = t.replace(/[|\[\]]/g, ' ').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const res = [];
  let pos = null, vrac = false;
  const fermer = () => { if (pos) { res.push(pos); pos = null; } };
  const francais = (d) => {
    let x = d.split(/\s\/\s/)[0].replace(/\s*[-/]\s*$/, '').trim();
    MOTS_PL.forEach(([re, fr]) => { if (re.test(x) && !/[éèàç]/.test(x)) x = x.replace(re, fr); });
    return x.split(' ').map((w) => { const c = couleurPl(w); return c ? c.toLowerCase() : w; }).join(' ');
  };
  for (const l of lignes) {
    if (/^towar otrzyma|j'ai r[ée]c[ée]ptionn/i.test(l)) break;
    if (/livr[ée]s en vrac|wydane luzem/i.test(l)) { fermer(); vrac = true; continue; }
    const m = l.match(/^(\d{1,3})\s+([A-Z]{2,4}-\d{3}-[A-Z0-9-]+)\s+(.+?)\s+(?:szt\s+|kpl\s+|mb\s+)?(\d+[.,]\d{2})(?:\s+(\d+[.,]\d{2}))?\s*$/i);
    if (m) {
      fermer();
      pos = { reference: m[2], designation: francais(m[3]), quantite: nombre(m[4]) || 1, unite: 'u', prix_unitaire_ht: '', total_ht: 0, position: m[1], details: [`Position ${m[1]} du bon de sortie Oknoplast`] };
      continue;
    }
    const v = vrac && l.match(/^([A-Z]{2,4}-[A-Z0-9][A-Z0-9/.-]+)\s+(.+?)(?:\s+(?:szt|kpl)\s*)?(?:\s+(\d+[.,]\d{2}))?\s*$/i);
    if (v) { fermer(); res.push({ reference: v[1], designation: francais(v[2]), quantite: v[3] ? nombre(v[3]) || 1 : 1, unite: 'u', prix_unitaire_ht: '', total_ht: 0, details: ['Livré en vrac (accessoire)'] }); continue; }
    if (!pos) continue;
    // « 890 x 2245, 001, Biały (order pos. -1) » : dimensions et coloris ; « 1040, 001, Biały » : longueur
    const d = l.match(/^(\d{3,4})(?:\s*[xX×]\s*(\d{3,4}))?\s*,\s*\d{2,3}\s*,\s*([A-Za-ząćęłńóśźżĄĆĘŁŃÓŚŹŻ]+)/);
    if (d) {
      pos.designation += d[2] ? ` — L ${d[1]} × H ${d[2]} mm` : ` — L ${d[1]} mm`;
      const c = couleurPl(d[3]); if (c) pos.details.push(`Coloris : ${c}`);
      continue;
    }
  }
  fermer();
  return res;
}

export function lignesLivraison(texte) {
  const ok = lignesOknoplast(texte);
  if (ok.length) return ok;
  const lignes = String(texte || '').replace(/[|\[\]]/g, ' ').split(/\n+/).map((l) => l.replace(/[_—]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const rePos = /^(\d{1,3})\s+([A-Z0-9][A-Z0-9._/-]{2,})\s+(.*?[A-Za-zÀ-ÿ]{3,}.*?)\s+(\d+(?:[.,]\d+)?)\s*(UN|U|PCE|PCS|PC|ENS|ML|M|M2|JEU|KIT|LOT|RLX|BTE)\b/i;
  const reSans = /^(\d{1,3})\s+([A-Z0-9][A-Z0-9._/-]{2,})\s+(.*?[A-Za-zÀ-ÿ]{3,}.*)$/;
  const BRUIT = /^(sur pal|colis|poids|volume|visa|client|transporteur|r[ée]f[ée]rence|d[ée]signation|page|tel|t[ée]l|fax|mail|portable|adresse|france|commande|pr[ée]voir|soci[ée]t[ée]|sas |sarl )/i;
  const res = [];
  let commun = [];
  let pos = null;
  let debut = false; // après l'en-tête du tableau
  const fermer = () => {
    if (!pos) return;
    const c = (x) => x.replace(/[.,]0+$/, '');
    const dims = pos.l && pos.h ? ` — L ${c(pos.l)} × H ${c(pos.h)} mm` : '';
    const fab = pos.lf && pos.hf ? `Cotes de fabrication : L ${pos.lf} × H ${pos.hf} mm` : null;
    res.push({ reference: pos.ref, designation: `${pos.des}${dims}`, quantite: pos.q, unite: 'u', prix_unitaire_ht: '', total_ht: 0, position: pos.num, details: [`Position ${pos.num} du bon de livraison`, fab, ...pos.det, ...commun].filter(Boolean) });
    pos = null;
  };
  for (const l of lignes) {
    if (/^(r[ée]f\.?\s*client|contremarque|commande\s+[A-Z]?\d)/i.test(l)) { debut = true; continue; }
    if (/^(visa|total|net [àa] payer|montant)/i.test(l)) { fermer(); break; }
    // Nouvelle position : n° + code article + quantité ; sans quantité lisible, seulement si le code contient un chiffre et que le n° suit
    const ms = debut && l.match(reSans);
    const m = l.match(rePos) || (ms && /\d/.test(ms[2]) && (!pos || Number(ms[1]) === Number(pos.num) + 1) ? ms : null);
    if (m && !/^(\d{4,5})\s/.test(l)) {
      fermer();
      pos = { num: m[1], ref: m[2], des: m[3].replace(/\s+\d+$/, '').trim(), q: m[4] ? nombre(m[4]) || 1 : 1, det: [], l: null, h: null };
      debut = true;
      continue;
    }
    const cote = l.match(/^[^\d]{0,3}(\d{3,4})\s*(ht|haut\w*|lg|larg\w*)\b[^=]*(?:=\s*(\d{3,4}))?/i);
    if (cote && pos) { if (/^h/i.test(cote[2])) { pos.h = cote[1]; pos.hf = cote[3]; } else { pos.l = cote[1]; pos.lf = cote[3]; } continue; }
    if (!debut || BRUIT.test(l) || EXCLUS.test(l) || /^[A-Z]{2,4}\d{6,}/.test(l) || /\d{5}\s+[A-Z]/.test(l) || l.length < 4) continue;
    const propre = l.replace(/\s*[.;:]$/, '').replace(/\s+[A-Z]{2,4}\d{6,}\s*$/, '').trim();
    if (!/[A-Za-zÀ-ÿ]{3,}/.test(propre)) continue;
    // Lignes coupées en fin de colonne (« … 2 PENTURES PAR » / « VANTAIL ») : recollées
    const cible = pos ? pos.det : commun;
    const prec = cible[cible.length - 1];
    if (prec && (/\b(PAR|A|À|DE|DU|EN|ET|AVEC|SUR|POUR|\+)$/i.test(prec) || /^[A-ZÀ-Ÿ'’-]{2,10}$/.test(propre))) cible[cible.length - 1] = `${prec} ${propre}`;
    else cible.push(propre);
  }
  fermer();
  // Le titre du bloc commun (« VOLET MISTRAL ALU 27 MM ») fait doublon avec la désignation
  return res.map((r) => ({ ...r, details: r.details.filter((d, i, t) => t.indexOf(d) === i && !r.designation.toUpperCase().startsWith(d.toUpperCase().slice(0, 12))) }));
}

/** Frais qui ne sont pas des produits : jamais mis en stock, répartis sur le prix des produits */
export const FRAIS = /\b(frais\s+de\s+(livraison|port|transport|exp[ée]dition)|port\s+(et\s+emballage|ht|factur[ée])|transport|emballage|energy\s+surcharge|surcharge|surco[uû]t\s+[ée]nergie|participation\s+(aux\s+)?frais|eco[- ]?participation)\b/i;
const sansSep = (x) => { // OCR : « 1,50 » lu « 150 », « 3,75 » lu « 375 »
  const t = String(x || '').trim();
  if (/[.,]/.test(t)) return nombre(t);
  const v = Number(t); return Number.isFinite(v) && t.length >= 3 ? v / 100 : v;
};

/**
 * « ZAV95F1 -RV95 CAT. 1 N°1 101x136 MQ 1,50 57,00 CANIN CANIN CH 2 HAUT »
 * « SURETETRA -SUPPL. TOILE HAUTE TRANSPARENCE N°1 101x136 MQ 1,50 3,75 » → option du produit au-dessus
 * « SPETRA -FRAIS DE LIVRAISON N°1 1x1 NR 1,00 33,00 » → frais répartis
 */
function lignesTableauDimensions(lignes) {
  // Dimensions facultatives (« 1x1 » souvent mal lu sur les frais) ; tirets et traits parasites du scan retirés
  const re = /^([A-Z0-9]{3,}[A-Z0-9]*)\s*-\s*(.+?)\s+N\W{0,2}\s*(\d+)\s+(\S+)\s+(MQ|M2|M²|NR|ML|PZ|PCE|U|UN)\s+([\d.,]+)\s+([\d.,]+)\s*(.*)$/i;
  const lus = lignes.map((l) => l.replace(/[—–_|]+/g, ' ').replace(/\s+/g, ' ').trim().match(re)).filter(Boolean);
  if (lus.length < 2) return null;
  // Référence de commande : le mot qui revient en tête (souvent le nom du client)
  const premiers = lus.map((m) => (m[8] || '').trim().split(/\s+/)[0]).filter((w) => /^[A-Za-zÀ-ÿ]{3,}$/.test(w));
  const client = premiers.sort((a, b) => premiers.filter((x) => x === b).length - premiers.filter((x) => x === a).length)[0] || null;
  const res = []; let frais = 0;
  const dimsDe = (t) => { const d = String(t).match(/^([\d.,]+)[x×]([\d.,]+)$/i); return d ? [d[1], d[2]] : null; };
  for (const m of lus) {
    const [, code, desRaw, nb, lxh, um, qta, pu, refRaw] = m;
    const des = desRaw.replace(/\s+/g, ' ').trim();
    const montant = Math.round(sansSep(qta) * sansSep(pu) * 100) / 100;
    if (FRAIS.test(des)) { frais += montant; continue; }
    const precedent = res[res.length - 1];
    const d = dimsDe(lxh);
    if (/^suppl|^option|^plus[- ]?value|^\+/i.test(des) && precedent) {
      precedent.total_ht = Math.round((precedent.total_ht + montant) * 100) / 100;
      precedent.details.push(`${des.replace(/^suppl\.?\s*/i, 'Supplément ')} : ${montant.toFixed(2).replace('.', ',')} €`);
      // Même dimensions sur la ligne d'option : si elles sont mieux lues (avec la virgule), on les garde
      if (d && precedent._d && /[.,]/.test(d.join('')) && !/[.,]/.test(precedent._d.join(''))) precedent._d = d;
      continue;
    }
    const repere = (refRaw || '').replace(new RegExp(`\\b${client || '§'}\\b`, 'gi'), '').replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
    // Une ligne par emplacement (repère) : 1 pièce ; le « N°1 » est parfois lu « N°4 » sur un scan
    const q = repere ? 1 : Number(nb) || 1;
    res.push({ reference: code, _des: des, _d: d, _repere: repere, quantite: q, unite: 'u', prix_unitaire_ht: 0, total_ht: montant, ref_client: client,
      details: [repere && `Repère : ${repere}`, `Prix : ${String(sansSep(qta)).replace('.', ',')} ${um.toUpperCase() === 'MQ' ? 'm²' : 'u'} × ${sansSep(pu).toFixed(2).replace('.', ',')} € = ${montant.toFixed(2).replace('.', ',')} €`].filter(Boolean) });
  }
  const c = (x) => x.replace(/[.,]0+$/, '').replace('.', ',');
  const grands = res.filter((r) => r._d).map((r) => Math.max(...r._d.map((x) => nombre(x.replace(',', '.')) || 0)));
  const normal = grands.length ? grands.sort((a, b) => a - b)[Math.floor(grands.length / 2)] : 0;
  for (const r of res) {
    let dims = '';
    if (r._d) {
      let [L, H] = r._d;
      // Virgule perdue au scan (« 795x955 » pour 79,5 x 95,5) : on corrige et on signale
      if (!/[.,]/.test(L + H) && normal && Math.max(Number(L), Number(H)) > normal * 3 && Number(L) >= 100 && Number(H) >= 100) {
        L = String(Number(L) / 10); H = String(Number(H) / 10);
        r.details.unshift('Dimensions à vérifier (virgule mal lue sur le scan)');
      }
      dims = ` — L ${c(L)} × H ${c(H)} cm`;
    }
    r.designation = `${r._des}${dims}${r._repere ? ` — ${r._repere}` : ''}`;
    delete r._des; delete r._d; delete r._repere;
  }
  if (!res.length) return null;
  // Frais de livraison / surcharge : pas en stock, répartis au prorata dans le prix d'achat
  const base = res.reduce((s, r) => s + r.total_ht, 0) || 1;
  res.forEach((r) => {
    if (frais) { const part = Math.round(frais * (r.total_ht / base) * 100) / 100; r.total_ht = Math.round((r.total_ht + part) * 100) / 100; r.details.push(`Frais de livraison et surcharges répartis : ${String(part.toFixed(2)).replace('.', ',')} €`); }
    r.prix_unitaire_ht = Math.round((r.total_ht / r.quantite) * 10000) / 10000;
  });
  return res;
}
