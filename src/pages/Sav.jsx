import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Pencil, CalendarPlus, Phone, Navigation, ArrowLeft, Download, Trash2 } from 'lucide-react';
import { supabase, q, COLS_SAV, fusionnerChiffres, parametresDe } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, dateHeureFr, euro, nomComplet, lienGps, lienWaze, isoJour, nombre } from '../lib/format.js';
import { STATUTS_SAV, STATUT_SAV, TYPES_SAV, PRIORITES, SAV_OUVERT } from '../lib/constantes.js';
import { coutSav } from '../lib/calculs.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Vide, Champ, SelectUtilisateur, useToast, useConfirm } from '../components/ui.jsx';
import { SavForm } from '../components/Formulaires.jsx';
import { Commentaires, PiecesJointes, PadSignature, ImageStockee, Historique, televerser } from '../components/Partages.jsx';
import { ListeNonConformites } from '../components/NonConformites.jsx';
import { useActions } from '../components/Actions.jsx';
import { SavStatistiques } from '../components/SavStatistiques.jsx';

/** Date d'intervention positionnée au planning, d'un coup d'œil */
function Intervention({ s }) {
  const e = s.intervention;
  if (!e) {
    if (s.date_intervention) return <Badge ton="neutre">{dateFr(s.date_intervention)}</Badge>;
    return SAV_OUVERT(s.statut) ? <Badge ton="orange">À planifier</Badge> : <span className="discret">—</span>;
  }
  const d = new Date(e.debut);
  const passee = new Date(e.fin).getTime() < Date.now();
  const auj = isoJour() === isoJour(d);
  const txt = `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  return <Badge ton={passee ? 'neutre' : e.statut === 'a_confirmer' ? 'orange' : auj ? 'rouge' : 'vert'} title={passee ? 'Intervention passée' : e.statut === 'a_confirmer' ? 'À confirmer' : 'Intervention prévue'}>{auj && !passee ? `Aujourd’hui ${txt.split(' ').pop()}` : txt}{e.statut === 'a_confirmer' && !passee ? ' ?' : ''}</Badge>;
}

export function SavListe() {
  const nav = useNavigate();
  const actions = useActions();
  const { parId, voitTout, voitChiffres, parAgence, agenceActive } = useAuth();
  const [vue, setVue] = useState('ouverts');
  const [recherche, setRecherche] = useState('');
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [sav0, couts, param, evts] = await Promise.all([
      q(supabase.from('sav').select(COLS_SAV).order('date_declaration', { ascending: false }).limit(3000)),
      voitChiffres ? q(supabase.from('v_sav_couts').select('*')) : Promise.resolve([]),
      voitChiffres ? parametresDe().catch(() => null) : Promise.resolve(null),
      // Interventions positionnées au planning pour chaque SAV
      q(supabase.from('evenements').select('sav_id, debut, fin, statut').not('sav_id', 'is', null).neq('statut', 'annule').order('debut').limit(5000)).catch(() => []),
    ]);
    const parSav = {};
    evts.forEach((e) => { (parSav[e.sav_id] ||= []).push(e); });
    const maintenant = Date.now();
    // La prochaine intervention à venir, sinon la dernière passée
    const intervention = (id) => { const l = parSav[id] || []; return l.find((e) => new Date(e.fin).getTime() >= maintenant) || l[l.length - 1] || null; };
    const sav = voitChiffres ? await fusionnerChiffres(sav0, 'sav_finances') : sav0;
    const c = Object.fromEntries(couts.map((x) => [x.id, x]));
    return sav.map((s) => ({ ...s, intervention: intervention(s.id), heures_total: c[s.id]?.heures_total, cout: coutSav({ ...s, heures_total: c[s.id]?.heures_total }, param?.cout_horaire_defaut || 38) }));
  }, []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const liste = parAgence(data || []).filter((s) => !recherche || `${s.numero} ${s.client_nom} ${s.produit} ${s.fournisseur || ''} ${s.adresse || ''} ${s.reference || ''}`.toLowerCase().includes(recherche.toLowerCase()));
  const groupes = {
    ouverts: liste.filter((s) => SAV_OUVERT(s.statut)),
    urgents: liste.filter((s) => SAV_OUVERT(s.statut) && s.urgence === 'urgente'),
    fournisseur: liste.filter((s) => ['attente_fournisseur', 'piece_commandee'].includes(s.statut)),
    resolus: liste.filter((s) => !SAV_OUVERT(s.statut)),
    tous: liste,
  };

  const stats = useMemo(() => {
    const all = parAgence(data || []);
    const annee = String(new Date().getFullYear()), mois = isoJour().slice(0, 7);
    const resolus = all.filter((s) => s.resolu_le);
    const delai = resolus.length ? resolus.reduce((t, s) => t + (new Date(s.resolu_le) - new Date(s.date_declaration)) / 86400000, 0) / resolus.length : null;
    const somme = (arr) => arr.reduce((t, s) => t + s.cout.resteEntreprise, 0);
    const compter = (cle, lab = (x) => x || 'Non renseigné') => Object.entries(all.reduce((a, s) => ({ ...a, [lab(s[cle])]: (a[lab(s[cle])] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return {
      ouverts: all.filter((s) => SAV_OUVERT(s.statut)).length, urgents: all.filter((s) => SAV_OUVERT(s.statut) && s.urgence === 'urgente').length,
      delai, coutMois: somme(all.filter((s) => s.date_declaration.startsWith(mois))), coutAn: somme(all.filter((s) => s.date_declaration.startsWith(annee))),
      parFournisseur: compter('fournisseur'), parProduit: compter('produit'), causes: compter('type', (t) => TYPES_SAV[t]),
    };
  }, [data, agenceActive]);

  return (
    <div>
      <EnTete titre="SAV et non-conformités" sousTitre="Déclaration en moins d’une minute, suivi complet jusqu’à la clôture.">
        <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('sav.csv', [['N°', 'numero'], ['Date', (s) => dateFr(s.date_declaration)], ['Client', 'client_nom'], ['Produit', 'produit'], ['Fournisseur', 'fournisseur'], ['Urgence', 'urgence'], ['Statut', (s) => STATUT_SAV[s.statut].label], ['Type', (s) => TYPES_SAV[s.type]], ...(voitChiffres ? [['Coût total', (s) => s.cout.total], ['Reste entreprise', (s) => s.cout.resteEntreprise]] : [])], liste)}>Export Excel</Bouton>
        <Bouton icone={Plus} onClick={() => actions.ouvrir('sav')}>Déclarer un SAV</Bouton>
      </EnTete>
      {voitChiffres && (
        <div className="kpis">
          <div className="kpi"><span className="kpi-label">SAV ouverts</span><span className="kpi-valeur">{stats.ouverts}</span></div>
          <div className={`kpi ${stats.urgents ? 'kpi-rouge' : ''}`}><span className="kpi-label">Urgents</span><span className="kpi-valeur">{stats.urgents}</span></div>
          <div className="kpi"><span className="kpi-label">Délai moyen de résolution</span><span className="kpi-valeur">{stats.delai === null ? '—' : `${nombre(stats.delai)} j`}</span></div>
          <div className="kpi"><span className="kpi-label">Coût SAV du mois</span><span className="kpi-valeur">{euro(stats.coutMois)}</span><span className="kpi-detail">Restant à la charge de l’entreprise</span></div>
          <div className="kpi"><span className="kpi-label">Coût depuis janvier</span><span className="kpi-valeur">{euro(stats.coutAn)}</span></div>
          <div className="kpi"><span className="kpi-label">Par fournisseur</span>{stats.parFournisseur.map(([k, v]) => <span key={k} className="kpi-detail">{k} : {v}</span>)}</div>
          <div className="kpi"><span className="kpi-label">Par produit</span>{stats.parProduit.map(([k, v]) => <span key={k} className="kpi-detail">{k} : {v}</span>)}</div>
          <div className="kpi"><span className="kpi-label">Causes fréquentes</span>{stats.causes.map(([k, v]) => <span key={k} className="kpi-detail">{k} : {v}</span>)}</div>
        </div>
      )}
      <div className="filtres"><input className="recherche" id="sav-recherche" placeholder="Rechercher : n°, client, produit, adresse, fournisseur…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></div>
      <Onglets valeur={vue} onChange={setVue} options={[['ouverts', 'Ouverts', groupes.ouverts.length], ['urgents', 'Urgents', groupes.urgents.length], ['fournisseur', 'En attente fournisseur', groupes.fournisseur.length], ['resolus', 'Résolus / clôturés', groupes.resolus.length], ['tous', 'Tous', groupes.tous.length], ['nc', 'Non-conformités chantier'], ...(voitChiffres ? [['stats', 'Statistiques']] : [])]} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {vue === 'nc' ? <ListeNonConformites /> : vue === 'stats' ? (data ? <SavStatistiques savs={parAgence(data)} /> : <Chargement />) : chargement && !data ? <Chargement /> : groupes[vue].length === 0 ? <div className="carte"><Vide titre="Aucun SAV dans cette liste" /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>N°</th><th>Déclaré le</th><th>Client</th><th>Intervention</th><th>Produit</th><th>Urgence</th><th>Statut</th><th>Attribué à</th>{voitChiffres && <th className="num">Coût</th>}</tr></thead>
            <tbody>
              {groupes[vue].map((s) => (
                <tr key={s.id} className="cliquable" onClick={() => nav(`/sav/${s.id}`)}>
                  <td><strong>{s.numero}</strong></td><td>{dateFr(s.date_declaration)}</td><td>{s.client_nom}</td><td style={{ whiteSpace: 'nowrap' }}><Intervention s={s} /></td><td>{s.produit}{s.fournisseur ? ` · ${s.fournisseur}` : ''}</td>
                  <td><Badge ton={PRIORITES[s.urgence].ton}>{PRIORITES[s.urgence].label}</Badge></td><td><Badge ton={STATUT_SAV[s.statut].ton}>{STATUT_SAV[s.statut].label}</Badge></td>
                  <td>{nomComplet(parId[s.assigne_a])}</td>{voitChiffres && <td className="num">{euro(s.cout.resteEntreprise)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SavDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirmer = useConfirm();
  const actions = useActions();
  const { parId, actifs, voitTout, voitChiffres, profil, estDirection } = useAuth();
  const [edition, setEdition] = useState(false);
  const [signer, setSigner] = useState(false);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [s, cout, param, evts, temps, rapports] = await Promise.all([
      q(supabase.from('sav').select(`${COLS_SAV}, chantiers(id, numero, intitule)`).eq('id', id).maybeSingle()).then(async (x) => (x && voitChiffres ? (await fusionnerChiffres([x], 'sav_finances'))[0] : x)),
      voitChiffres ? q(supabase.from('v_sav_couts').select('*').eq('id', id).maybeSingle()) : Promise.resolve(null),
      voitChiffres ? parametresDe().catch(() => null) : Promise.resolve(null),
      q(supabase.from('evenements').select('*').eq('sav_id', id).order('debut')),
      q(supabase.from('temps_chantier').select('*').eq('sav_id', id)),
      q(supabase.from('comptes_rendus').select('*').eq('sav_id', id).order('created_at', { ascending: false })).catch(() => []),
    ]);
    return { s, cout, defaut: param?.cout_horaire_defaut || 38, evts, temps, rapports: rapports || [] };
  }, [id]);
  const [c, setC] = useState(null);
  useEffect(() => { if (data?.s) setC({ heures: data.s.heures, cout_horaire: data.s.cout_horaire ?? '', cout_deplacement: data.s.cout_deplacement, cout_pieces: data.s.cout_pieces, prise_en_charge_fournisseur: data.s.prise_en_charge_fournisseur, montant_facture_client: data.s.montant_facture_client, compte_rendu: data.s.compte_rendu || '', date_intervention: data.s.date_intervention || '', assigne_a: data.s.assigne_a }); }, [data]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const s = data.s;
  if (!s) return <Vide titre="SAV introuvable" texte="Il a peut-être été supprimé, ou vous n’y avez pas accès." action={<Link to="/sav">Retour aux SAV</Link>} />;
  const cout = coutSav({ ...s, ...(c || {}), heures_total: Number(c?.heures) || data.cout?.heures_total }, data.defaut);
  const minutesPointees = data.temps.reduce((t, x) => t + (x.minutes || 0), 0);

  const changerStatut = async (statut) => {
    try { await q(supabase.from('sav').update({ statut }).eq('id', s.id)); toast(`Statut : ${STATUT_SAV[statut].label}`); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const enregistrerCouts = async () => {
    const n = (v) => (v === '' || v === null ? 0 : Number(String(v).replace(',', '.')));
    try {
      const couts = voitChiffres ? { cout_horaire: c.cout_horaire === '' ? null : n(c.cout_horaire), cout_deplacement: n(c.cout_deplacement), cout_pieces: n(c.cout_pieces), prise_en_charge_fournisseur: n(c.prise_en_charge_fournisseur), montant_facture_client: n(c.montant_facture_client) } : {};
      await q(supabase.from('sav').update({ heures: n(c.heures), ...couts, compte_rendu: c.compte_rendu || null, date_intervention: c.date_intervention || null, assigne_a: c.assigne_a || null }).eq('id', s.id));
      toast('Suivi enregistré'); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const signatureFaite = async (fichier) => {
    try {
      const chemin = await televerser(fichier, { entite: 'sav', id: s.id, dossier: 'signature', auteur: profil.id });
      await q(supabase.from('sav').update({ signature_client: chemin }).eq('id', s.id));
      toast('Signature enregistrée'); setSigner(false); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const supprimer = async () => {
    if (!(await confirmer(`Supprimer définitivement le SAV ${s.numero} ? La suppression est tracée.`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('sav').delete().eq('id', s.id)); toast('SAV supprimé'); nav('/sav'); } catch (e) { toast(e.message, 'erreur'); }
  };
  const champ = (k, l) => <Champ label={l}><input id={`sc-${k}`} inputMode="decimal" value={c?.[k] ?? ''} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></Champ>;
  const idx = STATUTS_SAV.findIndex(([k]) => k === s.statut);

  return (
    <div>
      <Link to="/sav" className="discret" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 10 }}><ArrowLeft size={14} /> Tous les SAV</Link>
      <div className="fiche-entete">
        <div>
          <div className="fiche-num">{s.numero} · déclaré le {dateHeureFr(s.date_declaration)} par {nomComplet(parId[s.declare_par])}</div>
          <h1>{s.client_nom} — {s.produit}</h1>
          <div className="ligne-meta" style={{ marginTop: 6 }}>
            <Badge ton={PRIORITES[s.urgence].ton}>{PRIORITES[s.urgence].label}</Badge>
            <Badge ton={STATUT_SAV[s.statut].ton}>{STATUT_SAV[s.statut].label}</Badge>
            <span>{TYPES_SAV[s.type]}</span>
            {s.est_demo && <Badge ton="soleil">Démo</Badge>}
          </div>
        </div>
        <div className="page-actions">
          <Bouton variante="secondaire" icone={CalendarPlus} onClick={() => actions.ouvrir('evenement', { categorie: 'sav', sav_id: s.id, chantier_id: s.chantier_id, titre: `SAV ${s.numero} — ${s.client_nom}`, adresse: s.adresse || '', responsable_id: s.assigne_a || profil.id })}>Programmer l’intervention</Bouton>
          <Bouton variante="secondaire" icone={Pencil} onClick={() => setEdition(true)}>Modifier</Bouton>
          {estDirection && <Bouton variante="fantome" icone={Trash2} onClick={supprimer} aria-label="Supprimer" />}
        </div>
      </div>

      <div className="etapes" role="group" aria-label="Statut du SAV">
        {STATUTS_SAV.map(([k, l], i) => <button key={k} className={`etape ${i < idx ? 'faite' : ''} ${i === idx ? 'courante' : ''}`} onClick={() => changerStatut(k)} title={`Passer à « ${l} »`}>{l}</button>)}
      </div>

      <div className="grille g-principal">
        <div className="pile">
          <div className="carte">
            <div className="carte-tete"><h2>Problème déclaré</h2></div>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{s.description}</p>
            <dl className="infos">
              {s.telephone && <><dt>Téléphone</dt><dd><a href={`tel:${s.telephone.replace(/\s/g, '')}`}><Phone size={13} /> {s.telephone}</a></dd></>}
              {s.adresse && <><dt>Adresse</dt><dd>{s.adresse} · <a href={lienWaze(s.adresse)} target="_blank" rel="noreferrer"><Navigation size={13} /> Waze</a> · <a href={lienGps(s.adresse)} target="_blank" rel="noreferrer">Maps</a></dd></>}
              {s.reference && <><dt>Référence</dt><dd>{s.reference}</dd></>}
              {s.chantiers && <><dt>Chantier</dt><dd><Link to={`/chantiers/${s.chantiers.id}`}>{s.chantiers.numero} — {s.chantiers.intitule}</Link></dd></>}
              {s.fournisseur && <><dt>Fournisseur</dt><dd>{s.fournisseur}</dd></>}
              <dt>Attribué à</dt><dd>{nomComplet(parId[s.assigne_a])}</dd>
              {s.resolu_le && <><dt>Résolu le</dt><dd>{dateHeureFr(s.resolu_le)}</dd></>}
            </dl>
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>Photos (avant / après) et documents</h2></div>
            <PiecesJointes entite="sav" id={s.id} dossiers={['sav', 'photos_avant', 'photos_apres', 'factures', 'autre']} dossierDefaut="sav" />
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>Interventions programmées</h2></div>
            {data.evts.length === 0 ? <p className="discret">Aucune intervention planifiée.</p> : data.evts.map((e) => (
              <div key={e.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{dateFr(e.debut)} · {new Date(e.debut).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div><div className="ligne-meta"><span>{nomComplet(parId[e.responsable_id])}</span></div></div><Badge ton={e.statut === 'termine' ? 'vert' : 'info'}>{e.statut === 'termine' ? 'Terminée' : 'Prévue'}</Badge></div>
            ))}
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>Rapports d’intervention ({data.rapports.length})</h2><Link to="/comptes-rendus">Tous les rapports</Link></div>
            {data.rapports.length === 0 ? <p className="discret">Aucun rapport envoyé par le technicien pour ce SAV.</p> : data.rapports.map((r) => (
              <div key={r.id} style={{ borderBottom: '1px solid var(--ligne, #e5e7eb)', padding: '10px 0' }}>
                <div className="ligne-meta">
                  <strong>{dateFr(r.date_intervention)}</strong>
                  <span>par {nomComplet(parId[r.auteur_id])}</span>
                  {r.heures ? <span>{nombre(Number(r.heures))} h</span> : null}
                  <Badge ton={r.termine ? 'vert' : 'orange'}>{r.termine ? 'Terminé' : 'Pas terminé'}</Badge>
                  <Badge ton={r.statut === 'valide' ? 'vert' : r.statut === 'a_corriger' ? 'rouge' : 'orange'}>{r.statut === 'valide' ? 'Validé' : r.statut === 'a_corriger' ? 'À corriger' : 'À valider'}</Badge>
                </div>
                <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{r.travaux_realises}</p>
                {r.reste_a_faire && <p style={{ margin: '4px 0 0' }}><strong>Reste à faire :</strong> {r.reste_a_faire}</p>}
                {r.materiel_manquant && <p style={{ margin: '4px 0 0' }}><Badge ton="orange">Matériel manquant</Badge> {r.materiel_manquant}</p>}
              </div>
            ))}
          </div>
          <div className="carte"><div className="carte-tete"><h2>Commentaires</h2></div><Commentaires entite="sav" id={s.id} /></div>
          {estDirection && <div className="carte"><div className="carte-tete"><h2>Historique complet</h2></div><Historique table="sav" id={s.id} /></div>}
        </div>

        <div className="pile">
          <div className="carte">
            <div className="carte-tete"><h2>{voitChiffres ? 'Intervention et coût réel' : 'Intervention'}</h2></div>
            {c && (
              <div className="formulaire">
                {voitTout && <Champ label="Attribué à" large><SelectUtilisateur id="sc-assigne" equipe={actifs} value={c.assigne_a} onChange={(v) => setC({ ...c, assigne_a: v })} /></Champ>}
                <Champ label="Date d’intervention"><input id="sc-date" type="date" value={c.date_intervention} onChange={(e) => setC({ ...c, date_intervention: e.target.value })} /></Champ>
                {champ('heures', 'Heures passées')}
                {voitChiffres && <>
                {champ('cout_horaire', `Coût horaire (défaut ${data.defaut} €)`)}
                {champ('cout_deplacement', 'Déplacement €')}
                {champ('cout_pieces', 'Pièces remplacées €')}
                {champ('prise_en_charge_fournisseur', 'Pris en charge fournisseur €')}
                {champ('montant_facture_client', 'Facturé au client €')}
                </>}
                <Champ label="Compte rendu" large><textarea id="sc-cr" rows={3} value={c.compte_rendu} onChange={(e) => setC({ ...c, compte_rendu: e.target.value })} /></Champ>
                <div className="actions-bas"><Bouton onClick={enregistrerCouts}>Enregistrer</Bouton></div>
              </div>
            )}
            {minutesPointees > 0 && <p className="discret">Temps chronométré sur ce SAV : {nombre(minutesPointees / 60)} h (utilisé si « Heures passées » est vide).</p>}
            {voitChiffres && <dl className="infos" style={{ marginTop: 12 }}>
              <dt>Main-d’œuvre</dt><dd className="num">{euro(cout.mainOeuvre, true)} ({nombre(cout.heures)} h)</dd>
              <dt>Coût total</dt><dd className="num"><strong>{euro(cout.total, true)}</strong></dd>
              <dt>Reste pour l’entreprise</dt><dd className="num"><strong style={{ color: cout.resteEntreprise > 0 ? 'var(--rouge)' : 'var(--vert)' }}>{euro(cout.resteEntreprise, true)}</strong></dd>
            </dl>}
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>Signature du client</h2></div>
            {s.signature_client ? <ImageStockee chemin={s.signature_client} alt="Signature du client" /> : signer ? <PadSignature onValider={signatureFaite} /> : <Bouton variante="secondaire" onClick={() => setSigner(true)}>Faire signer le client</Bouton>}
          </div>
          {SAV_OUVERT(s.statut) && <Bouton className="btn-xl btn-valider" onClick={() => changerStatut('resolu')}>Marquer comme résolu</Bouton>}
          {s.statut === 'resolu' && voitTout && <Bouton className="btn-xl" onClick={() => changerStatut('cloture')}>Clôturer le dossier</Bouton>}
        </div>
      </div>
      {edition && <Modal titre={`Modifier ${s.numero}`} onClose={() => setEdition(false)}><SavForm sav={s} onFini={() => { setEdition(false); recharger(); }} /></Modal>}
    </div>
  );
}
