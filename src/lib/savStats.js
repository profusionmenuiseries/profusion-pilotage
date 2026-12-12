/* Statistiques SAV : par fournisseur, par cause, par mois.
   Fonctions pures, testées dans savStats.test.js. */

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

/** Nom de fournisseur comparable : sans accents, sans casse, sans mention « (démo) » ni ponctuation. */
export function cleFournisseur(nom) {
  return String(nom || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(demo\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Date de début de la période choisie (AAAA-MM-JJ), ou null pour « tout ». */
export function debutPeriode(periode, aujourdhui = new Date()) {
  const d = new Date(aujourdhui);
  if (periode === '3m') d.setMonth(d.getMonth() - 3);
  else if (periode === '12m') d.setMonth(d.getMonth() - 12);
  else if (periode === 'annee') return `${d.getFullYear()}-01-01`;
  else return null;
  return d.toISOString().slice(0, 10);
}

const dansPeriode = (date, debut) => !debut || (date && String(date).slice(0, 10) >= debut);
const delaiJours = (s) => (s.resolu_le ? (new Date(s.resolu_le) - new Date(s.date_declaration)) / 86400000 : null);

function agreger(liste) {
  const delais = liste.map(delaiJours).filter((x) => x !== null && x >= 0);
  const somme = (f) => r2(liste.reduce((t, s) => t + (Number(f(s)) || 0), 0));
  return {
    nombre: liste.length,
    ouverts: liste.filter((s) => !['resolu', 'cloture'].includes(s.statut)).length,
    delaiMoyen: delais.length ? r1(delais.reduce((a, b) => a + b, 0) / delais.length) : null,
    coutTotal: somme((s) => s.cout?.total),
    priseEnCharge: somme((s) => s.prise_en_charge_fournisseur),
    resteEntreprise: somme((s) => s.cout?.resteEntreprise),
  };
}

/**
 * @param savs liste des SAV (avec .cout = coutSav(...) si les chiffres sont visibles)
 * @param commandes liste { fournisseur_nom, date_commande } pour le taux de SAV par fournisseur
 * @param labelCause (type) => libellé
 */
export function statistiquesSav(savs, { periode = '12m', commandes = [], labelCause = (t) => t, aujourdhui = new Date() } = {}) {
  const debut = debutPeriode(periode, aujourdhui);
  const liste = savs.filter((s) => dansPeriode(s.date_declaration, debut));

  // Commandes passées sur la même période, par fournisseur
  const cmdParFournisseur = {};
  commandes.filter((c) => dansPeriode(c.date_commande, debut)).forEach((c) => {
    const k = cleFournisseur(c.fournisseur_nom);
    if (k) cmdParFournisseur[k] = (cmdParFournisseur[k] || 0) + 1;
  });

  const grouper = (cle, libelle) => {
    const g = {};
    liste.forEach((s) => {
      const k = cle(s);
      (g[k] ||= { libelle: libelle(s), items: [] }).items.push(s);
    });
    return Object.entries(g).map(([k, v]) => ({ cle: k, libelle: v.libelle, ...agreger(v.items) }));
  };

  const parFournisseur = grouper((s) => cleFournisseur(s.fournisseur) || '—', (s) => (s.fournisseur || '').trim() || 'Non renseigné')
    .map((x) => {
      const nbCmd = x.cle === '—' ? 0 : cmdParFournisseur[x.cle] || 0;
      return { ...x, commandes: nbCmd, tauxPour100: nbCmd ? r1((x.nombre / nbCmd) * 100) : null };
    })
    .sort((a, b) => b.nombre - a.nombre || b.resteEntreprise - a.resteEntreprise);

  const parCause = grouper((s) => s.type || 'a_determiner', (s) => labelCause(s.type || 'a_determiner'))
    .sort((a, b) => b.nombre - a.nombre);

  const parProduit = grouper((s) => (s.produit || '').trim().toLowerCase() || '—', (s) => (s.produit || '').trim() || 'Non renseigné')
    .sort((a, b) => b.nombre - a.nombre);

  // 12 derniers mois, même vides, pour voir la tendance
  const mois = [];
  const d = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), 1);
  for (let i = 11; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const cle = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const items = savs.filter((s) => String(s.date_declaration || '').slice(0, 7) === cle);
    mois.push({ mois: cle, ...agreger(items) });
  }

  return { total: agreger(liste), parFournisseur, parCause, parProduit, mois, debut };
}
