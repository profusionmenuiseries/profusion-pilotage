import { useEffect, useMemo, useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine } from 'recharts';
import { Plus, Pencil, Trash2, Download, ChevronDown, ChevronRight } from 'lucide-react';
import { supabase, q, parametresDe, majReglages } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { tresoreriePrevisionnelle, chargesFixesMensuelles, joursSecurite } from '../lib/calculs.js';
import { euro, dateFr, isoJour } from '../lib/format.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Champ, Vide, useToast, useConfirm } from '../components/ui.jsx';

const CAT_CHARGES = { salaires: 'Salaires chargés', loyer: 'Loyer', vehicules: 'Véhicules', assurances: 'Assurances', publicite: 'Publicité', telecom: 'Télécommunications', logiciels: 'Logiciels et abonnements', energie: 'Énergie', emprunt_capital: 'Emprunt — capital', emprunt_interets: 'Emprunt — intérêts', comptable: 'Expert-comptable', autres: 'Autres frais généraux' };
const CAT_MVT = { tva: 'TVA', emprunt: 'Emprunt', investissement: 'Investissement', apport: 'Apport', subvention: 'Subvention', impots: 'Impôts', autre: 'Autre' };
const nombreSaisi = (v) => (v === '' || v === null || v === undefined ? 0 : Number(String(v).replace(',', '.')));

export default function Tresorerie() {
  const { estDirection, parAgence, agenceActive, nomAgence } = useAuth();
  const toast = useToast();
  const [onglet, setOnglet] = useState('previsionnel');
  const [ouverte, setOuverte] = useState(null);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [p, factures, encaissements, commandes, charges, mouvements, chantiers] = await Promise.all([
      parametresDe(agenceActive || null),
      q(supabase.from('factures').select('id, numero, montant_ttc, date_facture, date_echeance, chantier_id')),
      q(supabase.from('encaissements').select('facture_id, montant_ttc')),
      q(supabase.from('commandes').select('*, fournisseurs(nom)')),
      q(supabase.from('charges').select('*').order('categorie')),
      q(supabase.from('mouvements_tresorerie').select('*').order('date_prevue')),
      q(supabase.from('chantiers').select('id, numero, agence_id, clients(nom)')),
    ]);
    const ch = Object.fromEntries(chantiers.map((c) => [c.id, c]));
    return { p, factures: factures.map((f) => ({ ...f, agence_id: ch[f.chantier_id]?.agence_id, libelle: ch[f.chantier_id] ? `${ch[f.chantier_id].clients?.nom || ''}` : '' })), encaissements, commandes: commandes.map((c) => ({ ...c, fournisseur_nom: c.fournisseurs?.nom })), charges, mouvements };
  }, []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const [solde, setSolde] = useState('');
  useEffect(() => { if (data) setSolde(data.p.tresorerie_disponible ?? ''); }, [data]);

  const vueData = useMemo(() => data && ({ ...data, factures: parAgence(data.factures), commandes: parAgence(data.commandes), charges: parAgence(data.charges), mouvements: parAgence(data.mouvements) }), [data, agenceActive]); // eslint-disable-line
  const semaines = useMemo(() => vueData && tresoreriePrevisionnelle({ soldeDepart: agenceActive ? 0 : nombreSaisi(solde), ...vueData }), [vueData, solde, agenceActive]);
  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;

  const encParF = {}; data.encaissements.forEach((e) => { encParF[e.facture_id] = (encParF[e.facture_id] || 0) + Number(e.montant_ttc); });
  const creances = vueData.factures.reduce((s, f) => s + Math.max(0, Number(f.montant_ttc) - (encParF[f.id] || 0)), 0);
  const dettes = vueData.commandes.filter((c) => !c.payee && c.statut !== 'a_passer').reduce((s, c) => s + Number(c.montant_ht) * (1 + Number(c.taux_tva) / 100), 0);
  const plusBas = semaines.reduce((m, s) => (s.solde < m.solde ? s : m), semaines[0]);
  const enregistrerSolde = async () => {
    try { await majReglages((await parametresDe(agenceActive || null)).agence_id, { tresorerie_disponible: solde === '' ? null : nombreSaisi(solde), tresorerie_date: isoJour() }); toast('Solde bancaire mis à jour'); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };

  return (
    <div>
      <EnTete titre="Trésorerie" sousTitre="Prévisionnel sur 13 semaines : factures à encaisser, fournisseurs à payer, charges récurrentes et mouvements ponctuels (TVA, emprunts…).">
        <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('tresorerie-13-semaines.csv', [['Semaine du', (s) => dateFr(s.debut)], ['Encaissements', 'entrees'], ['Décaissements', 'sorties'], ['Variation', 'variation'], ['Solde fin de semaine', 'solde']], semaines)}>Export Excel</Bouton>
      </EnTete>
      {agenceActive && <div className="bandeau bandeau-info">Vue de l’agence {nomAgence(agenceActive)} : seuls ses flux sont affichés (factures de ses chantiers, ses commandes, ses charges). Le solde bancaire est commun à l’entreprise : choisissez « Toutes les agences » pour le prévisionnel complet.</div>}
      <div className="kpis">
        <div className="kpi kpi-fort">
          <span className="kpi-label">Solde bancaire de départ</span>
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            <input id="tr-solde" inputMode="decimal" value={solde} onChange={(e) => setSolde(e.target.value)} disabled={!estDirection} style={{ fontSize: '1.2rem', fontWeight: 600 }} placeholder="Montant" />
            {estDirection && <Bouton variante="soleil" onClick={enregistrerSolde}>OK</Bouton>}
          </div>
          <span className="kpi-detail">{data.p.tresorerie_date ? `Saisi le ${dateFr(data.p.tresorerie_date)}` : 'À saisir depuis votre relevé bancaire'}</span>
        </div>
        {(() => { const js = joursSecurite({ solde: solde === '' ? null : nombreSaisi(solde), charges: vueData.charges, commandes: vueData.commandes }); return (
          <div className={`kpi ${js.jours !== null && js.jours < 30 ? 'kpi-rouge' : ''}`}><span className="kpi-label">Jours de sécurité</span><span className="kpi-valeur">{js.jours === null ? '—' : `${js.jours} j`}</span><span className="kpi-detail">{js.solde === null ? 'Saisissez le solde bancaire' : js.sortiesMois ? `sorties habituelles ${euro(js.sortiesMois)} / mois (charges fixes + achats moyens)` : 'Ajoutez vos charges récurrentes pour le calcul'}</span></div>
        ); })()}
        <div className={`kpi ${plusBas.solde < 0 ? 'kpi-rouge' : ''}`}><span className="kpi-label">Point le plus bas</span><span className="kpi-valeur">{euro(plusBas.solde)}</span><span className="kpi-detail">semaine du {dateFr(plusBas.debut)}</span></div>
        <div className="kpi"><span className="kpi-label">Solde à 13 semaines</span><span className="kpi-valeur">{euro(semaines[semaines.length - 1].solde)}</span></div>
        <div className="kpi"><span className="kpi-label">Créances clients</span><span className="kpi-valeur">{euro(creances)}</span><span className="kpi-detail">factures non réglées, TTC</span></div>
        <div className="kpi"><span className="kpi-label">Dettes fournisseurs</span><span className="kpi-valeur">{euro(dettes)}</span><span className="kpi-detail">commandes non payées, TTC</span></div>
        <div className="kpi"><span className="kpi-label">Charges fixes mensuelles</span><span className="kpi-valeur">{euro(chargesFixesMensuelles(vueData.charges))}</span><span className="kpi-detail">hors capital d’emprunt</span></div>
      </div>
      <Onglets valeur={onglet} onChange={setOnglet} options={[['previsionnel', 'Prévisionnel 13 semaines'], ['charges', 'Charges récurrentes', data.charges.length], ['mouvements', 'Mouvements ponctuels', data.mouvements.filter((m) => !m.realise).length]]} />
      {onglet === 'previsionnel' && (
        <div className="pile">
          <div className="carte">
            <div style={{ height: 280 }}>
              <ResponsiveContainer>
                <ComposedChart data={semaines.map((s) => ({ ...s, nom: dateFr(s.debut).slice(0, 5), sortiesNeg: -s.sorties }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#EFEFEB" vertical={false} />
                  <XAxis dataKey="nom" tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `${Math.round(v / 1000)} k€`} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} width={54} />
                  <Tooltip formatter={(v) => euro(Math.abs(v))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine y={0} stroke="#C23B3B" strokeDasharray="4 3" />
                  <Bar dataKey="entrees" name="Encaissements" fill="#2E8A57" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="sortiesNeg" name="Décaissements" fill="#A3A7AC" radius={[0, 0, 3, 3]} />
                  <Line dataKey="solde" name="Solde fin de semaine" stroke="#1F2226" strokeWidth={2.5} dot={{ r: 3, fill: '#F2B832', stroke: '#1F2226' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="table-zone">
            <table>
              <thead><tr><th>Semaine</th><th className="num">Encaissements</th><th className="num">Décaissements</th><th className="num">Variation</th><th className="num">Solde fin de semaine</th></tr></thead>
              <tbody>
                {semaines.map((s, i) => (
                  <FragmentSemaine key={s.debut} s={s} ouverte={ouverte === i} onClic={() => setOuverte(ouverte === i ? null : i)} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="discret">Les factures échues non réglées sont placées en semaine 1. Les commandes fournisseurs sont décaissées à leur échéance de paiement (délai du fournisseur). Pensez à saisir la TVA à reverser, les remboursements d’emprunt et les investissements dans « Mouvements ponctuels » ou « Charges récurrentes » : ces flux de trésorerie sont distincts des charges comptables.</p>
        </div>
      )}
      {onglet === 'charges' && <Charges data={data.charges} peutModifier={estDirection} recharger={recharger} />}
      {onglet === 'mouvements' && <Mouvements data={data.mouvements} recharger={recharger} />}
    </div>
  );
}

function FragmentSemaine({ s, ouverte, onClic }) {
  return (
    <>
      <tr className="cliquable" onClick={onClic}>
        <td>{ouverte ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {dateFr(s.debut)} → {dateFr(s.fin)}</td>
        <td className="num" style={{ color: 'var(--vert)' }}>{s.entrees ? `+ ${euro(s.entrees)}` : '—'}</td>
        <td className="num">{s.sorties ? `− ${euro(s.sorties)}` : '—'}</td>
        <td className="num">{euro(s.variation)}</td>
        <td className="num"><strong style={{ color: s.solde < 0 ? 'var(--rouge)' : undefined }}>{euro(s.solde)}</strong></td>
      </tr>
      {ouverte && s.lignes.sort((a, b) => a.date.localeCompare(b.date)).map((l, i) => (
        <tr key={i} style={{ background: '#FAFAF8' }}>
          <td style={{ paddingLeft: 32 }}>{dateFr(l.date)} · {l.libelle} {l.enRetard && <Badge ton="rouge">échu</Badge>}</td>
          <td className="num">{l.sens === 'entree' ? euro(l.montant, true) : ''}</td><td className="num">{l.sens === 'sortie' ? euro(l.montant, true) : ''}</td><td /><td />
        </tr>
      ))}
      {ouverte && s.lignes.length === 0 && <tr><td colSpan={5} className="discret" style={{ paddingLeft: 32 }}>Aucun mouvement prévu cette semaine.</td></tr>}
    </>
  );
}

function Charges({ data, peutModifier, recharger }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [edition, setEdition] = useState(null);
  const supprimer = async (c) => {
    if (!(await confirmer(`Supprimer la charge « ${c.libelle} » ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('charges').delete().eq('id', c.id)); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="pile">
      {peutModifier && <div className="page-actions"><Bouton icone={Plus} onClick={() => setEdition({})}>Ajouter une charge</Bouton></div>}
      {data.length === 0 ? <div className="carte"><Vide titre="Aucune charge récurrente" texte="Saisissez une fois vos charges (loyer, salaires, véhicules, assurances, logiciels, emprunts…) : elles sont reprises automatiquement chaque mois dans la trésorerie et le tableau de bord." /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Libellé</th><th>Catégorie</th><th className="num">Montant</th><th>Fréquence</th><th>Prélèvement</th><th>Charge comptable</th><th /></tr></thead>
            <tbody>{data.map((c) => (
              <tr key={c.id} style={c.actif ? null : { opacity: .5 }}>
                <td><strong>{c.libelle}</strong></td><td>{CAT_CHARGES[c.categorie]}</td><td className="num">{euro(c.montant, true)}</td><td>{c.frequence}</td><td>le {c.jour_prelevement}</td>
                <td>{c.charge_comptable ? 'Oui' : <Badge>Trésorerie seule</Badge>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{peutModifier && <><Bouton taille="petit" variante="fantome" icone={Pencil} onClick={() => setEdition(c)} aria-label="Modifier" /><Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(c)} aria-label="Supprimer" /></>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {edition && <Modal titre={edition.id ? 'Modifier la charge' : 'Nouvelle charge récurrente'} onClose={() => setEdition(null)}><ChargeForm charge={edition.id ? edition : null} onFini={() => { setEdition(null); recharger(); window.dispatchEvent(new Event('lms:maj')); }} /></Modal>}
    </div>
  );
}

function ChargeForm({ charge, onFini }) {
  const toast = useToast();
  const { agences } = useAuth();
  const [f, setF] = useState(() => ({ libelle: '', categorie: 'loyer', montant: '', frequence: 'mensuelle', jour_prelevement: 5, mois_depart: 1, date_debut: '', date_fin: '', charge_comptable: true, actif: true, ...(charge || {}) }));
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF((x) => ({ ...x, [k]: v, ...(k === 'categorie' ? { charge_comptable: v !== 'emprunt_capital' } : {}) }));
  };
  const valider = async (e) => {
    e.preventDefault();
    const ligne = { libelle: f.libelle.trim(), categorie: f.categorie, montant: nombreSaisi(f.montant), frequence: f.frequence, jour_prelevement: Number(f.jour_prelevement) || 5, mois_depart: Number(f.mois_depart) || 1, date_debut: f.date_debut || null, date_fin: f.date_fin || null, charge_comptable: !!f.charge_comptable, actif: !!f.actif, agence_id: f.agence_id || null };
    try {
      if (charge?.id) await q(supabase.from('charges').update(ligne).eq('id', charge.id)); else await q(supabase.from('charges').insert(ligne));
      toast('Charge enregistrée'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Libellé *" large><input id="chg-lib" value={f.libelle} onChange={set('libelle')} required placeholder="Ex. : Loyer dépôt Fréjus" /></Champ>
      <Champ label="Catégorie"><select id="chg-cat" value={f.categorie} onChange={set('categorie')}>{Object.entries(CAT_CHARGES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Montant (€)" aide="Montant réellement décaissé à chaque échéance."><input id="chg-mt" inputMode="decimal" value={f.montant} onChange={set('montant')} required /></Champ>
      <Champ label="Fréquence"><select id="chg-freq" value={f.frequence} onChange={set('frequence')}><option value="mensuelle">Mensuelle</option><option value="trimestrielle">Trimestrielle</option><option value="annuelle">Annuelle</option></select></Champ>
      <Champ label="Jour de prélèvement"><input id="chg-jour" type="number" min={1} max={28} value={f.jour_prelevement} onChange={set('jour_prelevement')} /></Champ>
      {f.frequence !== 'mensuelle' && <Champ label="Premier mois concerné"><select id="chg-mois" value={f.mois_depart} onChange={set('mois_depart')}>{['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'].map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></Champ>}
      <Champ label="Début (facultatif)"><input id="chg-deb" type="date" value={f.date_debut || ''} onChange={set('date_debut')} /></Champ>
      <Champ label="Fin (facultatif)"><input id="chg-fin" type="date" value={f.date_fin || ''} onChange={set('date_fin')} /></Champ>
      {agences.length > 1 && <Champ label="Agence"><select id="chg-agence" value={f.agence_id || ''} onChange={set('agence_id')}><option value="">Commune à l’entreprise</option>{agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></Champ>}
      <label className="champ" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="chg-compta" checked={!!f.charge_comptable} onChange={set('charge_comptable')} /> Charge comptable (décocher pour un remboursement de capital)</label>
      <label className="champ" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="chg-actif" checked={!!f.actif} onChange={set('actif')} /> Active</label>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}

function Mouvements({ data, recharger }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [edition, setEdition] = useState(null);
  const basculer = async (m) => { try { await q(supabase.from('mouvements_tresorerie').update({ realise: !m.realise }).eq('id', m.id)); recharger(); } catch (e) { toast(e.message, 'erreur'); } };
  const supprimer = async (m) => {
    if (!(await confirmer(`Supprimer « ${m.libelle} » ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('mouvements_tresorerie').delete().eq('id', m.id)); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="pile">
      <div className="page-actions"><Bouton icone={Plus} onClick={() => setEdition({})}>Ajouter un mouvement</Bouton></div>
      {data.length === 0 ? <div className="carte"><Vide titre="Aucun mouvement ponctuel" texte="TVA à reverser, échéance d’impôt, achat de véhicule, apport, subvention…" /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Date prévue</th><th>Libellé</th><th>Catégorie</th><th className="num">Montant</th><th>État</th><th /></tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.id} style={m.realise ? { opacity: .55 } : null}>
                <td>{dateFr(m.date_prevue)}</td><td><strong>{m.libelle}</strong></td><td>{CAT_MVT[m.categorie]}</td>
                <td className="num" style={{ color: m.sens === 'entree' ? 'var(--vert)' : undefined }}>{m.sens === 'entree' ? '+' : '−'} {euro(m.montant, true)}</td>
                <td><button className="lien" onClick={() => basculer(m)}>{m.realise ? 'Réalisé' : 'Prévu'}</button></td>
                <td style={{ whiteSpace: 'nowrap' }}><Bouton taille="petit" variante="fantome" icone={Pencil} onClick={() => setEdition(m)} aria-label="Modifier" /><Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(m)} aria-label="Supprimer" /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {edition && <Modal titre={edition.id ? 'Modifier le mouvement' : 'Nouveau mouvement'} onClose={() => setEdition(null)}><MouvementForm m={edition.id ? edition : null} onFini={() => { setEdition(null); recharger(); }} /></Modal>}
    </div>
  );
}

function MouvementForm({ m, onFini }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ libelle: '', sens: 'sortie', montant: '', date_prevue: isoJour(), categorie: 'tva', ...(m || {}) }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault();
    const ligne = { libelle: f.libelle.trim(), sens: f.sens, montant: Math.abs(nombreSaisi(f.montant)), date_prevue: f.date_prevue, categorie: f.categorie };
    try { if (m?.id) await q(supabase.from('mouvements_tresorerie').update(ligne).eq('id', m.id)); else await q(supabase.from('mouvements_tresorerie').insert(ligne)); toast('Mouvement enregistré'); onFini(); }
    catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Libellé *" large><input id="mv-lib" value={f.libelle} onChange={set('libelle')} required placeholder="Ex. : TVA de septembre" /></Champ>
      <Champ label="Sens"><select id="mv-sens" value={f.sens} onChange={set('sens')}><option value="sortie">Décaissement</option><option value="entree">Encaissement</option></select></Champ>
      <Champ label="Catégorie"><select id="mv-cat" value={f.categorie} onChange={set('categorie')}>{Object.entries(CAT_MVT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Montant (€)"><input id="mv-mt" inputMode="decimal" value={f.montant} onChange={set('montant')} required /></Champ>
      <Champ label="Date prévue"><input id="mv-date" type="date" value={f.date_prevue} onChange={set('date_prevue')} required /></Champ>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}
