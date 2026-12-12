// Propositions de pose : à partir des ARC fournisseurs (semaine / date de livraison), du temps de pose estimé au métré
// et du planning des équipes, propose pour chaque dossier les premiers créneaux libres, en privilégiant les équipes
// qui travaillent déjà près du chantier les jours voisins. Fonctions pures (testées).

const JOUR = 86400000;
export const normaliser = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

function distanceEdition(a, b) {
  const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
/** Même personne malgré les fautes de frappe (« Joris KHEREL » = « Joris Kehrel ») */
export function memePersonne(a, b) {
  const x = normaliser(a).split(' '), y = normaliser(b).split(' ');
  if (!x[0] || !y[0] || x[0] !== y[0]) return false;
  const nx = x.slice(1).join(''), ny = y.slice(1).join('');
  if (!nx || !ny) return nx === ny;
  return nx === ny || (Math.min(nx.length, ny.length) >= 4 && distanceEdition(nx, ny) <= 2);
}

const jourIso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const aMinuit = (d) => { const x = new Date(typeof d === 'string' && d.length === 10 ? d + 'T00:00' : d); x.setHours(0, 0, 0, 0); return x; };
const ouvre = (d) => d.getDay() !== 0 && d.getDay() !== 6;
export const jourOuvreSuivant = (d) => { let x = new Date(aMinuit(d).getTime() + JOUR); while (!ouvre(x)) x = new Date(x.getTime() + JOUR); return x; };
export const ajouterOuvres = (d, n) => { let x = aMinuit(d); while (!ouvre(x)) x = new Date(x.getTime() + JOUR); for (let i = 1; i < n; i++) x = jourOuvreSuivant(x); return x; };

export function km(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Date à partir de laquelle le matériel est là. Une livraison annoncée à la semaine (lundi) est prise en fin de semaine. */
export function dateMaterielPret(commandes, aujourdhui = new Date()) {
  const actives = (commandes || []).filter((c) => !['annulee', 'litige'].includes(c.statut));
  if (!actives.length) return { pret: null, attente: [], raison: 'Aucune commande fournisseur' };
  const attente = actives.filter((c) => !c.date_livraison_reelle && c.statut !== 'livree' && (!c.date_ar || !c.date_livraison_prevue));
  if (attente.length) return { pret: null, attente, raison: 'ARC ou date de livraison manquante' };
  let pret = aMinuit(aujourdhui);
  for (const c of actives) {
    let d;
    if (c.date_livraison_reelle) d = aMinuit(c.date_livraison_reelle);
    else if (c.statut === 'livree') d = aMinuit(aujourdhui);
    else { d = aMinuit(c.date_livraison_prevue); if (d.getDay() === 1) d = new Date(d.getTime() + 4 * JOUR); }
    if (d > pret) pret = d;
  }
  // Pose au plus tôt le jour ouvré qui suit la réception (contrôle du matériel)
  return { pret: jourOuvreSuivant(pret), attente: [], raison: null };
}

/** Équipes de pose habituelles, lues dans les poses passées (noms des intervenants) */
export function equipesDePose(evtsPose, min = 2) {
  const n = new Map();
  for (const e of evtsPose || []) {
    const noms = [...new Set((e.intervenants || []).map((x) => String(x).trim()).filter(Boolean))].sort();
    if (!noms.length) continue;
    const k = noms.map(normaliser).join('|');
    const v = n.get(k) || { noms, nb: 0 }; v.nb++; n.set(k, v);
  }
  return [...n.values()].filter((v) => v.nb >= min).sort((a, b) => b.nb - a.nb).map((v) => v.noms);
}

/** Une personne (par son nom) est-elle prise ce jour-là ? */
function occupee(nom, jour, evts, idsDe) {
  const d0 = jour.getTime(), d1 = d0 + JOUR;
  const ids = idsDe(nom);
  return evts.some((e) => new Date(e.debut).getTime() < d1 && new Date(e.fin).getTime() > d0
    && ((e.intervenants || []).some((x) => memePersonne(x, nom)) || (e.responsable_id && ids.includes(e.responsable_id)) || (e.equipe || []).some((u) => ids.includes(u))));
}

/**
 * dossiers : [{ id, nom, coords:{lat,lng}, commandes:[], jours, poseurs }]
 * evts : événements du planning (non annulés) avec coords (du chantier) si connues
 * equipes : [[noms]] ; profils : [{id, prenom, nom}]
 */
export function proposerPoses({ dossiers, evts, equipes, profils = [], aujourdhui = new Date(), horizon = 40, parDossier = 3 }) {
  const idsDe = (nom) => profils.filter((p) => memePersonne(`${p.prenom || ''} ${p.nom || ''}`, nom)).map((p) => p.id);
  const reserves = []; // propositions déjà retenues (ne pas proposer deux chantiers à la même équipe le même jour)
  const prets = dossiers.map((d) => ({ d, ...dateMaterielPret(d.commandes, aujourdhui) }));
  prets.sort((a, b) => (a.pret ? a.pret.getTime() : Infinity) - (b.pret ? b.pret.getTime() : Infinity));
  const sortie = [];
  for (const { d, pret, attente, raison } of prets) {
    const jours = Math.max(1, Math.ceil(Number(d.jours) || 1));
    if (!pret) { sortie.push({ dossier: d, pret: null, attente, raison, jours, propositions: [] }); continue; }
    const candidats = [];
    const debutRecherche = pret < jourOuvreSuivant(aujourdhui) ? jourOuvreSuivant(aujourdhui) : pret;
    for (const equipe of equipes) {
      if (d.poseurs && equipe.length < Math.min(d.poseurs, 2) && equipes.some((x) => x.length >= d.poseurs)) continue;
      let jour = ajouterOuvres(debutRecherche, 1);
      for (let i = 0; i < horizon; i++, jour = jourOuvreSuivant(jour)) {
        const plage = Array.from({ length: jours }, (_, k) => ajouterOuvres(jour, k + 1));
        const libre = plage.every((j) => equipe.every((nom) => !occupee(nom, j, [...evts, ...reserves], idsDe)));
        if (!libre) continue;
        // Proximité : chantiers de l'équipe 3 jours avant / après
        let proche = null;
        const a = jour.getTime() - 3 * JOUR, b = plage[plage.length - 1].getTime() + 4 * JOUR;
        for (const e of evts) {
          const t = new Date(e.debut).getTime();
          if (t < a || t > b || !e.coords) continue;
          if (!equipe.some((nom) => (e.intervenants || []).some((x) => memePersonne(x, nom)))) continue;
          const k = km(d.coords, e.coords);
          if (k != null && (!proche || k < proche.km)) proche = { km: k, titre: e.titre, le: e.debut };
        }
        const retard = Math.round((jour - debutRecherche) / JOUR);
        const score = retard * 10 + (proche ? Math.min(proche.km, 60) / 2 : 20) + equipes.indexOf(equipe);
        candidats.push({ equipe, debut: jour, fin: plage[plage.length - 1], jours, proche, score });
        break; // premier créneau libre de cette équipe
      }
    }
    candidats.sort((x, y) => x.score - y.score);
    const propositions = candidats.slice(0, parDossier);
    if (propositions[0]) {
      const p = propositions[0];
      reserves.push({ debut: p.debut.toISOString(), fin: new Date(p.fin.getTime() + JOUR - 1).toISOString(), intervenants: p.equipe, titre: d.nom });
    }
    sortie.push({ dossier: d, pret, attente: [], raison: null, jours, propositions });
  }
  return sortie;
}

export { jourIso };
