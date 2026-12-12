/**
 * Accusé de réception de commande fournisseur (ARC) en PDF : fournisseur, montant d'achat HT,
 * référence de commande et date de livraison prévue, pour mettre à jour la commande et la marge du dossier.
 * Fonctionne avec des ARC français et étrangers (italien, anglais, allemand, espagnol) : Palagina, Lakal…
 */
import { nombreFr, dateIso } from './importDevis.js';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Nos propres sociétés : jamais prises pour le fournisseur
const NOUS = /menuiseries?\s*du\s*soleil|menuiseriesdusoleil|lmds|ajl\s*menuiseries|profusion|storiste|ombre\s*et\s*habitat|emporium/i;
const MONTANT = String.raw`(\d{1,3}(?:[ .  ]\d{3})*(?:,\d{1,2})|\d{1,3}(?:[ ,  ]\d{3})*(?:\.\d{1,2})|\d+(?:[.,]\d{1,2})?)`;
const SEP = String.raw`\s*(?:€|eur|euros?)?\s*[:=]?\s*(?:€|eur)?\s*`;
const DOMAINES_GENERIQUES = /^(gmail|hotmail|outlook|yahoo|orange|free|wanadoo|sfr|laposte|icloud|live|msn|aol|bbox|neuf|pec|legalmail)$/i;

const capitaliser = (s) => s.toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());

/** Nom du fournisseur deviné d'après le texte (site web, e-mail, forme juridique, en-tête) */
export function nomFournisseurDepuis(texte) {
  // Lignes techniques d'échange (« @@TAI | … ») : adresses du destinataire, pas de l'émetteur
  const t = String(texte || '').split('\n').filter((l) => !/^\s*@@/.test(l)).join('\n');
  // 1. Site web ou adresse e-mail de l'émetteur (le plus fiable : présent sur tous les en-têtes)
  const domaines = [...t.matchAll(/(?:www\.|@)([a-z0-9][a-z0-9-]{1,40})\.(?:fr|com|eu|it|de|es|be|ch|net|org|pl|pt|nl|at|lu)\b/gi)]
    .map((m) => m[1]).filter((d) => !NOUS.test(d) && !DOMAINES_GENERIQUES.test(d));
  if (domaines.length) return { nom: capitaliser(domaines[0].replace(/-/g, ' ')), source: 'site' };
  // 2. « Société SOTHOFERM » en petit sous le logo
  const soc = t.match(/\b[Ss]oci[ée]t[ée]\s+([A-Z][A-Z0-9&'’-]{2,}(?:\s[A-Z][A-Z0-9&'’-]{2,}){0,2})\b/);
  if (soc && !NOUS.test(soc[1])) return { nom: capitaliser(soc[1]), source: 'forme' };
  // 2. Raison sociale suivie de sa forme juridique (SAS, SARL, S.r.l., S.p.A., GmbH, S.L.…)
  const FORMES = String.raw`(?:SAS|SASU|SARL|EURL|SA|SNC|S\.A\.S\.?|S\.A\.R\.L\.?|S\.r\.l\.?|Srl|S\.p\.A\.?|SpA|GmbH|AG|S\.L\.?|S\.A\.?|Ltd|BV|NV|Sp\. z o\.o\.)`;
  const formes = [...t.matchAll(new RegExp(String.raw`(?:^|[\n,;:(])\s*([A-Z][A-Za-zÀ-ÿ0-9&'’.\- ]{1,40}?)\s+(?:[-–]\s+)?${FORMES}(?=[\s,.;)]|$)`, 'gm'))]
    .map((m) => m[1].trim()).filter((x) => x.length >= 3 && !NOUS.test(x) && !/^(cliente|client|destinat|destination|livraison|adresse|ref)/i.test(x));
  if (formes.length) return { nom: capitaliser(formes[0]), source: 'forme' };
  return null;
}

/** SIREN de l'émetteur, lus là où ils sont étiquetés (SIRET, SIREN, RCS, TVA) : le n° TVA du client n'est pas étiqueté */
export function sirensDe(texte) {
  const t = String(texte || '').replace(/[  ]/g, ' ');
  const res = [];
  for (const m of t.matchAll(/\b(?:siret|siren|rcs(?:\s+[a-zà-ÿ-]+)*)\s*[-:n°.]*\s*((?:\d\s?){9}(?:(?:\s?\d){5})?)\b/gi)) res.push(m[1].replace(/\D/g, '').slice(0, 9));
  for (const m of t.matchAll(/\b(?:tva|vat|n°\s*tva)[^\n\d]{0,25}FR\s?\d{2}\s?((?:\d\s?){9})/gi)) res.push(m[1].replace(/\D/g, ''));
  return [...new Set(res.filter((x) => x.length === 9))];
}

export function analyserArc(texte, fournisseurs = []) {
  const t = String(texte || '').replace(/[  ]/g, ' ');
  const n = norm(t);
  const tous = (re) => [...t.matchAll(re)].map((m) => nombreFr(m[1])).filter((x) => x !== null && x > 0);
  const dernier = (re) => { const l = tous(re); return l.length ? l[l.length - 1] : null; };
  const HT = String.raw`(?:h\.?\s*t\.?|hors\s*taxes?)`;
  // Montant d'achat HT : total net HT (après remises) > base imposable > total HT
  let ht = dernier(new RegExp(String.raw`(?:total|montant)\s*net\s*${HT}${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`net\s*${HT}${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`${HT}\s*net${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:totale\s*)?imponibile${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:base\s*(?:imposable|ht)|total\s*(?:net\s*)?(?:hors\s*taxes?|ht)\s*marchandises?)${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:net\s*amount|total\s*net|subtotal|nettobetrag|summe\s*netto|netto|base\s*imponible)${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:total|montant)\s*(?:g[ée]n[ée]ral\s*)?${HT}${SEP}${MONTANT}`, 'gi'));
  const ttc = dernier(new RegExp(String.raw`(?:total|montant|net\s*[àa]\s*payer)\s*(?:t\.?\s*t\.?\s*c\.?)${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:totale\s*documento|totale)\s*€?\s*[:=]\s*${MONTANT}`, 'gi'));
  const tva = dernier(new RegExp(String.raw`(?:total|montant)\s*t\.?\s*v\.?\s*a\.?${SEP}${MONTANT}`, 'gi'))
    ?? dernier(new RegExp(String.raw`(?:iva|tva|vat|mwst|ust)\s*\d{1,2}(?:[.,]\d)?\s*%${SEP}${MONTANT}`, 'gi'));
  if (ht === null && ttc !== null && tva !== null && tva < ttc) ht = Math.round((ttc - tva) * 100) / 100;
  // Fournisseur déjà connu : son nom (ou son site) apparaît dans le document, le plus long d'abord
  const compact = (x) => norm(x).replace(/[^a-z0-9]/g, '');
  const domaineDe = (e) => String(e || '').toLowerCase().match(/@([a-z0-9-]+)\./)?.[1] || null;
  const sirens = sirensDe(t);
  const parSiren = fournisseurs.find((f) => f.siren && sirens.includes(String(f.siren).replace(/\D/g, '').slice(0, 9)));
  const parNom = parSiren || [...fournisseurs].filter((f) => f.nom && compact(f.nom).length >= 3)
    .sort((a, b) => b.nom.length - a.nom.length)
    .find((f) => n.includes(norm(f.nom)) || n.replace(/[^a-z0-9]/g, '').includes(compact(f.nom)));
  const parDomaine = !parNom && fournisseurs.find((f) => { const d = domaineDe(f.email); return d && d.length >= 3 && new RegExp(String.raw`[@.]${d}\.`, 'i').test(t); });
  let devine = parNom || parDomaine ? null : nomFournisseurDepuis(t);
  // Nom deviné qui ressemble à un fournisseur déjà enregistré (« Palagina S.r.l. » ↔ « PALAGINA ») : on le reprend
  const proche = devine && fournisseurs.find((f) => { const a = compact(f.nom); const b = compact(devine.nom); return a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a) || a.slice(0, 6) === b.slice(0, 6)); });
  const fournisseur = parNom || parDomaine || proche || null;
  if (proche) devine = { ...devine, source: 'proche' };
  const REF = String.raw`([A-Z0-9][\w\-/.]{2,})`;
  const reference = t.match(new RegExp(String.raw`(?:accus[ée]\s*de\s*r[ée]ception(?:\s*de\s*commande)?|confirmation\s*de\s*commande|conferma\s*(?:d['’]\s*)?ordine|order\s*confirmation|auftragsbest[äa]tigung|confirmaci[óo]n\s*de\s*pedido)\s*(?:(?:n\s?[°o]\.?|nr\.?|num[ée]ro|no\.?)\s*[:#]?|[:#])\s*${REF}`, 'i'))?.[1]
    || t.match(/^\s*COMMANDE\s+([A-Z]{0,3}\d{5,}[\w\-/]*)\s*$/im)?.[1]
    || t.match(/\bcommande\s+([A-Z]{1,3}\d{5,})\b/i)?.[1]
    || t.match(new RegExp(String.raw`(?:commande|a\.?r\.?c?\.?)\s*(?:n[°o]\.?|num[ée]ro)\s*[:#]?\s*${REF}`, 'i'))?.[1]
    || t.match(new RegExp(String.raw`(?:n[°o]\.?\s*(?:de\s*)?commande|r[ée]f[ée]rence\s*commande)\s*[:#]?\s*${REF}`, 'i'))?.[1] || null;
  const DATE = String.raw`(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})`;
  const livraison = dateIso(t.match(new RegExp(String.raw`(?:date\s*de\s*livraison|livraison\s*(?:pr[ée]vue|le)|d[ée]part\s*usine|date\s*d.exp[ée]dition|data\s*(?:di\s*)?(?:spedizione|consegna)|delivery\s*date|liefertermin|fecha\s*de\s*(?:entrega|env[íi]o))\s*[:]?\s*(?:le\s*)?${DATE}`, 'i'))?.[1]);
  const semaine = semaineLivraison(t);
  return {
    sirens, ht, ttc, fournisseur, nomFournisseur: fournisseur ? null : devine?.nom || null, sourceNom: fournisseur ? (devine?.source === 'proche' ? 'proche' : 'connu') : devine?.source || null,
    reference, livraison, semaine,
  };
}

/**
 * Semaine de livraison annoncée par le fournisseur (la plupart communiquent en n° de semaine) :
 * « Semaine 47 », « Sem. 47/2026 », « S47 », « KW 47 », « Settimana 47 », « Week 47-26 », « 2026-W47 »…
 * Sans année : celle qui place la semaine dans l'avenir (par rapport à la date du document).
 */
export function semaineLivraison(texte, aujourdhui = new Date()) {
  const t = String(texte || '');
  const MOT = String.raw`(?:semaine|sem\.?|settimana|sett\.?|week|wk\.?|kw|semana|woche)`;
  const ok = (s) => s >= 1 && s <= 53;
  const an4 = (x) => (x ? Number(String(x).length === 2 ? `20${x}` : x) : null);
  let trouve = null;
  // 1. Forme « année/semaine » près d'un mot de livraison : « Liv Prev. : 2026/S52 », « DELAI … 2026/45 »
  let m = t.match(/(?:liv\w*\.?\s*pr[ée]v\w*\.?|d[ée]lai|livraison|exp[ée]dition|consegna|delivery)[^\n]{0,25}?[:]?\s*(20\d{2})\s*[/-]\s*[SW]?\s?(\d{1,2})\b/i);
  if (m && ok(Number(m[2]))) trouve = { s: Number(m[2]), an: Number(m[1]) };
  // 2. « Semaine livraison planifiée : 46 », « Semaine de livraison : 49/2026 », « Délai : S47 », « KW 50/26 »…
  if (!trouve) {
    const essais = [
      new RegExp(String.raw`${MOT}[^\n\d:]{0,40}:\s*[SW]?\s?(\d{1,2})(?:\s*[/\-.]\s*(\d{2,4}))?\b`, 'i'),
      new RegExp(String.raw`(?:livraison|livr\.|d[ée]lai|d[ée]part|exp[ée]dition|consegna|spedizione|delivery|lieferung|entrega)[^\n]{0,40}?${MOT}\s*(?:n[°o]\.?\s*)?[:]?\s*(\d{1,2})(?:\s*[/\-.]\s*(\d{2,4}))?`, 'i'),
      new RegExp(String.raw`${MOT}\s*(?:de\s*livraison|di\s*consegna|di\s*spedizione|de\s*d[ée]part)?\s*(?:pr[ée]vue\s*)?(?:n[°o]\.?\s*)?[:]?\s*(\d{1,2})(?:\s*[/\-.]\s*(\d{2,4}))?`, 'i'),
      new RegExp(String.raw`(?:livraison|d[ée]lai|d[ée]part|consegna|spedizione|delivery)[^\n]{0,30}?\bS\s?(\d{1,2})\b(?:\s*[/\-]\s*(\d{2,4}))?`, 'i'),
    ];
    for (const re of essais) { m = t.match(re); if (m && ok(Number(m[1]))) { trouve = { s: Number(m[1]), an: an4(m[2]) }; break; } }
  }
  if (!trouve) { m = t.match(/\b(20\d{2})\s*-?\s*W(\d{1,2})\b/i); if (m && ok(Number(m[2]))) trouve = { s: Number(m[2]), an: Number(m[1]) }; }
  // 3. Tableau : en-tête « … Semaine de livraison » / « … DELAI » et valeur en dernière colonne, sur une des lignes suivantes
  if (!trouve) {
    const lignes = t.split('\n');
    for (let i = 0; i < lignes.length && !trouve; i++) {
      if (!/(semaine\s*de\s*livraison|\bd[ée]lai\b|semaine\s*livraison|week)\s*$/i.test(lignes[i].trim())) continue;
      for (const v of lignes.slice(i + 1, i + 4)) {
        const dernier = v.trim().split(/\s+/).pop() || '';
        const x = dernier.match(/^(?:(20\d{2})\s*[/-]\s*)?[SW]?(\d{1,2})(?:[/-](20\d{2}|\d{2}))?$/i);
        if (x && ok(Number(x[2])) && /\d/.test(v) && v.trim().split(/\s+/).length > 1) { trouve = { s: Number(x[2]), an: an4(x[1] || x[3]) }; break; }
      }
    }
  }
  if (!trouve) return null;
  let { s, an } = trouve;
  if (!an) {
    const docDate = dateIso(t.match(/(?:date(?:\s*de\s*(?:commande|cmde))?|data|du|le)\s*[:]?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i)?.[1]);
    const ref = docDate ? new Date(docDate) : aujourdhui;
    an = ref.getFullYear();
    if (new Date(lundiSemaine(s, an)) < new Date(ref.getTime() - 21 * 86400000)) an += 1;
  }
  return { s, an, lundi: lundiSemaine(s, an) };
}

/** N° de semaine ISO d'une date (« 2026-11-16 » → 47) */
export function numeroSemaine(iso) {
  if (!iso) return null;
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  const j = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - j + 3);
  const premier = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - premier) / 86400000 - 3 + ((premier.getUTCDay() + 6) % 7)) / 7);
}

/** Lundi de la semaine ISO s (année an) → date ISO */
export function lundiSemaine(s, an = new Date().getFullYear()) {
  const j4 = new Date(Date.UTC(an, 0, 4));
  const lundi1 = new Date(j4); lundi1.setUTCDate(j4.getUTCDate() - ((j4.getUTCDay() + 6) % 7));
  lundi1.setUTCDate(lundi1.getUTCDate() + (s - 1) * 7);
  return lundi1.toISOString().slice(0, 10);
}

/**
 * Nature du document fournisseur déposé :
 * - 'arc' : accusé de réception / confirmation de commande (le fournisseur a confirmé) ;
 * - 'bon_commande' : notre bon de commande, ou un devis / une offre du fournisseur (commande pas encore confirmée).
 * Sans mention claire d'un accusé de réception, on ne considère PAS la commande comme confirmée.
 */
export function typeDocumentFournisseur(texte) {
  const t = String(texte || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/accuse\s*(de)?\s*reception|confirmation\s*(de\s*)?commande|\ba\.?\s?r\.?\s?c\.?\b|order\s*confirmation|auftragsbestatigung|conferma\s*d.?ordine|confirmacion\s*de\s*pedido/.test(t)) return 'arc';
  return 'bon_commande';
}
