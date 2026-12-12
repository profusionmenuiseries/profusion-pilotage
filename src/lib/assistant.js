// Assistant « Demandez à LMS » : comprend une consigne en français courant et prépare l'action
// (rendez-vous, métré, pose, SAV, tâche). Rien n'est enregistré sans validation : le formulaire s'ouvre pré-rempli.
const sans = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];

const TYPES = [
  ['sav', /\b(sav|panne|depannage|reparation|bloque|casse|defaut|fuite|ne (ferme|marche|fonctionne) plus)\b/],
  ['tache', /\b(tache|rappel(er|le)?|penser a|a faire|todo|relancer)\b/],
  ['metrage', /\b(metre|metrage|metrer|prise de cotes?|cotes)\b/],
  ['pose', /\b(pose|poser|installation|chantier de pose)\b/],
  ['rdv_commercial', /\b(rdv|rendez[- ]?vous|commercial|visite|devis|estimation)\b/],
  ['showroom', /\b(showroom|magasin)\b/],
];

/** Date + heure à partir de « demain 10h », « mardi 14h30 », « le 12/12 à 9h », « 15 décembre » */
export function lireDate(texte, maintenant = new Date()) {
  const t = sans(texte);
  let d = null;
  if (/\bapres[- ]demain\b/.test(t)) { d = new Date(maintenant); d.setDate(d.getDate() + 2); }
  else if (/\bdemain\b/.test(t)) { d = new Date(maintenant); d.setDate(d.getDate() + 1); }
  else if (/\baujourd ?hui\b|\bce (matin|midi|soir)\b|\bcet apres[- ]midi\b/.test(t)) d = new Date(maintenant);
  const jm = t.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  const jmot = t.match(new RegExp(`\\b(\\d{1,2}|1er) (${MOIS.join('|')})(?: (\\d{4}))?\\b`));
  const js = t.match(new RegExp(`\\b(${JOURS.join('|')})\\b`));
  if (!d && jm) { d = new Date(maintenant); d.setMonth(Number(jm[2]) - 1, Number(jm[1])); if (jm[3]) d.setFullYear(Number(jm[3].length === 2 ? '20' + jm[3] : jm[3])); else if (d < new Date(maintenant.toDateString())) d.setFullYear(d.getFullYear() + 1); }
  else if (!d && jmot) { d = new Date(maintenant); d.setMonth(MOIS.indexOf(jmot[2]), jmot[1] === '1er' ? 1 : Number(jmot[1])); if (jmot[3]) d.setFullYear(Number(jmot[3])); else if (d < new Date(maintenant.toDateString())) d.setFullYear(d.getFullYear() + 1); }
  else if (!d && js) { d = new Date(maintenant); const cible = JOURS.indexOf(js[1]); let k = (cible - d.getDay() + 7) % 7; if (k === 0 || /\bprochain\b/.test(t)) k = k || 7; d.setDate(d.getDate() + k); }
  const h = t.match(/\b(\d{1,2})\s?(?:h|:)\s?(\d{2})?\b/) || t.match(/\ba (\d{1,2})\s?heures?\b/);
  let heure = null;
  if (h) heure = [Number(h[1]), Number(h[2] || 0)];
  else if (/\bmatin\b/.test(t)) heure = [9, 0];
  else if (/\bapres[- ]midi\b/.test(t)) heure = [14, 0];
  if (!d && !heure) return null;
  if (!d) d = new Date(maintenant);
  d.setHours(heure ? heure[0] : 9, heure ? heure[1] : 0, 0, 0);
  return { date: d, heurePrecisee: !!heure };
}

/** Nom du client : après « chez / pour / client / avec », sinon les mots en MAJUSCULES */
export function lireClient(texte) {
  const m = texte.match(/\b(?:chez|pour|client|cliente|avec|de)\s+((?:M\.|Mme|Mr|Monsieur|Madame)\s+)?([A-Za-zÀ-ÿ'’-]+(?:\s+[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+)?)/);
  const mot = m ? m[2] : (texte.match(/\b[A-ZÀ-Ý]{3,}(?:\s+[A-ZÀ-Ý]{3,})?\b/) || [])[0];
  if (!mot) return null;
  const vides = ['demain', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche', 'sav', 'rdv', 'le', 'la', 'un', 'une'];
  return vides.includes(sans(mot.split(' ')[0])) ? null : mot.trim();
}

const versLocal = (d) => { const p = (x) => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const DUREES = { rdv_commercial: 60, metrage: 60, showroom: 60, sav: 120, pose: 9 * 60 };
const LIBELLES = { rdv_commercial: 'RDV commercial', metrage: 'Métré', pose: 'Pose', sav: 'SAV', tache: 'Tâche', showroom: 'Showroom' };

/**
 * Interprète une consigne. Renvoie null si ce n'est pas une commande.
 * { type: 'evenement'|'sav'|'tache', categorie, client, date, aConfirmer, resume, defauts }
 */
export function interpreter(texte, maintenant = new Date()) {
  const brut = String(texte || '').trim();
  const t = sans(brut);
  if (t.length < 6) return null;
  const type = TYPES.find(([, re]) => re.test(t))?.[0];
  const quand = lireDate(brut, maintenant);
  if (!type && !quand) return null;
  const categorie = type || 'rdv_commercial';
  const client = lireClient(brut);
  const aConfirmer = /\ba confirmer\b|\bprovisoire\b|\bsous reserve\b/.test(t);
  if (categorie === 'tache') {
    const titre = brut.replace(/^(cr[ée]e?r?|ajoute[rz]?|mets?|note[rz]?)\s+(une\s+)?t[âa]che\s*:?\s*/i, '').replace(/^rappel(le)?\s*:?\s*/i, '') || brut;
    const echeance = quand ? quand.date : maintenant;
    return { type: 'tache', categorie, client, date: quand?.date || null, resume: `Tâche « ${titre} »${quand ? ` pour le ${echeance.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}`, defauts: { titre, echeance: versLocal(echeance).slice(0, 10) } };
  }
  if (categorie === 'sav' && !quand) {
    const description = brut.replace(/^\s*(sav|d[ée]clare[rz]?( un)? sav)\s*:?\s*/i, '').replace(client ? new RegExp(`\\b(chez|pour|client|cliente|de)?\\s*${client.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : /$^/, '').trim();
    const produit = (sans(brut).match(/\b(volet roulant|volet|store banne|store|pergola|porte de garage|porte d'entree|porte|fenetre|baie|portail|moustiquaire|bso)\b/) || [])[0] || '';
    return { type: 'sav', categorie, client, date: null, resume: `Déclarer un SAV${client ? ` pour ${client}` : ''}${produit ? ` · ${produit}` : ''}`, defauts: { client_nom: client || '', description: description || brut, produit, urgence: /\burgent|urgence|vite\b/.test(t) ? 'urgente' : 'normale' } };
  }
  const debut = quand?.date || (() => { const d = new Date(maintenant); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; })();
  const fin = new Date(debut.getTime() + (DUREES[categorie] || 60) * 60000);
  if (categorie === 'pose' && !quand?.heurePrecisee) { debut.setHours(8, 0, 0, 0); fin.setTime(debut.getTime()); fin.setHours(17, 0, 0, 0); }
  const titre = `${client || 'Client'} — ${LIBELLES[categorie]}`;
  const jourTxt = debut.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return {
    type: 'evenement', categorie, client, date: debut, aConfirmer,
    resume: `${LIBELLES[categorie]}${client ? ` chez ${client}` : ''} · ${jourTxt} ${debut.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}${aConfirmer ? ' · à confirmer' : ''}`,
    defauts: { categorie, titre, debut: versLocal(debut), fin: versLocal(fin), statut: aConfirmer ? 'a_confirmer' : 'prevu', _client: client || '' },
  };
}
