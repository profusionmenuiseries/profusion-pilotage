// Rentabilité par agence : reprend le classeur « Tableau de bord rentabilité » (hypothèses, suivi mensuel, bilan N-1,
// seuil de rentabilité, activité commerciale). Chaque agence ne voit que ses chiffres ; la direction lit toutes les agences,
// une par une, ou la société entière (consolidé, en lecture seule).
import { Fragment, useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { Lock } from 'lucide-react';
import { supabase, q, fusionnerChiffres } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, pct } from '../lib/format.js';
import { tableauRentabilite, consolider, STRUCTURE, MOIS_NOMS } from '../lib/resultat.js';
import { EnTete, Chargement, Erreur, Onglets, Bouton, useToast } from '../components/ui.jsx';

const court = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '' : Math.round(Number(v)).toLocaleString('fr-FR'));
const p100 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : pct(v * 100));
const nombre = (s) => { const t = String(s ?? '').replace(/\s/g, '').replace('%', '').replace(',', '.'); return t === '' ? null : Number(t); };

function Cellule({ valeur, onSave, vide, lecture, classe = '' }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState('');
  if (lecture) return <td className={`num ${classe}`}>{vide ? '' : court(valeur)}</td>;
  if (edit) {
    return (
      <td className="num cr-edit">
        <input autoFocus value={v} inputMode="decimal" aria-label="Montant" onChange={(e) => setV(e.target.value)}
          onBlur={() => { setEdit(false); onSave(v); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEdit(false); }} />
      </td>
    );
  }
  return <td className={`num cr-cell cr-saisie ${classe}`} title="Cliquer pour saisir" onClick={() => { setV(vide ? '' : String(valeur ?? '')); setEdit(true); }}>{vide ? <span className="discret">·</span> : court(valeur)}</td>;
}

export default function Resultat() {
  const toast = useToast();
  const { profil, estReseau: estDirection } = useAuth();
  const [choix, setChoix] = useState('');
  const [annee, setAnnee] = useState(new Date().getFullYear());
  const [onglet, setOnglet] = useState('tableau');

  // Sociétés et agences visibles : la direction voit tout, les autres seulement leur agence
  const { data: org } = useDonnees(async () => {
    const [societes, agences] = await Promise.all([q(supabase.from('societes').select('id, nom').order('nom')), q(supabase.from('agences').select('id, nom, societe_id').order('nom'))]);
    const visibles = estDirection || !profil.agence_id ? agences : agences.filter((a) => a.id === profil.agence_id);
    return { societes, agences: visibles };
  }, [estDirection, profil.agence_id]);
  useEffect(() => { if (!choix && org?.agences?.length) setChoix(`a:${(org.agences.find((a) => a.id === profil.agence_id) || org.agences[0]).id}`); }, [org, choix, profil.agence_id]);

  const agencesChoisies = useMemo(() => {
    if (!org || !choix) return [];
    if (choix.startsWith('s:')) return org.agences.filter((a) => a.societe_id === choix.slice(2));
    if (choix === 'tout') return org.agences;
    return org.agences.filter((a) => a.id === choix.slice(2));
  }, [org, choix]);
  const consolide = agencesChoisies.length > 1 || choix.startsWith('s:') || choix === 'tout';
  const agence = !consolide ? agencesChoisies[0]?.id : null;
  const lecture = consolide;

  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    if (!agencesChoisies.length) return null;
    const ids = agencesChoisies.map((a) => a.id);
    const [lignes, params, fac, ch] = await Promise.all([
      q(supabase.from('compte_resultat').select('agence_id, poste, mois, montant').in('agence_id', ids).eq('annee', annee)),
      q(supabase.from('compte_resultat_annee').select('*').in('agence_id', ids).eq('annee', annee)),
      q(supabase.from('factures').select('type, montant_ht, date_facture, chantiers!inner(agence_id)').in('chantiers.agence_id', ids).gte('date_facture', `${annee - 1}-10-01`)),
      q(supabase.from('chantiers').select('id, etape, date_signature, agence_id').in('agence_id', ids).limit(10000)).then((l) => fusionnerChiffres(l, 'chantiers_finances')),
    ]);
    return { lignes, params, fac, ch };
  }, [agencesChoisies.map((a) => a.id).join(','), annee]);

  const t = useMemo(() => {
    if (!data) return null;
    const tableaux = agencesChoisies.map((a) => {
      const p = data.params.find((x) => x.agence_id === a.id) || {};
      return tableauRentabilite(data.lignes.filter((l) => l.agence_id === a.id), p.hypotheses || {}, p.bilan || null);
    });
    return tableaux.length === 1 ? tableaux[0] : consolider(tableaux);
  }, [data, agencesChoisies]);
  const param = !consolide ? data?.params.find((x) => x.agence_id === agence) || null : null;
  const bilan = param?.bilan || null;

  const enregistrer = async (poste, mois, brut) => {
    const n = nombre(brut);
    if (n !== null && !Number.isFinite(n)) return toast('Montant invalide', 'erreur');
    try {
      if (n === null) await q(supabase.from('compte_resultat').delete().eq('agence_id', agence).eq('annee', annee).eq('mois', mois).eq('poste', poste));
      else await q(supabase.from('compte_resultat').upsert({ agence_id: agence, annee, mois, poste, montant: n, updated_at: new Date().toISOString() }, { onConflict: 'agence_id,annee,mois,poste' }));
      recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const majAnnee = async (champs) => {
    try {
      await q(supabase.from('compte_resultat_annee').upsert({ agence_id: agence, annee, taux_marge: param?.taux_marge ?? 46, taux_charges_variables: param?.taux_charges_variables ?? 0, hypotheses: param?.hypotheses || {}, bilan: param?.bilan || null, notes: param?.notes || null, ...champs }, { onConflict: 'agence_id,annee' }));
      toast('Enregistré'); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };

  const titreChoix = consolide ? (choix === 'tout' ? 'Toutes les sociétés' : `${org?.societes.find((s) => s.id === choix.slice(2))?.nom || 'Société'} (toutes agences)`) : agencesChoisies[0]?.nom;
  return (
    <div>
      <EnTete titre="Rentabilité" sousTitre="Hypothèses, suivi mensuel, bilan, seuil de rentabilité et activité commerciale, agence par agence." compact>
        {org && (org.agences.length > 1 || estDirection) && (
          <select value={choix} onChange={(e) => setChoix(e.target.value)} id="cr-agence" aria-label="Société ou agence">
            {org.societes.map((s) => {
              const ag = org.agences.filter((a) => a.societe_id === s.id);
              if (!ag.length) return null;
              return (
                <optgroup key={s.id} label={s.nom.trim()}>
                  {ag.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.nom}</option>)}
                  {estDirection && ag.length > 1 && <option value={`s:${s.id}`}>{s.nom.trim()} : toutes agences</option>}
                </optgroup>
              );
            })}
            {estDirection && org.societes.length > 1 && <option value="tout">Groupe : toutes les sociétés</option>}
          </select>
        )}
        <select value={annee} onChange={(e) => setAnnee(Number(e.target.value))} id="cr-annee" aria-label="Année">{[new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1].map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </EnTete>
      {consolide && <div className="bandeau bandeau-info"><Lock size={16} /> Vue consolidée de {titreChoix} en lecture : pour saisir, choisissez une agence.</div>}
      {!estDirection && <p className="discret" style={{ marginTop: -6 }}>Vous voyez uniquement les chiffres de votre agence.</p>}
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : t && (
        <>
          <Onglets valeur={onglet} onChange={setOnglet} options={[['tableau', 'Tableau de bord'], ['suivi', `Suivi ${annee}`], ...(!consolide ? [['hypotheses', 'Hypothèses']] : []), ['bilan', `Bilan ${annee - 1}`], ['seuil', 'Seuil de rentabilité'], ['activite', 'Activité commerciale']]} />
          {onglet === 'tableau' && <TableauDeBordRenta t={t} annee={annee} data={data} param={param} bilan={bilan} lecture={lecture} onNotes={(notes) => majAnnee({ notes })} />}
          {onglet === 'suivi' && <Suivi t={t} annee={annee} lecture={lecture} enregistrer={enregistrer} />}
          {onglet === 'hypotheses' && !consolide && <Hypotheses t={t} param={param} bilan={bilan} annee={annee} onSave={(h) => majAnnee({ hypotheses: { ...(param?.hypotheses || {}), ...h }, taux_marge: (h.taux_marge ?? t.hyp.taux_marge) * 100 })} />}
          {onglet === 'bilan' && <Bilan bilan={consolide ? null : bilan} t={t} annee={annee - 1} lecture={lecture} onSave={(b) => majAnnee({ bilan: b })} />}
          {onglet === 'seuil' && <Seuil t={t} annee={annee} />}
          {onglet === 'activite' && <Activite data={data} t={t} annee={annee} />}
        </>
      )}
    </div>
  );
}

/* ---------- Tableau de bord ---------- */
function TableauDeBordRenta({ t, annee, data, param, bilan, lecture, onNotes }) {
  const ref = t.reference;
  const carnet = data.ch.filter((c) => c.date_signature && !['prospect', 'devis', 'perdu', 'cloture', 'encaisse'].includes(c.etape)).reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0);
  const caMoyen = t.caPrevuDefaut || (t.aDate.ca && t.moisRealises ? t.aDate.ca / t.moisRealises : 0);
  const lignes = [
    ['Chiffre d’affaires', 'ca'], ['Production', 'production'], ['Marge brute', 'marge'], ['Taux de marge brute', 'tauxMarge', true],
    ['Marge sur coûts variables', 'mcv'], ['Charges de structure', 'totalStructure'], ['Excédent brut d’exploitation (EBE)', 'ebe'],
    ['Résultat d’exploitation', 'rex'], ['Résultat courant avant impôt', 'rcai'], ['Résultat net', 'net'],
  ];
  const [notes, setNotes] = useState(param?.notes || '');
  useEffect(() => setNotes(param?.notes || ''), [param?.notes]);
  const graph = t.mois.map((m) => ({ mois: m.nom.slice(0, 4), ca: Math.round(m.ca), seuil: Math.round(t.seuil.mensuel), cumul: Math.round(m.netCumule ?? 0), prevision: !m.realise }));
  return (
    <div className="pile">
      <div className="kpis">
        <div className="kpi kpi-fort"><span className="kpi-label">CA {annee} projeté</span><span className="kpi-valeur">{euro(t.cumul.ca)}</span><span className="kpi-detail">{t.moisRealises} mois réalisés, {euro(t.aDate.ca)} à date</span></div>
        <div className={`kpi ${t.cumul.net >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">Résultat net projeté</span><span className="kpi-valeur">{euro(t.cumul.net)}</span><span className="kpi-detail">{euro(t.aDate.net)} à date</span></div>
        <div className="kpi"><span className="kpi-label">Seuil de rentabilité</span><span className="kpi-valeur">{euro(t.seuil.annuel)}</span><span className="kpi-detail">{euro(t.seuil.mensuel)} par mois</span></div>
        <div className={`kpi ${t.seuil.margeSecurite >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">Marge de sécurité</span><span className="kpi-valeur">{euro(t.seuil.margeSecurite)}</span><span className="kpi-detail">CA projeté moins le seuil</span></div>
        <div className="kpi"><span className="kpi-label">Carnet de commandes signé</span><span className="kpi-valeur">{euro(carnet)}</span><span className="kpi-detail">{caMoyen ? `${(carnet / caMoyen).toFixed(1).replace('.', ',')} mois de production` : 'dossiers signés non terminés'}</span></div>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Chiffre d’affaires, seuil et résultat cumulé</h2><span className="discret">Barres claires : mois en prévision</span></div>
        <div style={{ width: '100%', height: 280 }}>
          <ResponsiveContainer>
            <ComposedChart data={graph}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="mois" />
              <YAxis tickFormatter={(v) => `${Math.round(v / 1000)} k`} width={50} />
              <Tooltip formatter={(v) => euro(v)} />
              <Legend />
              <Bar dataKey="ca" name="CA du mois" fill="#F2B832" radius={[6, 6, 0, 0]} shape={(p) => <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={5} fill={p.payload.prevision ? '#F9DC94' : '#F2B832'} />} />
              <Line dataKey="seuil" name="Seuil mensuel" stroke="#B4432E" strokeDasharray="6 4" dot={false} />
              <Line dataKey="cumul" name="Résultat net cumulé" stroke="#0F2A3D" strokeWidth={2} dot />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="grille g-principal">
        <div className="table-zone">
          <table>
            <thead><tr><th>Indicateur</th><th className="num">{annee} projeté</th><th className="num">Réalisé à date</th>{ref && <th className="num">Bilan {annee - 1}</th>}{ref && <th className="num">Écart</th>}</tr></thead>
            <tbody>{lignes.map(([l, k, taux]) => (
              <tr key={k} className={['ebe', 'net'].includes(k) ? 'cr-total' : ''}>
                <td>{l}</td>
                <td className={`num ${!taux && t.cumul[k] < 0 ? 'negatif' : ''}`}>{taux ? p100(t.cumul[k]) : euro(t.cumul[k])}</td>
                <td className="num">{taux ? p100(t.aDate[k]) : euro(t.aDate[k])}</td>
                {ref && <td className={`num ${!taux && ref[k] < 0 ? 'negatif' : ''}`}>{taux ? p100(ref[k]) : euro(ref[k])}</td>}
                {ref && <td className={`num ${t.cumul[k] - ref[k] >= 0 ? 'positif' : 'negatif'}`}>{taux ? `${((t.cumul[k] - ref[k]) * 100).toFixed(1).replace('.', ',')} pts` : euro(t.cumul[k] - ref[k])}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="pile">
          <div className="carte">
            <div className="carte-tete"><h2>Point mort et leviers</h2></div>
            <dl className="infos">
              <dt>Marge brute nécessaire à CA constant</dt><dd>{p100(t.seuil.margeNecessaire)}</dd>
              <dt>Gain d’un point de marge brute</dt><dd>{euro(t.seuil.pointDeMarge)}</dd>
              {t.hyp && <><dt>Taux de marge retenu</dt><dd>{p100(t.hyp.taux_marge)}</dd></>}
              {bilan?.n && <><dt>Trésorerie à la clôture</dt><dd>{euro(bilan.n.tresorerie)}</dd><dt>Dette plan de sortie de crise</dt><dd>{euro(bilan.n.dette_plan)}</dd><dt>Capitaux propres</dt><dd className={bilan.n.capitaux_propres < 0 ? 'negatif' : ''}>{euro(bilan.n.capitaux_propres)}</dd></>}
            </dl>
          </div>
          {!lecture && (
            <div className="carte">
              <div className="carte-tete"><h2>À retenir</h2></div>
              <textarea id="cr-notes" rows={7} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Points d’attention de la direction pour cette agence…" />
              {notes !== (param?.notes || '') && <Bouton taille="petit" onClick={() => onNotes(notes)} style={{ marginTop: 8 }}>Enregistrer</Bouton>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Suivi mensuel ---------- */
function Suivi({ t, annee, lecture, enregistrer }) {
  const ref = t.reference;
  const ligne = (libelle, cle, o = {}) => (
    <tr className={o.classe || ''}>
      <th>{libelle}</th>
      {t.mois.map((m) => {
        const v = o.depuis ? o.depuis(m) : m[cle];
        if (o.saisie && !lecture) return <Cellule key={m.m} valeur={o.valeurSaisie ? o.valeurSaisie(m) : v} vide={o.vide ? o.vide(m) : v === null || v === undefined} onSave={(x) => enregistrer(o.saisie, m.m, x)} classe={m.realise ? '' : 'cr-futur'} />;
        return <td key={m.m} className={`num ${o.taux ? '' : v < 0 && o.signe ? 'negatif' : ''} ${m.realise ? '' : 'cr-futur'}`}>{o.taux ? p100(v) : court(v)}</td>;
      })}
      <td className="num cr-cumul">{o.taux ? p100(t.cumul[cle]) : o.depuis && !o.cumul ? '' : court(o.cumul ? o.cumul(t.cumul) : t.cumul[cle])}</td>
      <td className="num">{!o.taux && t.cumul.ca && (o.cumul ? o.cumul(t.cumul) : t.cumul[cle]) !== undefined ? p100((o.cumul ? o.cumul(t.cumul) : t.cumul[cle]) / t.cumul.ca) : ''}</td>
      <td className="num">{o.taux ? p100(t.aDate[cle]) : court(o.cumul ? o.cumul(t.aDate) : t.aDate[cle])}</td>
      {ref && <td className="num">{o.taux ? p100(ref[cle]) : o.ref ? court(o.ref(ref)) : ref[cle] !== undefined ? court(ref[cle]) : ''}</td>}
    </tr>
  );
  return (
    <>
      <p className="discret">Montants HT. Cliquez sur une case pointillée pour saisir. Passez un mois en « Réalisé » une fois clôturé : son CA saisi remplace le prévisionnel. Les charges non saisies reprennent 1/12 du bilan de l’exercice précédent.</p>
      <div className="table-zone cr-table">
        <table>
          <thead><tr><th>Indicateurs</th>{MOIS_NOMS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Cumul {annee}</th><th className="num">% CA</th><th className="num">Réalisé à date</th>{ref && <th className="num">Bilan {annee - 1}</th>}</tr></thead>
          <tbody>
            <tr><th>Statut du mois</th>{t.mois.map((m) => (
              <td key={m.m} className="num">{lecture ? (m.realise ? 'Réalisé' : 'Prévision') : <button className={`statut-mois ${m.realise ? 'realise' : ''}`} onClick={() => enregistrer('realise', m.m, m.realise ? '0' : '1')}>{m.realise ? 'Réalisé' : 'Prévision'}</button>}</td>
            ))}<td /><td /><td />{ref && <td />}</tr>
            <tr className="cr-section"><th colSpan={17}>Chiffre d’affaires</th></tr>
            {ligne('CA réalisé (saisie)', 'caSaisi', { saisie: 'ca', depuis: (m) => m.caSaisi })}
            {ligne('CA prévisionnel (saisie possible)', 'caPrevuSaisi', { saisie: 'ca_prevu', depuis: (m) => (m.realise ? null : m.caPrevuSaisi ?? t.caPrevuDefaut), vide: (m) => m.caPrevuSaisi === null || m.caPrevuSaisi === undefined, valeurSaisie: (m) => m.caPrevuSaisi })}
            {ligne('CA retenu', 'ca', { classe: 'cr-total' })}
            {ligne('Variation des travaux en cours', 'variation', { saisie: 'variation_encours', depuis: (m) => m.production - m.ca, cumul: (c) => c.production - c.ca, ref: (r) => r.variationEncours })}
            {ligne('Production du mois', 'production')}
            <tr className="cr-section"><th colSpan={17}>Marge brute</th></tr>
            {ligne('Achats consommés', 'achats', { saisie: 'achats_reels' })}
            {ligne('Marge brute', 'marge', { classe: 'cr-total' })}
            {ligne('Taux de marge brute', 'tauxMarge', { taux: true })}
            <tr className="cr-section"><th colSpan={17}>Charges variables de chantier</th></tr>
            {ligne('Sous-traitance', 'sousTraitance', { saisie: 'sous_traitance' })}
            {ligne('Transport sur achats, fournitures chantier', 'transport')}
            {ligne('Marge sur coûts variables', 'mcv', { classe: 'cr-total' })}
            {ligne('Taux de marge sur coûts variables', 'tauxMcv', { taux: true })}
            <tr className="cr-section"><th colSpan={17}>Charges de structure</th></tr>
            {STRUCTURE.map(([k, l]) => <Fragment key={k}>{ligne(l, k, { saisie: k, depuis: (m) => m.structure[k], cumul: (c) => c.structure[k], ref: (r) => r.structure[k] })}</Fragment>)}
            {ligne('Total charges de structure', 'totalStructure', { classe: 'cr-total' })}
            {ligne('Autres produits (transferts de charges)', 'autresProduits', { saisie: 'autres_produits' })}
            <tr className="cr-section"><th colSpan={17}>Résultat</th></tr>
            {ligne('Excédent brut d’exploitation (EBE)', 'ebe', { classe: 'cr-total', signe: true })}
            {ligne('Dotations aux amortissements', 'dotations', { saisie: 'dotations' })}
            {ligne('Résultat d’exploitation', 'rex', { classe: 'cr-total', signe: true })}
            {ligne('Intérêts et charges financières', 'interets')}
            {ligne('Résultat courant avant impôt', 'rcai', { classe: 'cr-total', signe: true })}
            {ligne('Résultat exceptionnel', 'exceptionnel', { saisie: 'exceptionnel' })}
            <tr><th>Impôt sur les sociétés (calcul annuel)</th>{t.mois.map((m) => <td key={m.m} />)}<td className="num cr-cumul">{court(t.cumul.impot)}</td><td /><td />{ref && <td className="num">{court(ref.impot)}</td>}</tr>
            {ligne('Résultat net', 'net', { classe: 'cr-total', signe: true })}
            {ligne('Résultat net cumulé', 'netCumule', { depuis: (m) => m.netCumule, signe: true })}
            <tr className="cr-section"><th colSpan={17}>Trésorerie (approche simplifiée)</th></tr>
            {ligne('Capacité d’autofinancement', 'caf')}
            {ligne('Échéance du plan de sortie de crise', 'echeancePlan', { saisie: 'echeance_plan' })}
            {ligne('Autres remboursements, investissements', 'autresRemb', { saisie: 'autres_remboursements' })}
            {ligne('Trésorerie générée', 'tresoGeneree', { signe: true })}
            {ligne('Trésorerie cumulée estimée', 'tresoCumulee', { depuis: (m) => m.tresoCumulee, signe: true })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------- Hypothèses ---------- */
const HYP_CHAMPS = [
  ['taux_marge', 'Taux de marge brute retenu', '%'],
  ['frais_variables', 'Frais variables chantier (transport, fournitures) en % du CA', '%', 'Vide : calculé sur le bilan de l’exercice précédent'],
  ['ca_prevu', 'CA prévisionnel par défaut des mois à venir', '€', 'Vide : moyenne des mois réalisés'],
  ['interets_annuels', 'Intérêts et frais financiers annuels', '€'],
  ['deficit_reportable', 'Déficit fiscal reportable à imputer', '€'],
  ['is_reduit', 'IS taux réduit PME', '%'],
  ['plafond_is', 'Plafond du taux réduit', '€'],
  ['is_normal', 'IS taux normal', '%'],
  ['treso_depart', 'Trésorerie de départ (au 1er janvier)', '€', 'À saisir depuis les relevés bancaires'],
];
function Hypotheses({ t, param, bilan, annee, onSave }) {
  const h = param?.hypotheses || {};
  const [f, setF] = useState({});
  useEffect(() => setF(Object.fromEntries(HYP_CHAMPS.map(([k, , u]) => [k, h[k] === null || h[k] === undefined ? '' : u === '%' ? String(Math.round(h[k] * 10000) / 100).replace('.', ',') : String(h[k]).replace('.', ',')]))), [param]); // eslint-disable-line react-hooks/exhaustive-deps
  const expl = h.explications || {};
  const valider = () => onSave(Object.fromEntries(HYP_CHAMPS.map(([k, , u]) => { const v = nombre(f[k]); return [k, v === null ? null : u === '%' ? v / 100 : v]; })));
  return (
    <div className="grille g-principal">
      <div className="carte">
        <div className="carte-tete"><h2>Hypothèses {annee}</h2></div>
        <div className="formulaire">
          {HYP_CHAMPS.map(([k, l, u, aide]) => (
            <label key={k} className="champ"><span className="champ-label">{l} ({u})</span>
              <input id={`hyp-${k}`} inputMode="decimal" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={k === 'frais_variables' ? p100(t.fraisVariables) : k === 'ca_prevu' ? court(t.caPrevuDefaut) : ''} />
              {aide && <small className="discret">{aide}</small>}
            </label>
          ))}
          <div className="actions-bas"><Bouton onClick={valider}>Enregistrer les hypothèses</Bouton></div>
        </div>
      </div>
      <div className="pile">
        <div className="carte">
          <div className="carte-tete"><h2>Pour mémoire</h2></div>
          <dl className="infos">
            {t.reference && <><dt>Marge brute réelle {annee - 1}</dt><dd>{p100(t.reference.tauxMarge)}</dd></>}
            {bilan?.n1 && <><dt>Marge brute réelle {annee - 2}</dt><dd>{p100(((bilan.n1.ca_facture + bilan.n1.variation_encours) - bilan.n1.achats) / (bilan.n1.ca_facture + bilan.n1.variation_encours))}</dd></>}
            <dt>Frais variables calculés</dt><dd>{p100(t.fraisVariables)}</dd>
            <dt>CA prévisionnel par défaut</dt><dd>{euro(t.caPrevuDefaut)}</dd>
            {bilan?.n && <><dt>Dette du plan de sortie de crise</dt><dd>{euro(bilan.n.dette_plan)}</dd></>}
          </dl>
        </div>
        {Object.keys(expl).length > 0 && (
          <div className="carte">
            <div className="carte-tete"><h2>Explications</h2></div>
            {Object.entries(expl).filter(([, v]) => v).map(([k, v]) => <p key={k} style={{ marginTop: 0 }}><strong>{k}</strong><br /><span className="discret">{v}</span></p>)}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Bilan de l'exercice précédent ---------- */
const BILAN_RESULTAT = ['ca_facture', 'variation_encours', 'achats', 'sous_traitance', 'transport', 'fournitures', 'salaires', 'charges_sociales', 'loyer', 'charges_locaux', 'vehicules', 'location_materiel', 'informatique', 'publicite', 'honoraires', 'deplacements', 'cotisations', 'frais_bancaires', 'impots_taxes', 'autres_charges', 'penalites', 'autres_produits', 'dotations', 'depreciation_clients', 'interets', 'depreciation_cc', 'exceptionnel', 'impot'];
const BILAN_POINTS = ['capitaux_propres', 'dette_plan', 'emprunts', 'dettes_fournisseurs', 'dettes_fiscales', 'acomptes_clients', 'creances_clients', 'travaux_en_cours', 'stock', 'acomptes_fournisseurs', 'comptes_courants', 'tresorerie'];
const LIBELLE_DEFAUT = { ca_facture: 'Chiffre d’affaires facturé', variation_encours: 'Variation des travaux en cours', achats: 'Achats matières consommés', sous_traitance: 'Sous-traitance', transport: 'Transport sur achats', fournitures: 'Fournitures chantier, consommables', salaires: 'Salaires bruts', charges_sociales: 'Charges sociales', loyer: 'Loyer', charges_locaux: 'Charges des locaux', vehicules: 'Véhicules', location_materiel: 'Location matériel', informatique: 'Informatique, logiciels, télécom', publicite: 'Publicité et marketing', honoraires: 'Honoraires', deplacements: 'Déplacements, missions', cotisations: 'Cotisations et redevance réseau', frais_bancaires: 'Frais bancaires', impots_taxes: 'Impôts et taxes', autres_charges: 'Autres charges de gestion', penalites: 'Pénalités et amendes', autres_produits: 'Autres produits (en déduction)', dotations: 'Dotations aux amortissements', depreciation_clients: 'Dépréciation créances clients', interets: 'Intérêts et frais financiers', depreciation_cc: 'Dépréciation comptes courants', exceptionnel: 'Résultat exceptionnel', impot: 'Impôt sur les sociétés', capitaux_propres: 'Capitaux propres', dette_plan: 'Dette plan de sortie de crise', emprunts: 'Emprunts bancaires', dettes_fournisseurs: 'Dettes fournisseurs', dettes_fiscales: 'Dettes fiscales et sociales', acomptes_clients: 'Acomptes clients reçus', creances_clients: 'Créances clients', travaux_en_cours: 'Travaux en cours', stock: 'Stock matières', acomptes_fournisseurs: 'Acomptes versés aux fournisseurs', comptes_courants: 'Comptes courants groupe', tresorerie: 'Trésorerie disponible' };
function Bilan({ bilan, t, annee, lecture, onSave }) {
  const b = bilan || { n: {}, n1: {}, libelles: {}, commentaires: {} };
  const libelle = (k) => b.libelles?.[k] || LIBELLE_DEFAUT[k];
  const maj = (col, k, v) => { const x = nombre(v); onSave({ ...b, annee, [col]: { ...(b[col] || {}), [k]: x ?? 0 } }); };
  const ref = t.reference;
  const table = (cles, titre) => (
    <div className="table-zone" style={{ marginBottom: 14 }}>
      <table>
        <thead><tr><th>{titre}</th><th className="num">{annee}</th><th className="num">{annee - 1}</th><th>Comptes repris, commentaire</th></tr></thead>
        <tbody>{cles.map((k) => (
          <tr key={k}>
            <td>{libelle(k)}</td>
            {['n', 'n1'].map((col) => <Cellule key={col} valeur={b[col]?.[k]} vide={b[col]?.[k] === undefined} lecture={lecture || !bilan} onSave={(v) => maj(col, k, v)} />)}
            <td className="discret" style={{ fontSize: '.84rem' }}>{b.commentaires?.[k] || ''}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
  return (
    <>
      {!bilan && !lecture && <div className="bandeau bandeau-info">Aucun bilan saisi pour cette agence : cliquez sur une case pour commencer (montants de la liasse fiscale, HT).</div>}
      {b.exercice && <p className="discret">{b.exercice}</p>}
      {ref && (
        <div className="kpis">
          <div className="kpi"><span className="kpi-label">Production {annee}</span><span className="kpi-valeur">{euro(ref.production)}</span><span className="kpi-detail">CA {euro(ref.ca)}</span></div>
          <div className="kpi"><span className="kpi-label">Marge brute réelle</span><span className="kpi-valeur">{p100(ref.tauxMarge)}</span><span className="kpi-detail">{euro(ref.marge)}</span></div>
          <div className={`kpi ${ref.ebe >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">EBE</span><span className="kpi-valeur">{euro(ref.ebe)}</span></div>
          <div className={`kpi ${ref.net >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">Résultat net</span><span className="kpi-valeur">{euro(ref.net)}</span></div>
        </div>
      )}
      {table(BILAN_RESULTAT, 'Compte de résultat reclassé')}
      {table(BILAN_POINTS, 'Bilan : points clés')}
    </>
  );
}

/* ---------- Seuil de rentabilité ---------- */
function Seuil({ t, annee }) {
  const s = t.seuil;
  const taux = [0.3, 0.35, 0.4, 0.45, 0.5];
  const cas = [1000000, 1200000, 1300000, 1400000, 1600000, 1800000];
  const echelle = Math.max(1, t.cumul.ca) > 600000 ? cas : cas.map((c) => c / 4);
  return (
    <div className="pile">
      <div className="kpis">
        <div className="kpi kpi-fort"><span className="kpi-label">Seuil de rentabilité annuel</span><span className="kpi-valeur">{euro(s.annuel)}</span><span className="kpi-detail">CA à atteindre pour un résultat à zéro</span></div>
        <div className="kpi"><span className="kpi-label">Seuil mensuel</span><span className="kpi-valeur">{euro(s.mensuel)}</span><span className="kpi-detail">CA moyen à facturer chaque mois</span></div>
        <div className={`kpi ${s.margeSecurite >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">Marge de sécurité</span><span className="kpi-valeur">{euro(s.margeSecurite)}</span><span className="kpi-detail">indice {p100(s.indice)}</span></div>
        <div className="kpi"><span className="kpi-label">Marge brute nécessaire</span><span className="kpi-valeur">{p100(s.margeNecessaire)}</span><span className="kpi-detail">pour l’équilibre à CA constant</span></div>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Détail du calcul {annee}</h2></div>
        <dl className="infos">
          <dt>CA projeté (réalisé + prévu)</dt><dd>{euro(t.cumul.ca)}</dd>
          <dt>Charges fixes annuelles (structure, dotations, frais financiers)</dt><dd>{euro(s.fixes)}</dd>
          <dt>Charges variables en % du CA (achats, sous-traitance, frais)</dt><dd>{p100(s.partVariable)}</dd>
          <dt>Taux de marge sur coûts variables</dt><dd>{p100(s.tauxMcv)}</dd>
          <dt>Chaque point de marge brute en plus rapporte</dt><dd>{euro(s.pointDeMarge)}</dd>
        </dl>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Sensibilité : résultat courant annuel selon la marge et le CA</h2></div>
        <div className="table-zone">
          <table className="sensibilite">
            <thead><tr><th>Marge brute ↓ / CA →</th>{echelle.map((c) => <th key={c} className="num">{euro(c)}</th>)}</tr></thead>
            <tbody>{taux.map((tx) => <tr key={tx}><th>{p100(tx)}</th>{echelle.map((c) => { const v = s.sensibilite(tx, c); return <td key={c} className={`num ${v >= 0 ? 'sens-plus' : 'sens-moins'}`}>{euro(v)}</td>; })}</tr>)}</tbody>
          </table>
        </div>
        <p className="discret">Rouge : perte. Vert : bénéfice. Charges fixes et frais variables de l’année projetée.</p>
      </div>
    </div>
  );
}

/* ---------- Activité commerciale (données de l'application) ---------- */
function Activite({ data, t, annee }) {
  const moisListe = [];
  for (let i = 12; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); moisListe.push(d.toISOString().slice(0, 7)); }
  const lignes = moisListe.map((m) => {
    const fac = data.fac.filter((f) => String(f.date_facture).startsWith(m));
    const signes = data.ch.filter((c) => String(c.date_signature || '').startsWith(m) && c.etape !== 'perdu');
    return { m, acompte: fac.filter((f) => f.type === 'acompte').reduce((s, f) => s + Number(f.montant_ht), 0), solde: fac.filter((f) => f.type !== 'acompte').reduce((s, f) => s + Number(f.montant_ht), 0), nb: signes.length, signe: signes.reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0) };
  });
  const tot = lignes.reduce((a, l) => ({ acompte: a.acompte + l.acompte, solde: a.solde + l.solde, nb: a.nb + l.nb, signe: a.signe + l.signe }), { acompte: 0, solde: 0, nb: 0, signe: 0 });
  const port = (f) => { const l = data.ch.filter(f); return [l.length, l.reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0)]; };
  const signesEnCours = port((c) => c.date_signature && !['prospect', 'devis', 'perdu', 'cloture', 'encaisse'].includes(c.etape));
  const devis = port((c) => c.etape === 'devis');
  const perdus = port((c) => c.etape === 'perdu');
  const caMoyen = t.caPrevuDefaut || 0;
  const nomMois = (m) => new Date(`${m}-01`).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
  return (
    <div className="grille g-principal">
      <div className="table-zone">
        <table>
          <thead><tr><th>Mois</th><th className="num">Factures d’acompte</th><th className="num">Factures de solde</th><th className="num">Total facturé</th><th className="num">Dossiers signés</th><th className="num">Montant signé</th><th className="num">Panier moyen</th></tr></thead>
          <tbody>
            {lignes.map((l) => <tr key={l.m}><td style={{ textTransform: 'capitalize' }}>{nomMois(l.m)}</td><td className="num">{court(l.acompte)}</td><td className="num">{court(l.solde)}</td><td className="num">{court(l.acompte + l.solde)}</td><td className="num">{l.nb}</td><td className="num">{court(l.signe)}</td><td className="num">{l.nb ? court(l.signe / l.nb) : ''}</td></tr>)}
            <tr className="cr-total"><td>Total 13 mois</td><td className="num">{court(tot.acompte)}</td><td className="num">{court(tot.solde)}</td><td className="num">{court(tot.acompte + tot.solde)}</td><td className="num">{tot.nb}</td><td className="num">{court(tot.signe)}</td><td className="num">{tot.nb ? court(tot.signe / tot.nb) : ''}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Portefeuille aujourd’hui</h2></div>
        <dl className="infos">
          <dt>Signés non terminés (carnet)</dt><dd>{signesEnCours[0]} dossiers, {euro(signesEnCours[1])}</dd>
          <dt>Devis en cours</dt><dd>{devis[0]} devis, {euro(devis[1])}</dd>
          <dt>Perdus</dt><dd>{perdus[0]} dossiers, {euro(perdus[1])}</dd>
          {caMoyen > 0 && <><dt>Mois de production couverts</dt><dd>{(signesEnCours[1] / caMoyen).toFixed(1).replace('.', ',')} mois</dd></>}
        </dl>
        <p className="discret">Montants HT, calculés en direct à partir des dossiers et factures de l’application ({annee}).</p>
      </div>
    </div>
  );
}
