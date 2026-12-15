import { useCartesRepliables } from '../lib/cartesRepliables.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Pencil, ArrowLeft, Phone, Navigation, CalendarPlus, Download, Wrench, PackageX, Flag, Receipt, Wallet, Trash2, XCircle, FileDown, BellRing, ArrowRight, Merge, Archive, ArchiveRestore, MessageSquareText, AlertOctagon } from 'lucide-react';
import { prochaineAction, retard } from '../lib/workflow.js';
import { supabase, q, COLS_CHANTIER, fusionnerChiffres, appelerFonction } from '../lib/supabase.js';
import { SuiviDevis } from '../components/Relation.jsx';
import { useAuth } from '../lib/auth.jsx';
import { nomEntreprise } from '../lib/marque.js';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, euro, pct, nombre, nomComplet, lienGps, lienWaze, heureFr, isoJour } from '../lib/format.js';
import { ETAPES, ETAPE_LABEL, etapeAffichee, FAMILLES, VISUEL_FAMILLE, CHECKLIST_AVANT, CHECKLIST_APRES, STATUT_SAV, STATUTS_TACHE, faitCommercial } from '../lib/constantes.js';
import { rentabilite, reglementsRhRetenus, cleReglement } from '../lib/calculs.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Vide, Champ, useToast, useConfirm, Avatar, Onglets } from '../components/ui.jsx';
import Chronologie from '../components/Chronologie.jsx';
import TableDossiers, { BarreVues, useVuesDossiers } from '../components/TableDossiers.jsx';
import { ChantierForm, FactureForm, EncaissementForm, signalerMaj } from '../components/Formulaires.jsx';
import { Commentaires, PiecesJointes, Historique, PadSignature, ImageStockee, televerser } from '../components/Partages.jsx';
import { useActions } from '../components/Actions.jsx';
import { Chrono } from '../components/Chrono.jsx';
import { CommandesChantier } from './Achats.jsx';
import { BlocJalons, BlocEspaceClient } from '../components/Relation.jsx';
import { RapportsChantier } from './ComptesRendus.jsx';
import { BlocMetre } from './Metre.jsx';
import { Vignette, Progression, PremiersPas } from '../components/Visuels.jsx';
import { BlocDevis, BlocPv, BlocRevelhome, BlocPaiementTerrain, BlocFinTravaux } from '../components/Dossier.jsx';
import { BlocNonConformites, NonConformiteForm, useNonConformites, ncOuverte } from '../components/NonConformites.jsx';

export function ChantiersListe() {
  const nav = useNavigate();
  const { estTerrain, actifs, parId, voitFinances, parAgence, multiAgences, nomAgence, profil } = useAuth();
  const [recherche, setRecherche] = useState('');
  const [etape, setEtape] = useState('actifs');
  const [com, setCom] = useState('');
  const REGLAGES_DEFAUT = { colonnes: ['dossier', 'etape', 'ville', 'commercial', 'pose', 'suivi', 'pv'], tri: null, sens: 'asc', grouper: false };
  const [reglages, setReglages] = useState(() => { try { return { ...REGLAGES_DEFAUT, ...JSON.parse(localStorage.getItem('lms-table-dossiers') || '{}') }; } catch { return REGLAGES_DEFAUT; } });
  const changerReglages = (r) => { setReglages(r); try { localStorage.setItem('lms-table-dossiers', JSON.stringify(r)); } catch { /* */ } };
  const [vues, setVues] = useVuesDossiers();
  const [vue, setVue] = useState('actifs');
  const PREDEF = [['actifs', 'Dossiers actifs'], ['mes', 'Mes dossiers'], ['poses', 'Poses à venir'], ['retard', 'En retard'], ['tous', 'Tous'], ['archives', 'Archivés']];
  const choisirVue = (k) => {
    setVue(k);
    const perso = vues.find((v) => v.id === k);
    if (perso) { setRecherche(perso.recherche || ''); setEtape(perso.etape || 'actifs'); setCom(perso.com || ''); if (perso.reglages) changerReglages(perso.reglages); return; }
    setRecherche(''); setCom('');
    setEtape(k === 'archives' ? 'archives' : k === 'tous' ? 'tous' : 'actifs');
    if (k === 'poses') changerReglages({ ...reglages, tri: 'pose', sens: 'asc' });
  };
  const [creation, setCreation] = useState(false);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    if (estTerrain) return (await q(supabase.from('chantiers_terrain').select('*').order('date_pose_prevue', { ascending: true }))).map((c) => ({ ...c, clientNom: [c.client_prenom, c.client_nom].filter(Boolean).join(' ') }));
    let d = await q(supabase.from('chantiers').select(`${COLS_CHANTIER}, clients(nom, prenom, telephone)`).order('created_at', { ascending: false }).limit(5000));
    if (voitFinances) d = await fusionnerChiffres(d, 'chantiers_finances');
    return d.map((c) => ({ ...c, clientNom: [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(' ') }));
  }, [estTerrain, voitFinances]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const liste = parAgence(data || []).filter((c) => (etape === 'archives' ? !!c.archive_le : !c.archive_le) && (etape === 'tous' || etape === 'archives' || (etape === 'actifs' ? !['cloture', 'perdu', 'encaisse'].includes(c.etape) : etapeAffichee(c.etape) === etape)) && (!com || c.commercial_id === com)
    && (vue !== 'mes' || c.commercial_id === profil?.id || c.responsable_id === profil?.id)
    && (vue !== 'poses' || (c.date_pose_prevue && c.date_pose_prevue >= isoJour()))
    && (vue !== 'retard' || retard(c).enRetard)
    && (!recherche || `${c.numero} ${c.intitule} ${c.clientNom} ${c.adresse || ''} ${c.ville || ''}`.toLowerCase().includes(recherche.toLowerCase())));
  const compte = (k) => (data || []).filter((c) => !c.archive_le && etapeAffichee(c.etape) === k).length;
  const nbArchives = (data || []).filter((c) => c.archive_le).length;
  return (
    <div>
      <EnTete titre={estTerrain ? 'Mes chantiers' : 'Chantiers et affaires'} sousTitre={`${liste.length} dossier${liste.length > 1 ? 's' : ''}, du devis en cours à la fin de chantier.`}>
        {voitFinances && <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('chantiers.csv', [['N°', 'numero'], ['Client', 'clientNom'], ['Intitulé', 'intitule'], ['Famille', (c) => FAMILLES[c.famille_produit]], ['Étape', (c) => ETAPE_LABEL[c.etape]], ['Commercial', (c) => nomComplet(parId[c.commercial_id])], ['Date devis', (c) => dateFr(c.date_devis)], ['Date signature', (c) => dateFr(c.date_signature)], ['PV HT', (c) => Number(c.prix_vente_ht)]], liste)}>Export</Bouton>}
        {!estTerrain && <Bouton variante="secondaire" icone={FileDown} onClick={() => nav('/import-devis')}>Déposer un devis</Bouton>}
        {!estTerrain && <Bouton icone={Plus} onClick={() => setCreation(true)}>Nouveau dossier</Bouton>}
      </EnTete>
      {!estTerrain && <BarreVues vues={vues} vue={vue} predefinies={PREDEF} onChoisir={choisirVue}
        onEnregistrer={(nom) => { const v = { id: 'v' + Date.now(), nom, recherche, etape, com, reglages }; setVues([...vues, v]); setVue(v.id); }}
        onSupprimer={(id) => { setVues(vues.filter((v) => v.id !== id)); if (vue === id) choisirVue('actifs'); }} />}
      <div className="filtres">
        <input className="recherche" id="ch-recherche" placeholder="Rechercher : client, n°, adresse, référence…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <select id="ch-filtre-etape" value={etape} onChange={(e) => setEtape(e.target.value)} aria-label="Étape">
          <option value="actifs">Dossiers actifs</option><option value="tous">Tous</option>
          {[...ETAPES, ['perdu', 'Devis perdu']].map(([k, l]) => <option key={k} value={k}>{l} ({compte(k)})</option>)}
          <option value="archives">Dossiers archivés ({nbArchives})</option>
        </select>
        {!estTerrain && <select id="ch-filtre-com" value={com} onChange={(e) => setCom(e.target.value)} aria-label="Commercial"><option value="">Tous les commerciaux</option>{actifs.filter(faitCommercial).map((u) => <option key={u.id} value={u.id}>{nomComplet(u)}</option>)}</select>}
      </div>
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : liste.length === 0 ? ((data || []).length === 0 && !estTerrain ? <PremiersPas /> : <div className="carte"><Vide titre="Aucun dossier ici" texte={estTerrain ? 'Les chantiers qui vous sont confiés apparaîtront ici.' : 'Aucun dossier ne correspond à ces filtres.'} /></div>) : (
        !estTerrain ? <TableDossiers liste={liste} voitFinances={voitFinances} multiAgences={multiAgences} nomAgence={nomAgence} reglages={reglages} onReglages={changerReglages} /> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Dossier</th><th>Ville</th><th>Avancement</th>{!estTerrain && <th>Commercial</th>}<th>Pose prévue</th>{!estTerrain && <th>Suivi client</th>}{voitFinances && !estTerrain && <th className="num">PV HT</th>}</tr></thead>
            <tbody>{liste.map((c) => (
              <tr key={c.id} className="cliquable" onClick={() => nav(`/chantiers/${c.id}`)}>
                <td><div className="cellule-dossier"><Vignette famille={c.famille_produit} /><div><strong>{c.clientNom || 'Client'}</strong><span>{c.intitule}</span><span className="discret">{c.numero}{c.est_demo ? ' (démo)' : ''}</span></div></div></td>
                <td>{c.ville || '—'}{multiAgences && c.agence_id && <div className="discret">{nomAgence(c.agence_id)}</div>}</td>
                <td><Progression etape={c.etape} /></td>
                {!estTerrain && <td>{c.commercial_id ? <span className="avec-avatar"><Avatar p={parId[c.commercial_id]} taille={24} />{nomComplet(parId[c.commercial_id])}</span> : '—'}</td>}<td>{dateFr(c.date_pose_prevue)}</td>
                {!estTerrain && <td><SuiviDevis c={c} compact /></td>}
                {voitFinances && !estTerrain && <td className="num">{euro(c.prix_vente_ht)}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        )
      )}
      {creation && <Modal titre="Nouveau devis / chantier" onClose={() => setCreation(false)} large><ChantierForm onFini={(id) => { setCreation(false); if (id) nav(`/chantiers/${id}`); }} /></Modal>}
    </div>
  );
}

export function ChantierDetail() {
  const { id } = useParams();
  const { estTerrain, voitChiffres } = useAuth();
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const c = estTerrain ? null : await q(supabase.from('chantiers').select(`${COLS_CHANTIER}, clients(*)`).eq('id', id).maybeSingle());
    if (c) {
      const [r, f] = voitChiffres ? await Promise.all([q(supabase.from('v_rentabilite').select('*').eq('id', id).maybeSingle()), q(supabase.from('chantiers_finances').select('*').eq('id', id).maybeSingle())]) : [null, null];
      return { mode: 'complet', c: { ...c, ...(f || {}), ...(r || {}), etape: c.etape } };
    }
    const t = await q(supabase.from('chantiers_terrain').select('*').eq('id', id).maybeSingle());
    return { mode: 'terrain', c: t };
  }, [id, estTerrain, voitChiffres]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  if (!data.c) return <Vide titre="Chantier introuvable" texte="Ce chantier n’existe pas ou ne vous est pas attribué." action={<Link to="/chantiers">Retour</Link>} />;
  return data.mode === 'complet' ? <FicheComplete c={data.c} recharger={recharger} /> : <FicheTerrain c={data.c} recharger={recharger} />;
}

/* ---------- Blocs communs ---------- */
function BlocTerrain({ c, recharger }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [av, setAv] = useState(c.checklist_avant || {});
  const [ap, setAp] = useState(c.checklist_apres || {});
  const [reserves, setReserves] = useState(c.reserves || '');
  const [signer, setSigner] = useState(false);
  useEffect(() => { setAv(c.checklist_avant || {}); setAp(c.checklist_apres || {}); setReserves(c.reserves || ''); }, [c]);
  const maj = async (params, msg) => {
    try { await q(supabase.rpc('terrain_maj_chantier', { p_id: c.id, ...params })); if (msg) toast(msg); signalerMaj(); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const coche = (liste, set, cle, champ) => (k) => { const n = { ...liste, [k]: !liste[k] }; set(n); maj({ [champ]: n }); };
  const signature = async (f) => {
    try { const chemin = await televerser(f, { entite: 'chantier', id: c.id, dossier: 'signature', auteur: profil.id }); await maj({ p_signature: chemin }, 'Signature du client enregistrée'); setSigner(false); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const fini = ['reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape);
  const [ncs] = useNonConformites(c.id);
  const ncBloquantes = ncs.filter((n) => ncOuverte(n) && n.bloquant);
  return (
    <>
      <div className="carte">
        <div className="carte-tete"><h2>Checklist avant pose</h2><span className="discret">{Object.values(av).filter(Boolean).length}/{CHECKLIST_AVANT.length}</span></div>
        <div className="check-liste">{CHECKLIST_AVANT.map(([k, l]) => <label key={k}><input type="checkbox" checked={!!av[k]} onChange={() => coche(av, setAv, k, 'p_checklist_avant')(k)} id={`av-${k}`} />{l}</label>)}</div>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Checklist après pose</h2><span className="discret">{Object.values(ap).filter(Boolean).length}/{CHECKLIST_APRES.length}</span></div>
        <div className="check-liste">{CHECKLIST_APRES.map(([k, l]) => <label key={k}><input type="checkbox" checked={!!ap[k]} onChange={() => coche(ap, setAp, k, 'p_checklist_apres')(k)} id={`ap-${k}`} />{l}</label>)}</div>
        <Champ label="Réserves éventuelles"><textarea id="ch-reserves" rows={2} value={reserves} onChange={(e) => setReserves(e.target.value)} onBlur={() => reserves !== (c.reserves || '') && maj({ p_reserves: reserves }, 'Réserves enregistrées')} placeholder="Aucune réserve" /></Champ>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Signature du client</h2></div>
        {c.signature_client ? <ImageStockee chemin={c.signature_client} alt="Signature du client" /> : signer ? <PadSignature onValider={signature} /> : <Bouton variante="secondaire" onClick={() => setSigner(true)}>Faire signer le client</Bouton>}
      </div>
      {!fini && ['devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose'].includes(c.etape) && (ncBloquantes.length
        ? <div className="bandeau bandeau-alerte"><AlertOctagon size={18} /> Fin de chantier en attente : non-conformité {ncBloquantes.map((n) => n.numero).join(', ')} à régler d’abord.</div>
        : <Bouton className="btn-xl btn-valider" icone={Flag} onClick={() => maj({ p_reserves: reserves, p_fin: true }, 'Fin de chantier déclarée — la direction est prévenue')}>Déclarer la fin de chantier</Bouton>
      )}
      {fini && <div className="bandeau bandeau-info"><Flag size={18} /> Chantier réceptionné.</div>}
    </>
  );
}

function ActionsTerrain({ c, clientNom }) {
  const actions = useActions();
  const [nc, setNc] = useState(false);
  return (
    <div className="boutons-terrain">
      {false && <Bouton variante="danger" icone={AlertOctagon} onClick={() => setNc(true)}>Non-conformité</Bouton>}
      {nc && <Modal titre={`Non-conformité — ${clientNom || c.numero}`} onClose={() => setNc(false)}><NonConformiteForm chantier={c} onFini={() => setNc(false)} /></Modal>}
      <Bouton variante="secondaire" icone={PackageX} onClick={() => actions.ouvrir('tache', { titre: `Pièce manquante — ${c.numero} : `, categorie: 'commande', priorite: 'haute', chantier_id: c.id })}>Pièce manquante</Bouton>
      <Bouton variante="secondaire" icone={Wrench} onClick={() => actions.ouvrir('sav', { chantier_id: c.id, client_id: c.client_id, client_nom: clientNom, reference: c.numero, adresse: [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ') })}>Déclarer un problème</Bouton>
    </div>
  );
}

function ListesLiees({ c }) {
  const { parId } = useAuth();
  const { data } = useDonnees(async () => {
    const [evts, taches, sav] = await Promise.all([
      q(supabase.from('evenements').select('*').eq('chantier_id', c.id).order('debut')),
      q(supabase.from('taches').select('*').eq('chantier_id', c.id).order('echeance')),
      q(supabase.from('sav').select('id, numero, produit, statut').eq('chantier_id', c.id)),
    ]);
    return { evts, taches, sav };
  }, [c.id]);
  if (!data) return null;
  return (
    <div className="carte">
      <div className="carte-tete"><h2>Planning, tâches et SAV liés</h2></div>
      {data.evts.map((e) => <div key={e.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{dateFr(e.debut)} {heureFr(e.debut)} · {e.titre}</div><div className="ligne-meta"><span>{[e.responsable_id, ...(e.equipe || [])].map((u) => nomComplet(parId[u])).join(', ')}</span></div></div><Badge ton={e.statut === 'termine' ? 'vert' : 'info'}>{e.statut === 'termine' ? 'Terminé' : 'Prévu'}</Badge></div>)}
      {data.taches.map((t) => <Link key={t.id} to={`/taches/${t.id}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{t.titre}</div><div className="ligne-meta"><span>{nomComplet(parId[t.responsable_id])}</span><span>{dateFr(t.echeance)}</span></div></div><Badge ton={STATUTS_TACHE[t.statut].ton}>{STATUTS_TACHE[t.statut].label}</Badge></Link>)}
      {data.sav.map((s) => <Link key={s.id} to={`/sav/${s.id}`} className="ligne"><Wrench size={16} /><div className="ligne-corps"><div className="ligne-titre">{s.numero} · {s.produit}</div></div><Badge ton={STATUT_SAV[s.statut].ton}>{STATUT_SAV[s.statut].label}</Badge></Link>)}
      {!data.evts.length && !data.taches.length && !data.sav.length && <p className="discret">Rien de lié pour l’instant.</p>}
    </div>
  );
}

/* ---------- Fiche terrain (poseur / métreur) ---------- */
function FicheTerrain({ c, recharger }) {
  const clientNom = [c.client_civilite, c.client_prenom, c.client_nom].filter(Boolean).join(' ');
  // En fin de chantier, ce qu'il faut faire avant de partir passe en premier : faire régler, PV, attestation
  const finChantier = ['pose', 'reception', 'facturation', 'encaisse'].includes(c.etape);
  const blocsFin = (
    <>
      <BlocPaiementTerrain c={c} telephone={c.client_telephone} recharger={recharger} />
      <BlocPv c={c} recharger={recharger} />
      <BlocFinTravaux c={c} nomClient={clientNom} recharger={recharger} />
    </>
  );
  const adresse = [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ');
  return (
    <div>
      <Link to="/chantiers" className="discret" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 10 }}><ArrowLeft size={14} /> Mes chantiers</Link>
      <div className="fiche-entete"><div><div className="fiche-num">{c.numero} · {FAMILLES[c.famille_produit]}</div><h1>{clientNom} — {c.intitule}</h1><div className="ligne-meta" style={{ marginTop: 6 }}><Badge ton="soleil">{ETAPE_LABEL[c.etape]}</Badge>{c.date_pose_prevue && <span>Pose prévue le {dateFr(c.date_pose_prevue)}</span>}</div></div></div>
      <div className="grille g2">
        <div className="pile">
          <div className="carte">
            <div className="boutons-terrain" style={{ marginBottom: 12 }}>
              {adresse && <a className="btn btn-primaire" href={lienWaze(adresse)} target="_blank" rel="noreferrer"><Navigation size={16} /> Waze</a>}
              {adresse && <a className="btn btn-secondaire" href={lienGps(adresse)} target="_blank" rel="noreferrer">Maps</a>}
              {c.client_telephone && <a className="btn btn-secondaire" href={`tel:${c.client_telephone.replace(/\s/g, '')}`}><Phone size={16} /> Appeler</a>}
            </div>
            <dl className="infos">
              <dt>Adresse</dt><dd>{adresse || '—'}</dd>
              {c.client_telephone && <><dt>Téléphone</dt><dd>{c.client_telephone}</dd></>}
              <dt>Heures prévues</dt><dd>{nombre(c.heures_prevues)} h</dd>
              {c.materiel && <><dt>Matériel</dt><dd>{c.materiel}</dd></>}
            </dl>
            {c.instructions && <div className="bandeau bandeau-alerte" style={{ marginTop: 12 }}><strong>Consignes :</strong> <span style={{ whiteSpace: 'pre-wrap' }}>{c.instructions}</span></div>}
            {c.description && <p style={{ whiteSpace: 'pre-wrap' }}>{c.description}</p>}
          </div>
          <BlocNonConformites c={c} toujours />
          <BlocMetre chantierId={c.id} etape={c.etape} titre="Métré : les cotes du chantier" ouvertParDefaut />
          {finChantier && blocsFin}
          <div className="carte"><div className="carte-tete"><h2>Chronomètre d’intervention</h2></div><Chrono chantierId={c.id} /></div>
          <div className="carte"><div className="carte-tete"><h2>Photos et documents</h2></div><PiecesJointes entite="chantier" id={c.id} dossiers={['photos_avant', 'photos_apres', 'photos', 'plans', 'pv_reception']} dossierDefaut="photos_avant" /></div>
          <div className="carte"><div className="carte-tete"><h2>Commentaires</h2></div><Commentaires entite="chantier" id={c.id} /></div>
        </div>
        <div className="pile">
          {!finChantier && blocsFin}
          <BlocJalons chantier={c} />
          <ListesLiees c={c} />
        </div>
      </div>
    </div>
  );
}

/* ---------- Fiche complète (direction, administration, commercial) ---------- */
function FicheComplete({ c, recharger }) {
  const nav = useNavigate();
  const toast = useToast();
  const confirmer = useConfirm();
  const actions = useActions();
  const { parId, voitChiffres, estDirection, estReseau, profil } = useAuth();
  const [edition, setEdition] = useState(false);
  const [fusion, setFusion] = useState(false);
  const [facture, setFacture] = useState(null);
  const [reglement, setReglement] = useState(null);
  const [perte, setPerte] = useState(false);
  const [motif, setMotif] = useState('');
  const [ncsDossier] = useNonConformites(c.id);
  const [onglet, setOnglet] = useState(() => { try { return sessionStorage.getItem('lms-onglet-dossier') || 'activite'; } catch { return 'activite'; } });
  const [fichiersArc, setFichiersArc] = useState(null);
  const zoneOnglet = useRef(null);
  useCartesRepliables(zoneOnglet, onglet);
  const zoneCote = useRef(null);
  useCartesRepliables(zoneCote, 'cote');
  const choisirOnglet = (k) => { setOnglet(k); try { sessionStorage.setItem('lms-onglet-dossier', k); } catch { /* */ } };
  const bandeauRef = useRef();
  const [collant, setCollant] = useState(false);
  const [sms, setSms] = useState(false);
  useEffect(() => {
    const el = bandeauRef.current; if (!el || !('IntersectionObserver' in window)) return undefined;
    const o = new IntersectionObserver(([e]) => setCollant(!e.isIntersecting), { rootMargin: '-70px 0px 0px 0px' });
    o.observe(el); return () => o.disconnect();
  }, []);
  const { data: fin, recharger: rechFin } = useDonnees(async () => {
    if (!voitChiffres) return [];
    const f = await q(supabase.from('factures').select('*, encaissements(*)').eq('chantier_id', c.id).order('date_facture'));
    return f;
  }, [c.id]);
  useEffect(() => { const f = () => rechFin(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [rechFin]);
  const r = rentabilite(c);
  const client = c.clients;
  const clientNom = [client?.civilite, client?.prenom, client?.nom].filter(Boolean).join(' ');
  const adresse = [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ');
  const idx = ETAPES.findIndex(([k]) => k === etapeAffichee(c.etape));

  const changerEtape = async (etape, extra = {}) => {
    try {
      await q(supabase.from('chantiers').update({ etape, ...extra }).eq('id', c.id));
      toast(`Étape : ${ETAPE_LABEL[etape]}`); signalerMaj(); recharger();
      if (etape === 'devis_signe' && c.etape !== 'devis_signe') toast('Devis signé : pensez à programmer le métrage.');
    } catch (e) { toast(e.message, 'erreur'); }
  };
  // Chantier terminé : le dossier est archivé (il sort du suivi et des listes, reste consultable dans « Dossiers archivés »)
  const archiver = async (oui) => {
    if (oui && !(await confirmer(`Archiver le dossier ${c.numero} ? Il sortira du suivi et des listes, et restera consultable dans « Dossiers archivés ».`, { libelle: 'Archiver' }))) return;
    try {
      await q(supabase.from('chantiers').update(oui ? { archive_le: new Date().toISOString(), archive_par: profil?.id || null, ...(['reception', 'facturation', 'encaisse', 'pose'].includes(c.etape) ? { etape: 'cloture' } : {}) } : { archive_le: null, archive_par: null }).eq('id', c.id));
      toast(oui ? 'Dossier archivé' : 'Dossier sorti des archives'); signalerMaj(); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const supprimer = async () => {
    if (!(await confirmer(`Supprimer le dossier ${c.numero} avec ses factures, son planning et son temps ? Cette action est tracée et irréversible.`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('chantiers').delete().eq('id', c.id)); toast('Dossier supprimé'); nav('/chantiers'); } catch (e) { toast(e.message, 'erreur'); }
  };
  const supprimerFacture = async (f) => {
    if (!(await confirmer(`Supprimer la facture ${f.numero || ''} et ses règlements ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('factures').delete().eq('id', f.id)); toast('Facture supprimée'); signalerMaj(); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const relancerFacture = async (f) => {
    try { const r = await appelerFonction('relances', { action: 'relancer', facture_id: f.id }); toast(r.ok ? 'Relance envoyée au client par e-mail' : `Relance non envoyée : ${r.raison}`, r.ok ? 'ok' : 'erreur'); rechFin(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const totalFacture = (fin || []).reduce((s, f) => s + Number(f.montant_ht), 0);
  const totalEnc = (fin || []).reduce((s, f) => s + (f.encaissements || []).reduce((t, e) => t + Number(e.montant_ttc), 0), 0);
  const tonNiveau = { vert: 'vert', orange: 'orange', rouge: 'rouge', neutre: 'neutre' }[r.niveau];

  return (
    <div>
      <div className={`db-collant ${collant ? 'visible' : ''}`} aria-hidden={!collant}>
        <strong className="dbc-nom">{clientNom || 'Client'}</strong>
        <span className="dbc-ref">{c.numero}</span>
        <Badge ton={c.etape === 'perdu' ? 'neutre' : 'soleil'}>{ETAPE_LABEL[c.etape]}</Badge>
        {voitChiffres && Number(c.prix_vente_ht) > 0 && <span className="dbc-montant">{euro(c.prix_vente_ht)} HT</span>}
        {prochaineAction(c) && <span className="dbc-action">{prochaineAction(c)}</span>}
        <span className="dbc-actions">
          {client?.telephone && <a className="btn btn-secondaire btn-petit" href={`tel:${client.telephone.replace(/\s/g, '')}`} tabIndex={collant ? 0 : -1}><Phone size={15} /> Appeler</a>}
          {client?.telephone && <Bouton taille="petit" variante="secondaire" icone={MessageSquareText} tabIndex={collant ? 0 : -1} onClick={() => setSms(true)}>SMS</Bouton>}
          <Bouton taille="petit" icone={CalendarPlus} tabIndex={collant ? 0 : -1} onClick={() => actions.ouvrir('evenement', { chantier_id: c.id, titre: `${clientNom} — ${c.intitule}`, adresse, categorie: ['devis_signe'].includes(c.etape) ? 'metrage' : 'pose' })}>Planifier</Bouton>
        </span>
      </div>
      <section className="dossier-bandeau" ref={bandeauRef}>
        <img className="db-photo" src={VISUEL_FAMILLE(c.famille_produit)} alt="" />
        <div className="db-haut">
          <button className="db-retour" onClick={() => (window.history.length > 1 ? window.history.back() : nav('/suivi'))}><ArrowLeft size={16} /> Retour</button>
          <div className="db-actions">
            <Bouton variante="secondaire" icone={CalendarPlus} onClick={() => actions.ouvrir('evenement', { chantier_id: c.id, titre: `${clientNom} — ${c.intitule}`, adresse, categorie: ['devis_signe'].includes(c.etape) ? 'metrage' : 'pose' })}>Planifier</Bouton>
            <Bouton variante="secondaire" icone={Pencil} onClick={() => setEdition(true)}>Modifier</Bouton>
            {voitChiffres && <Bouton variante="secondaire" icone={Merge} onClick={() => setFusion(true)} title="Réunir avec un autre dossier du même client">Fusionner</Bouton>}
            {c.archive_le ? <Bouton variante="secondaire" icone={ArchiveRestore} onClick={() => archiver(false)}>Désarchiver</Bouton>
              : ['pose', 'reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape) && <Bouton variante="secondaire" icone={Archive} onClick={() => archiver(true)} title="Chantier terminé : ranger le dossier dans les archives">Archiver</Bouton>}
            {estDirection && <Bouton variante="secondaire" icone={Trash2} onClick={supprimer} aria-label="Supprimer le dossier" />}
          </div>
        </div>
        <div className="db-texte">
          <p className="db-ref">{FAMILLES[c.famille_produit] || 'Dossier'}, n° {c.numero}{c.commercial_id ? `, suivi par ${nomComplet(parId[c.commercial_id])}` : ''}</p>
          <h1><Link to={`/clients/${c.client_id}`}>{clientNom || 'Client'}</Link></h1>
          <p className="db-intitule">{c.intitule}{c.ville ? `, ${c.ville}` : ''}</p>
          <div className="db-badges">
            {voitChiffres && Number(c.prix_vente_ht) > 0 && <span className="db-montant">{euro(c.prix_vente_ht)} <small>HT</small></span>}
            {c.etape === 'perdu' && <Badge>Devis perdu</Badge>}
            {retard(c).enRetard && <Badge ton="rouge">{retard(c).jours} j dans cette étape</Badge>}
            {ncsDossier.some(ncOuverte) && <Badge ton="rouge"><AlertOctagon size={12} /> Non conforme ({ncsDossier.filter(ncOuverte).length})</Badge>}
            {c.est_demo && <Badge>Démo</Badge>}
            {c.archive_le && <Badge>Archivé le {dateFr(c.archive_le)}</Badge>}
          </div>
        </div>
        {prochaineAction(c) && (
          <div className="db-afaire">
            <span className="db-afaire-point" aria-hidden="true" />
            <span className="db-afaire-texte"><small>Prochaine étape</small>{prochaineAction(c)}</span>
            {['prospect', 'devis'].includes(c.etape) && <>
              <button className="db-lien" onClick={() => setPerte(true)}>Devis perdu</button>
              <Bouton variante="soleil" taille="petit" onClick={() => changerEtape('devis_signe')}>Le client a accepté</Bouton>
            </>}
          </div>
        )}
        <ol className="db-etapes" aria-label="Étapes du dossier">
          {ETAPES.map(([k, l], i) => (
            <li key={k} className={`${idx >= 0 && i < idx ? 'faite' : ''} ${i === idx ? 'courante' : ''}`}>
              <button onClick={() => changerEtape(k)} title={`Passer à « ${l} »`} aria-current={i === idx ? 'step' : undefined}><span className="db-point" /><span className="db-nom">{l}</span></button>
            </li>
          ))}
        </ol>
      </section>

      {c.etape === 'perdu' && <div className="bandeau bandeau-alerte">Devis perdu{c.motif_perte ? ` — motif : ${c.motif_perte}` : ''}. <button className="lien" onClick={() => changerEtape('devis', { motif_perte: null })}>Rouvrir le devis</button></div>}

      <div className="grille g-principal">
        <div className="pile">
          <Onglets valeur={onglet} onChange={choisirOnglet} options={[['activite', 'Activité'], ...(voitChiffres ? [['argent', 'Argent']] : []), ['chantier', 'Chantier'], ['documents', 'Documents'], ...(estReseau ? [['historique', 'Modifications']] : [])]} />
          <div className="pile" ref={zoneOnglet} key={onglet}>
          {onglet === 'activite' && voitChiffres && (
            <div className="carte rentab-rapide">
              <div className="rr-chiffres">
                <span className="rr-titre">Rentabilité</span>
                <strong style={{ color: `var(--${tonNiveau === 'neutre' ? 'texte' : tonNiveau})` }}>{euro(r.marge)}</strong>
                <span className="discret">{r.definitif ? 'marge définitive' : 'marge estimée'}, {pct(r.tauxPv)}</span>
                <button className="db-lien" onClick={() => choisirOnglet('argent')}>Détail</button>
              </div>
              <label className="depot-facture depot-mini">
                <input type="file" multiple accept="application/pdf,.pdf" onChange={(e) => { const x = [...(e.target.files || [])]; e.target.value = ''; if (x.length) { setFichiersArc(x); choisirOnglet('argent'); } }} />
                <strong>Déposer la confirmation de commande (ARC) en PDF</strong>
                <span>le prix d’achat réel remplace l’estimation</span>
              </label>
            </div>
          )}
          {onglet === 'activite' && <BlocNonConformites c={c} />}
          {onglet === 'activite' && <div className="carte carte-chrono"><div className="carte-tete"><h2>Activité du dossier</h2></div><Chronologie c={c} /></div>}
          {onglet === 'argent' && voitChiffres && <>
          {voitChiffres && (
          <div className="carte">
            <div className="carte-tete"><h2>Rentabilité du chantier</h2><Badge ton={tonNiveau}>{{ vert: 'Bonne rentabilité', orange: 'Vigilance', rouge: 'Rentabilité insuffisante', neutre: 'À compléter' }[r.niveau]}</Badge></div>
            {(() => {
              const est = <span className="badge-estime" style={{ fontSize: 11, fontWeight: 600, color: '#8a5a00', background: '#fff3dc', borderRadius: 6, padding: '1px 6px', marginLeft: 6 }}>estimé</span>;
              const autres = Number(c.livraison_ht) + Number(c.consommables_ht) + Number(c.deplacements_ht) + Number(c.autres_couts_ht);
              return (
                <>
                  <div className="table-zone">
                    <table>
                      <thead><tr><th>Poste (HT)</th><th className="num">Montant</th></tr></thead>
                      <tbody>
                        <tr><td><strong>Prix de vente HT</strong></td><td className="num"><strong>{euro(c.prix_vente_ht, true)}</strong></td></tr>
                        <tr><td>Achats fournisseurs {r.lignes.achatsConnus ? <span className="discret">({c.nb_commandes || 1} ARC / commande{c.nb_commandes > 1 ? 's' : ''})</span> : est}</td><td className="num">{euro(r.lignes.achats, true)}</td></tr>
                        {Number(c.sous_traitance_ht) > 0 && <tr><td>Sous-traitance</td><td className="num">{euro(c.sous_traitance_ht, true)}</td></tr>}
                        {autres > 0 && <tr><td>Livraison, consommables, déplacements, autres</td><td className="num">{euro(autres, true)}</td></tr>}
                        <tr><td>Main-d’œuvre de pose <span className="discret">({r.lignes.moConnue ? `${nombre(c.heures_reelles)} h ${c.heures_saisies_manuellement ? 'saisies' : 'pointées'}` : `${nombre(c.heures_prevues)} h prévues${Number(c.heures_reelles) > 0 ? `, ${nombre(c.heures_reelles)} h pointées à ce jour` : ''}`})</span>{!r.lignes.moConnue && est}</td><td className="num">{euro(r.lignes.mo, true)}</td></tr>
                        {Number(c.cout_sav) > 0 && <tr><td>SAV rattachés <span className="discret">({c.nb_sav})</span></td><td className="num">{euro(c.cout_sav, true)}</td></tr>}
                        <tr><td><strong>Coût de revient</strong></td><td className="num"><strong>{euro(r.cout, true)}</strong></td></tr>
                        <tr><td><strong>{r.definitif ? 'Marge définitive' : 'Marge estimée'}</strong></td><td className="num"><strong style={{ color: `var(--${tonNiveau === 'neutre' ? 'texte' : tonNiveau})` }}>{euro(r.marge, true)}</strong></td></tr>
                        <tr><td>Taux de marge (marge ÷ prix de vente)</td><td className="num">{pct(r.tauxPv)}</td></tr>
                        <tr><td>Taux de marge sur coût (marge ÷ coût de revient)</td><td className="num">{pct(r.tauxCout)}</td></tr>
                        {Number(c.quote_part_frais_generaux) > 0 && <tr><td>Contribution au résultat (après {pct(c.quote_part_frais_generaux)} de frais généraux)</td><td className="num">{euro(r.contribution, true)}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  {r.alertes.map((x) => <div key={x} className="bandeau bandeau-alerte" style={{ marginTop: 8 }}>{x}</div>)}
                  <p className="discret">{r.definitif ? 'Tous les postes sont réels : achats repris des ARC, heures pointées par les poseurs.' : 'Les postes marqués « estimé » sont remplacés par le réel au fil du chantier : prix d’achat dès le dépôt de l’ARC, heures dès la fin de pose.'}</p>
                </>
              );
            })()}
          </div>
          )}

          {voitChiffres && <PaiementsRecus c={c} encaisseFactures={totalEnc} />}
          {voitChiffres && <CommandesChantier chantier={c} fichiersArc={fichiersArc} onArcPris={() => setFichiersArc(null)} />}
          {voitChiffres && (
            <div className="carte">
              <div className="carte-tete"><h2>Factures ProDevis et règlements</h2><Bouton taille="petit" icone={Receipt} onClick={() => setFacture({})}>Importer une facture</Bouton></div>
              <label className="depot-facture" style={{ marginBottom: 12 }}>
                <input type="file" accept="application/pdf,.pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setFacture({ fichier: f }); }} />
                <strong>Déposez ici le PDF de la facture faite dans ProDevis</strong>
                <span>N°, date, montant et TVA sont lus automatiquement, le PDF est rangé dans les documents du dossier.</span>
              </label>
              {(fin || []).length === 0 ? <p className="discret">Aucune facture importée pour l’instant.</p> : (
                <div className="table-zone"><table>
                  <thead><tr><th>Facture</th><th>Date</th><th>Échéance</th><th className="num">HT</th><th className="num">TTC</th><th className="num">Réglé</th><th /></tr></thead>
                  <tbody>{fin.map((f) => {
                    const regle = (f.encaissements || []).reduce((t, e) => t + Number(e.montant_ttc), 0);
                    const reste = Number(f.montant_ttc) - regle;
                    return (
                      <tr key={f.id}>
                        <td>{f.numero || '—'} <Badge>{f.type}</Badge></td><td>{dateFr(f.date_facture)}</td>
                        <td>{f.date_echeance && reste > 0.01 && f.date_echeance < isoJour() ? <Badge ton="rouge">{dateFr(f.date_echeance)}</Badge> : dateFr(f.date_echeance)}</td>
                        <td className="num">{euro(f.montant_ht, true)}</td><td className="num">{euro(f.montant_ttc, true)}</td>
                        <td className="num">{euro(regle, true)}{reste > 0.01 && <div className="discret">reste {euro(reste, true)}</div>}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{reste > 0.01 && <Bouton taille="petit" variante="secondaire" icone={Wallet} onClick={() => setReglement({ f, reste: Math.round(reste * 100) / 100 })}>Règlement</Bouton>} {reste > 0.01 && f.date_echeance && f.date_echeance < isoJour() && <Bouton taille="petit" variante="secondaire" icone={BellRing} onClick={() => relancerFacture(f)} title={f.relances ? `${f.relances} relance(s) déjà envoyée(s)` : 'Envoyer une relance au client'}>Relancer{f.relances ? ` (${f.relances})` : ''}</Bouton>} <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimerFacture(f)} aria-label="Supprimer la facture" /></td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              )}
              <dl className="infos" style={{ marginTop: 10 }}>
                <dt>Facturé HT</dt><dd className="num">{euro(totalFacture, true)} sur {euro(c.prix_vente_ht, true)} ({pct(c.prix_vente_ht > 0 ? (totalFacture / c.prix_vente_ht) * 100 : null)})</dd>
                <dt>Encaissé TTC</dt><dd className="num">{euro(totalEnc, true)}</dd>
              </dl>
              {c.etape === 'reception' && totalFacture < Number(c.prix_vente_ht) - 1 && <div className="bandeau bandeau-alerte" style={{ marginTop: 10 }}>Chantier réceptionné mais pas entièrement facturé.</div>}
            </div>
          )}
          </>}
          {onglet === 'chantier' && <>
          <ActionsTerrain c={c} clientNom={clientNom} />
          <div className="carte"><div className="carte-tete"><h2>Temps passé</h2></div><Chrono chantierId={c.id} libelle="Démarrer mon chrono" /></div>
          <BlocNonConformites c={c} toujours />
          <BlocMetre chantierId={c.id} etape={c.etape} />
          <ListesLiees c={c} />
          <BlocDevis chantier={c} recharger={recharger} />
          <BlocTerrain c={c} recharger={recharger} />
          <BlocPv c={c} recharger={recharger} />
          <BlocFinTravaux c={c} nomClient={clientNom} recharger={recharger} />
          <RapportsChantier chantierId={c.id} />
          {c.revelhome && <BlocRevelhome c={c} />}
          </>}
          {onglet === 'documents' && <>
          <div className="carte"><div className="carte-tete"><h2>Documents et photos</h2></div><PiecesJointes entite="chantier" id={c.id} dossiers={['devis', 'attestations', 'bons_commande', 'accuses_reception', 'factures', 'plans', 'photos_avant', 'photos_apres', 'pv_reception', 'autre']} dossierDefaut="devis" partageable /></div>
          </>}
          {onglet === 'historique' && estReseau && <Historique table="chantiers" id={c.id} ouvertParDefaut />}
          </div>
        </div>
        <div className="pile" ref={zoneCote}>
          <div className="carte">
            <div className="carte-tete"><h2>Contact client</h2></div>
            <dl className="infos">
              <dt>Client</dt><dd><Link to={`/clients/${c.client_id}`}>{clientNom}</Link></dd>
              <dt>Téléphone</dt><dd>{client?.telephone ? <><a href={`tel:${client.telephone.replace(/\s/g, '')}`}>{client.telephone}</a> · <button className="lien" onClick={() => setSms(true)}>Envoyer un SMS</button></> : '—'}</dd>
              <dt>E-mail</dt><dd>{client?.email ? <a href={`mailto:${client.email}`}>{client.email}</a> : '—'}</dd>
              <dt>Adresse chantier</dt><dd>{adresse || '—'}{adresse && <> · <a href={lienWaze(adresse)} target="_blank" rel="noreferrer">Waze</a> · <a href={lienGps(adresse)} target="_blank" rel="noreferrer">Maps</a></>}</dd>
            </dl>
            {c.instructions && <div className="bandeau bandeau-alerte" style={{ marginTop: 12 }}><strong>Consignes :</strong> {c.instructions}</div>}
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>Détails du dossier</h2></div>
            <dl className="infos">
              <dt>Code client ProDevis</dt><dd>{client?.code_externe || '—'}</dd>
              <dt>Commercial</dt><dd>{c.commercial_id ? nomComplet(parId[c.commercial_id]) : '—'}</dd>
              <dt>Responsable</dt><dd>{nomComplet(parId[c.responsable_id || c.commercial_id])}</dd>
              <dt>Devis</dt><dd>{dateFr(c.date_devis)}</dd>
              <dt>Signature</dt><dd>{dateFr(c.date_signature)}</dd>
              <dt>Pose prévue</dt><dd>{dateFr(c.date_pose_prevue)}</dd>
              <dt>Fin réelle</dt><dd>{dateFr(c.date_fin_reelle)}</dd>
              {voitChiffres && <><dt>Prix TTC</dt><dd>{euro(c.prix_vente_ttc, true)} (TVA {nombre(c.taux_tva)} %)</dd></>}
            </dl>
          </div>
          <details className="repliable carte"><summary>Client en ligne</summary><BlocEspaceClient chantier={c} recharger={recharger} /></details>
          <details className="repliable carte"><summary>Jalons du parcours</summary><BlocJalons chantier={c} /></details>
        </div>
      </div>
      {sms && <Modal titre={`SMS à ${clientNom || 'au client'}`} onClose={() => setSms(false)} petit><EnvoiSms c={c} onFini={() => setSms(false)} /></Modal>}
      {fusion && <Modal titre={`Fusionner avec ${c.numero}`} onClose={() => setFusion(false)}><FusionDossier c={c} onFini={() => { setFusion(false); signalerMaj(); recharger(); }} /></Modal>}
      {edition && <Modal titre={`Modifier ${c.numero}`} onClose={() => setEdition(false)} large><ChantierForm chantier={c} onFini={() => { setEdition(false); recharger(); }} /></Modal>}
      {facture && <Modal titre="Facture ProDevis" onClose={() => setFacture(null)}><FactureForm chantier={c} fichierInitial={facture.fichier} onFini={() => { setFacture(null); rechFin(); recharger(); }} /></Modal>}
      {reglement && <Modal titre={`Règlement — facture ${reglement.f.numero || ''}`} onClose={() => setReglement(null)} petit><EncaissementForm facture={reglement.f} reste={reglement.reste} onFini={() => { setReglement(null); rechFin(); recharger(); }} /></Modal>}
      {perte && (
        <Modal titre="Devis perdu" onClose={() => setPerte(false)} petit>
          <Champ label="Motif de perte"><select id="motif-perte" value={motif} onChange={(e) => setMotif(e.target.value)}><option value="">— Choisir —</option>{['Prix trop élevé', 'Délai trop long', 'Concurrent choisi', 'Projet abandonné', 'Financement refusé', 'Sans réponse', 'Autre'].map((m) => <option key={m}>{m}</option>)}</select></Champ>
          <div className="actions-bas"><Bouton variante="danger" onClick={async () => { await changerEtape('perdu', { motif_perte: motif || null }); setPerte(false); }}>Classer en perdu</Bouton></div>
        </Modal>
      )}
    </div>
  );
}

/** SMS au client depuis son dossier (Brevo), avec quelques messages prêts à l'emploi */
function EnvoiSms({ c, onFini }) {
  const toast = useToast();
  const { profil, identite } = useAuth();
  const prenom = profil?.prenom || '';
  const modeles = [
    ['En route', `Bonjour, ${prenom} de ${nomEntreprise(identite)} : je suis en route, j’arrive d’ici 30 minutes environ.`],
    ['Rappel RDV', `Bonjour, nous vous rappelons notre rendez-vous${c.date_pose_prevue ? ` du ${dateFr(c.date_pose_prevue)}` : ''}. En cas d’empêchement, merci de nous prévenir.`],
    ['Matériel arrivé', 'Bonjour, bonne nouvelle : vos menuiseries sont arrivées. Nous vous appelons très vite pour fixer la date de pose.'],
    ['Merci', 'Merci pour votre confiance ! N’hésitez pas à nous laisser un avis, cela nous aide beaucoup.'],
  ];
  const [texte, setTexte] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const envoyer = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    try {
      const r = await appelerFonction('messages-sortants', { action: 'sms', chantier_id: c.id, texte });
      if (r.ok) { toast('SMS envoyé'); signalerMaj(); onFini(); } else toast(`SMS non envoyé : ${r.raison}`, 'erreur');
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="pile" onSubmit={envoyer}>
      <div className="puces-choix">{modeles.map(([l, t]) => <button type="button" key={l} onClick={() => setTexte(t)}>{l}</button>)}</div>
      <Champ label="Message" aide={`${texte.length} caractères${texte.length > 160 ? ` (${Math.ceil(texte.length / 153)} SMS)` : ''}`}><textarea id="sms-texte" rows={4} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Votre message au client" /></Champ>
      <div className="actions-bas"><Bouton type="submit" icone={MessageSquareText} chargement={envoi} disabled={!texte.trim()}>Envoyer le SMS</Bouton></div>
    </form>
  );
}

/** Fusion de deux dossiers d'un même client (ex. deux commandes signées à deux semaines d'intervalle) */
function FusionDossier({ c, onFini }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [autre, setAutre] = useState('');
  const [envoi, setEnvoi] = useState(false);
  // Les montants viennent de la vue réservée aux chiffres (le prix n'est pas lisible directement dans la table)
  const { data, erreur } = useDonnees(async () => fusionnerChiffres(await q(supabase.from('chantiers').select('id, numero, intitule, etape, date_signature').eq('client_id', c.client_id).neq('id', c.id).order('created_at')), 'chantiers_finances'), [c.id]);
  if (erreur) return <Erreur message={erreur} />;
  if (!data) return <Chargement />;
  if (!data.length) return <p>Ce client n’a pas d’autre dossier. La fusion réunit deux dossiers <b>du même client</b>.</p>;
  const choisi = data.find((x) => x.id === autre);
  const fusionner = async () => {
    if (!choisi) return;
    if (!(await confirmer(`Réunir ${choisi.numero} dans ${c.numero} ? Devis, commandes et ARC, planning, métré, documents, factures et commentaires de ${choisi.numero} passent dans ${c.numero}, les prix de vente et achats s’additionnent, puis ${choisi.numero} est supprimé.`, { libelle: 'Fusionner' }))) return;
    setEnvoi(true);
    try { await q(supabase.rpc('fusionner_dossiers', { p_garde: c.id, p_absorbe: choisi.id })); toast(`${choisi.numero} fusionné dans ${c.numero}`); onFini(); }
    catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="pile">
      <p>Choisissez l’autre dossier de ce client. Tout son contenu sera ajouté à <b>{c.numero}</b>, qui est conservé.</p>
      <div className="liste">
        {data.map((x) => (
          <label key={x.id} className="ligne" style={{ cursor: 'pointer' }}>
            <input type="radio" name="fusion" checked={autre === x.id} onChange={() => setAutre(x.id)} />
            <div className="ligne-corps"><div className="ligne-titre">{x.numero} — {x.intitule}</div><div className="ligne-meta"><span>{ETAPE_LABEL[x.etape]}</span>{Number(x.prix_vente_ht) > 0 && <span>{euro(x.prix_vente_ht)} HT</span>}{x.date_signature && <span>signé le {dateFr(x.date_signature)}</span>}</div></div>
          </label>
        ))}
      </div>
      {choisi && <p className="discret">Après fusion : prix de vente {euro(Number(c.prix_vente_ht || 0) + Number(choisi.prix_vente_ht || 0))} HT. Le dossier reste à l’étape la moins avancée des deux, puisqu’une des commandes est encore en cours.</p>}
      <div className="actions-bas"><Bouton onClick={fusionner} chargement={envoi} disabled={!choisi} icone={Merge}>Fusionner les deux dossiers</Bouton></div>
    </div>
  );
}

/* ---------- Paiements reçus du client : saisie directe, reste à solder ---------- */
const MODES_PAIEMENT = [['virement', 'Virement'], ['cheque', 'Chèque'], ['carte', 'Carte bancaire'], ['especes', 'Espèces'], ['prelevement', 'Prélèvement'], ['financement', 'Organisme de financement'], ['autre', 'Autre']];
const NATURES_PAIEMENT = [['acompte', 'Acompte'], ['situation', 'Situation / intermédiaire'], ['solde', 'Solde'], ['autre', 'Autre']];
function PaiementsRecus({ c, encaisseFactures = 0 }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [f, setF] = useState({ date_paiement: isoJour(), montant_ttc: '', mode: 'virement', nature: 'acompte', note: '' });
  const [envoi, setEnvoi] = useState(false);
  const { data, recharger } = useDonnees(() => q(supabase.from('paiements_recus').select('*').eq('chantier_id', c.id).order('date_paiement')), [c.id]);
  const liste = data || [];
  const ttc = Number(c.prix_vente_ttc) || Number(c.prix_vente_ht || 0) * (1 + Number(c.taux_tva || 0) / 100);
  // Règlements Revel'Home marqués « non reçu » à la main (colonne optionnelle tant que la base n'est pas à jour)
  const { data: ign, recharger: rechargerIgn } = useDonnees(() => supabase.from('chantiers').select('reglements_ignores').eq('id', c.id).maybeSingle().then(({ data: d, error }) => (error ? null : d?.reglements_ignores || [])), [c.id]);
  const ignores = ign || [];
  // Acomptes payés sur Revel'Home : repris, sauf « non reçu » ou déjà saisis à la main (même montant)
  const tousRh = (c.revelhome?.reglements || []).filter((r) => /Payé/.test(r.statut || '') && Number(r.ttc) > 0);
  const rh = reglementsRhRetenus({ ...c, reglements_ignores: ignores }, liste);
  const ecartes = tousRh.filter((r) => !rh.includes(r));
  const basculer = async (r, nonRecu) => {
    const cle = cleReglement(r);
    const suivant = nonRecu ? [...new Set([...ignores, cle])] : ignores.filter((x) => x !== cle);
    const { error } = await supabase.from('chantiers').update({ reglements_ignores: suivant }).eq('id', c.id);
    if (error) return toast('La base doit d’abord être mise à jour (fichier SQL envoyé) pour marquer un règlement « non reçu ».', 'erreur');
    toast(nonRecu ? 'Règlement marqué « non reçu » : il n’est plus compté' : 'Règlement rétabli'); rechargerIgn(); signalerMaj();
  };
  const totalRh = rh.reduce((t, r) => t + Number(r.ttc), 0);
  const totalSaisi = liste.reduce((t, p) => t + Number(p.montant_ttc), 0);
  const paye = totalSaisi + totalRh + Number(encaisseFactures || 0);
  const reste = Math.round((ttc - paye) * 100) / 100;
  const ajouter = async (e) => {
    e.preventDefault();
    const m = Number(String(f.montant_ttc).replace(/\s/g, '').replace(',', '.'));
    if (!m) return toast('Indiquez le montant reçu.', 'erreur');
    setEnvoi(true);
    try {
      await q(supabase.from('paiements_recus').insert({ chantier_id: c.id, date_paiement: f.date_paiement, montant_ttc: m, mode: f.mode, nature: f.nature, note: f.note.trim() || null }));
      toast('Paiement enregistré'); setF({ ...f, montant_ttc: '', note: '' }); recharger(); signalerMaj();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const supprimer = async (p) => {
    if (!(await confirmer(`Supprimer le paiement de ${euro(p.montant_ttc, true)} du ${dateFr(p.date_paiement)} ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('paiements_recus').delete().eq('id', p.id)); recharger(); signalerMaj(); } catch (err) { toast(err.message, 'erreur'); }
  };
  const solde = ttc > 0 && reste <= 1;
  return (
    <div className="carte">
      <div className="carte-tete"><h2><Wallet size={16} /> Paiements du client</h2>{ttc > 0 && <Badge ton={solde ? 'vert' : paye > 0 ? 'orange' : 'neutre'}>{solde ? 'Soldé' : `Reste ${euro(reste, true)}`}</Badge>}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
        <div><div className="discret">Montant du dossier</div><strong style={{ fontSize: 18 }}>{euro(ttc, true)} TTC</strong></div>
        <div><div className="discret">Déjà payé</div><strong style={{ fontSize: 18, color: 'var(--vert, #2E8A57)' }}>{euro(paye, true)}</strong>{ttc > 0 && <div className="discret">{Math.round((paye / ttc) * 100)} %</div>}</div>
        <div><div className="discret">Reste à solder</div><strong style={{ fontSize: 18, color: solde ? 'var(--vert, #2E8A57)' : 'var(--rouge, #C23B3B)' }}>{euro(Math.max(0, reste), true)}</strong>{reste < -1 && <div className="discret">Trop-perçu : {euro(-reste, true)}</div>}</div>
      </div>
      {ttc > 0 && <div className="jauge" style={{ marginBottom: 12, background: "#E6E8EB" }}><span style={{ width: `${Math.min(100, (paye / ttc) * 100)}%` }} /></div>}
      {(liste.length > 0 || tousRh.length > 0 || Number(encaisseFactures) > 0) && (
        <div className="liste" style={{ marginBottom: 12 }}>
          {rh.map((r, i) => <div key={`rh${i}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{r.type === 'solde' ? 'Solde' : 'Acompte'} · {euro(r.ttc, true)}</div><div className="ligne-meta"><span>{r.paye_le ? dateFr(r.paye_le) : ''}</span><span>indiqué payé sur Revel’Home</span></div></div><Badge ton="info">Revel’Home</Badge><Bouton taille="petit" variante="fantome" onClick={() => basculer(r, true)}>Pas reçu</Bouton></div>)}
          {ecartes.map((r, i) => <div key={`rhx${i}`} className="ligne" style={{ opacity: 0.6 }}><div className="ligne-corps"><div className="ligne-titre" style={{ textDecoration: 'line-through' }}>{r.type === 'solde' ? 'Solde' : 'Acompte'} · {euro(r.ttc, true)} (Revel’Home)</div><div className="ligne-meta"><span>{ignores.includes(cleReglement(r)) ? 'marqué « pas reçu » : non compté' : 'déjà saisi à la main ci-dessous : non compté deux fois'}</span></div></div>{ignores.includes(cleReglement(r)) && <Bouton taille="petit" variante="fantome" onClick={() => basculer(r, false)}>Rétablir</Bouton>}</div>)}
          {Number(encaisseFactures) > 0 && <div className="ligne"><div className="ligne-corps"><div className="ligne-titre">Encaissements sur factures · {euro(encaisseFactures, true)}</div><div className="ligne-meta"><span>voir « Facturation et règlements »</span></div></div></div>}
          {liste.map((p) => (
            <div key={p.id} className="ligne">
              <div className="ligne-corps"><div className="ligne-titre">{NATURES_PAIEMENT.find(([k]) => k === p.nature)?.[1]} · {euro(p.montant_ttc, true)}</div><div className="ligne-meta"><span>{dateFr(p.date_paiement)}</span><span>{MODES_PAIEMENT.find(([k]) => k === p.mode)?.[1]}</span>{p.note && <span>{p.note}</span>}</div></div>
              <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(p)} aria-label="Supprimer le paiement" />
            </div>
          ))}
        </div>
      )}
      <form className="formulaire" onSubmit={ajouter} style={{ borderTop: '1px solid var(--bordure, #e5e5e5)', paddingTop: 12 }}>
        <Champ label="Paiement reçu le"><input id="pr-date" type="date" value={f.date_paiement} onChange={(e) => setF({ ...f, date_paiement: e.target.value })} /></Champ>
        <Champ label="Montant TTC (€)" aide={!solde && reste > 0 ? <button type="button" className="lien" onClick={() => setF({ ...f, montant_ttc: String(reste).replace('.', ','), nature: 'solde' })}>Reprendre le reste à solder ({euro(reste, true)})</button> : undefined}><input id="pr-montant" inputMode="decimal" value={f.montant_ttc} onChange={(e) => setF({ ...f, montant_ttc: e.target.value })} placeholder="0,00" /></Champ>
        <Champ label="Mode de paiement"><select id="pr-mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{MODES_PAIEMENT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
        <Champ label="Nature"><select id="pr-nature" value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value })}>{NATURES_PAIEMENT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
        <Champ label="Note (n° de chèque, banque…)" large><input id="pr-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Champ>
        <div className="actions-bas"><Bouton type="submit" chargement={envoi} icone={Plus}>Enregistrer le paiement</Bouton></div>
      </form>
    </div>
  );
}
