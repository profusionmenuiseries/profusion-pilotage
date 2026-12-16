import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Phone, Mail, ArrowRightCircle, Copy, XCircle, Inbox, CalendarPlus } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateHeureFr, nomComplet, dateFr } from '../lib/format.js';
import { FAMILLES, faitCommercial } from '../lib/constantes.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Vide, Champ, SelectUtilisateur, useToast } from '../components/ui.jsx';
import { signalerMaj } from '../components/Formulaires.jsx';
import { useActions } from '../components/Actions.jsx';

export const STATUTS_DEMANDE = { nouvelle: ['Nouvelle', 'rouge'], contactee: ['Contactée', 'info'], rdv_pris: ['RDV pris', 'soleil'], devis_envoye: ['Devis envoyé', 'info'], convertie: ['Convertie en devis', 'vert'], perdue: ['Perdue', 'neutre'] };
const SOURCES = { site: 'Site internet', profusion: 'ProFusion', telephone: 'Téléphone', salon: 'Salon', showroom: 'Showroom', recommandation: 'Recommandation', revelhome: "Revel'Home", krafteo: 'Krafteo', autre: 'Autre' };
const euros = (n) => (n ? Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' € HT' : '');

export default function Demandes() {
  const nav = useNavigate();
  const toast = useToast();
  const { actifs, parId, parAgence, profil } = useAuth();
  const [vue, setVue] = useState('a_traiter');
  const [fiche, setFiche] = useState(null);
  const [creation, setCreation] = useState(false);
  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.from('demandes').select('*').order('created_at', { ascending: false }).limit(2000)), []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const liste = parAgence(data || []);
  const groupes = { a_traiter: liste.filter((d) => ['nouvelle', 'contactee', 'rdv_pris'].includes(d.statut)), nouvelles: liste.filter((d) => d.statut === 'nouvelle'), rdv: liste.filter((d) => d.statut === 'rdv_pris'), devis: liste.filter((d) => d.statut === 'devis_envoye'), converties: liste.filter((d) => d.statut === 'convertie'), perdues: liste.filter((d) => d.statut === 'perdue'), toutes: liste };
  const lien = `${window.location.origin}/demande`;
  const copier = async () => { try { await navigator.clipboard.writeText(lien); toast('Lien copié'); } catch { toast(lien); } };
  const taux = liste.length ? Math.round((groupes.converties.length / liste.length) * 100) : null;
  return (
    <div>
      <EnTete titre="Demandes de travaux" sousTitre="Les contacts entrants (site internet, Krafteo, ProFusion, téléphone, showroom…), du premier appel au devis signé.">
        <Bouton variante="secondaire" icone={Copy} onClick={copier}>Lien du formulaire</Bouton>
        <Bouton icone={Plus} onClick={() => setCreation(true)}>Saisir une demande</Bouton>
      </EnTete>
      <div className="kpis">
        <div className={`kpi ${groupes.nouvelles.length ? 'kpi-rouge' : ''}`}><span className="kpi-label">Nouvelles à rappeler</span><span className="kpi-valeur">{groupes.nouvelles.length}</span></div>
        <div className="kpi"><span className="kpi-label">En cours</span><span className="kpi-valeur">{groupes.a_traiter.length}</span></div>
        <div className="kpi"><span className="kpi-label">Devis en attente de réponse</span><span className="kpi-valeur">{groupes.devis.length}</span><span className="kpi-detail">{euros(groupes.devis.reduce((t, d) => t + (Number(d.montant_ht) || 0), 0))}</span></div>
        <div className="kpi"><span className="kpi-label">Converties en devis</span><span className="kpi-valeur">{groupes.converties.length}</span><span className="kpi-detail">{taux === null ? '' : `${taux} % des demandes`}</span></div>
        <div className="kpi"><span className="kpi-label">Formulaire public</span><span className="kpi-detail" style={{ wordBreak: 'break-all' }}>{lien}</span><span className="kpi-detail">À mettre sur votre site, vos réseaux, ProFusion…</span></div>
      </div>
      <Onglets valeur={vue} onChange={setVue} options={[['a_traiter', 'À traiter', groupes.a_traiter.length], ['nouvelles', 'Nouvelles', groupes.nouvelles.length], ['rdv', 'RDV commerciaux', groupes.rdv.length], ['devis', 'Devis envoyés', groupes.devis.length], ['converties', 'Converties', groupes.converties.length], ['perdues', 'Perdues', groupes.perdues.length], ['toutes', 'Toutes', groupes.toutes.length]]} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : groupes[vue].length === 0 ? <div className="carte"><Vide icone={Inbox} titre="Aucune demande ici" texte="Partagez le lien du formulaire sur votre site internet : chaque demande arrive ici et prévient l’équipe commerciale." /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Reçue le</th><th>Contact</th><th>Ville</th><th>Projet</th><th>Devis</th><th>Lu ?</th><th>Source</th><th>Commercial</th><th>Statut</th></tr></thead>
            <tbody>{groupes[vue].map((d) => (
              <tr key={d.id} className="cliquable" onClick={() => setFiche(d)}>
                <td>{dateHeureFr(d.created_at)}</td>
                <td><strong>{[d.prenom, d.nom].filter(Boolean).join(' ')}</strong><div className="discret">{d.telephone || d.email}</div></td>
                <td>{d.ville || '—'}</td>
                <td style={{ maxWidth: 280, whiteSpace: 'normal' }}>{(d.familles || []).map((f) => FAMILLES[f]).join(', ')}{d.projet && <div className="discret">{d.projet.slice(0, 90)}{d.projet.length > 90 ? '…' : ''}</div>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{d.devis_numero || d.montant_ht ? <><strong>{d.montant_ht ? `${euros(d.montant_ht)} HT` : 'Montant à venir'}</strong>{d.devis_numero && <div className="discret">n° {d.devis_numero}</div>}</> : <span className="discret">Pas encore de devis</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}><LectureDevis d={d} /></td>
                <td>{SOURCES[d.source]}{d.etape_externe && <div className="discret">{d.etape_externe}</div>}</td><td>{nomComplet(parId[d.commercial_id])}</td>
                <td><Badge ton={STATUTS_DEMANDE[d.statut][1]}>{STATUTS_DEMANDE[d.statut][0]}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {fiche && <FicheDemande d={fiche} actifs={actifs} onClose={() => setFiche(null)} onMaj={() => { recharger(); }} nav={nav} profil={profil} />}
      {creation && <Modal titre="Nouvelle demande" onClose={() => setCreation(false)}><SaisieDemande onFini={() => { setCreation(false); recharger(); }} /></Modal>}
    </div>
  );
}

/** Le client a-t-il ouvert son devis ? (statut Revel'Home du projet) */
function LectureDevis({ d }) {
  const e = (d.etape_externe || '').toLowerCase();
  if (/attention/.test(e)) return <Badge ton="orange">À traiter</Badge>;
  if (!d.devis_numero && !d.montant_ht) return <span className="discret">Pas de devis</span>;
  if (/devis lu/.test(e)) return <Badge ton="vert">Lu</Badge>;
  if (/enregistr|invit|nouveau/.test(e)) return <Badge>Pas encore lu</Badge>;
  return <span className="discret">—</span>;
}

function SaisieDemande({ onFini }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [f, setF] = useState({ source: 'telephone', nom: '', prenom: '', telephone: '', email: '', adresse: '', code_postal: '', ville: '', projet: '', commercial_id: profil.role === 'commercial' ? profil.id : null });
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const { actifs } = useAuth();
  return (
    <form className="formulaire" onSubmit={async (e) => {
      e.preventDefault();
      try { await q(supabase.from('demandes').insert({ ...f, consentement_rgpd: true, statut: 'nouvelle' })); toast('Demande enregistrée'); signalerMaj(); onFini(); } catch (err) { toast(err.message, 'erreur'); }
    }}>
      <Champ label="Source"><select id="dm-src" value={f.source} onChange={set('source')}>{Object.entries(SOURCES).filter(([k]) => k !== 'site').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Commercial"><SelectUtilisateur id="dm-com" equipe={actifs} value={f.commercial_id} onChange={set('commercial_id')} filtre={faitCommercial} /></Champ>
      <Champ label="Nom *"><input id="dm-nom" value={f.nom} onChange={set('nom')} required /></Champ>
      <Champ label="Prénom"><input id="dm-prenom" value={f.prenom} onChange={set('prenom')} /></Champ>
      <Champ label="Téléphone"><input id="dm-tel" type="tel" value={f.telephone} onChange={set('telephone')} /></Champ>
      <Champ label="E-mail"><input id="dm-mail" type="email" value={f.email} onChange={set('email')} /></Champ>
      <Champ label="Adresse" large><input id="dm-adr" value={f.adresse} onChange={set('adresse')} /></Champ>
      <Champ label="Code postal"><input id="dm-cp" value={f.code_postal} onChange={set('code_postal')} /></Champ>
      <Champ label="Ville"><input id="dm-ville" value={f.ville} onChange={set('ville')} /></Champ>
      <Champ label="Projet" large><textarea id="dm-projet" rows={3} value={f.projet} onChange={set('projet')} /></Champ>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}

function FicheDemande({ d, actifs, onClose, onMaj, nav, profil }) {
  const toast = useToast();
  const actions = useActions();
  // RDV commercial posé directement au planning LMS (titre, adresse et commercial pré-remplis)
  const planifierRdv = () => {
    const debut = new Date(); debut.setDate(debut.getDate() + 1); debut.setHours(9, 0, 0, 0);
    const fin = new Date(debut.getTime() + 3600000);
    const loc = (x) => { const z = new Date(x.getTime() - x.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
    actions.ouvrir('evenement', { categorie: 'rdv_commercial', titre: `${[d.prenom, d.nom].filter(Boolean).join(' ')} - RDV commercial`, adresse: [d.adresse, d.code_postal, d.ville].filter(Boolean).join(' '), chantier_id: d.chantier_id || null, responsable_id: d.commercial_id || profil.id, instructions: [d.telephone && `Tél. ${d.telephone}`, d.projet].filter(Boolean).join('\n'), debut: loc(debut), fin: loc(fin) });
    if (['nouvelle', 'contactee'].includes(d.statut)) maj({ statut: 'rdv_pris' });
  };
  const [notes, setNotes] = useState(d.notes || '');
  const [motif, setMotif] = useState('');
  const maj = async (champs, msg) => {
    try { await q(supabase.from('demandes').update(champs).eq('id', d.id)); if (msg) toast(msg); signalerMaj(); onMaj(); Object.assign(d, champs); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const convertir = async () => {
    try {
      const client = await q(supabase.from('clients').insert({ nom: d.nom, prenom: d.prenom, telephone: d.telephone, email: d.email, adresse: d.adresse, code_postal: d.code_postal, ville: d.ville, origine: SOURCES[d.source], agence_id: d.agence_id, created_by: profil.id }).select('id').single());
      const ch = await q(supabase.from('chantiers').insert({
        client_id: client.id, intitule: (d.familles || []).map((f) => FAMILLES[f]).join(', ') || 'Projet à chiffrer', famille_produit: d.familles?.[0] || 'autre',
        description: d.projet, adresse: d.adresse, code_postal: d.code_postal, ville: d.ville, etape: 'devis', commercial_id: d.commercial_id || profil.id, agence_id: d.agence_id, created_by: profil.id,
      }).select('id').single());
      await maj({ statut: 'convertie', chantier_id: ch.id }, 'Client et devis créés');
      nav(`/chantiers/${ch.id}`);
    } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <Modal titre={[d.prenom, d.nom].filter(Boolean).join(' ')} onClose={onClose} large>
      <div className="pile">
        <div className="ligne-meta"><Badge ton={STATUTS_DEMANDE[d.statut][1]}>{STATUTS_DEMANDE[d.statut][0]}</Badge><span>Reçue le {dateHeureFr(d.created_at)} · {SOURCES[d.source]}</span></div>
        <div className="grille g2">
          <dl className="infos">
            {d.telephone && <><dt>Téléphone</dt><dd><a href={`tel:${d.telephone.replace(/\s/g, '')}`}><Phone size={13} /> {d.telephone}</a></dd></>}
            {d.email && <><dt>E-mail</dt><dd><Mail size={13} /> {d.email}</dd></>}
            <dt>Adresse</dt><dd>{[d.adresse, d.code_postal, d.ville].filter(Boolean).join(' ') || '—'}</dd>
            <dt>Produits</dt><dd>{(d.familles || []).map((f) => FAMILLES[f]).join(', ') || '—'}</dd>
            {d.devis_numero && <><dt>Devis</dt><dd>{d.devis_numero}{d.montant_ht ? ` · ${euros(d.montant_ht)}` : ''}</dd></>}
            {d.etape_externe && <><dt>Étape Krafteo</dt><dd>{d.etape_externe}{d.derniere_activite ? ` · ${dateFr(d.derniere_activite)}` : ''}</dd></>}
            {d.delai && <><dt>Délai</dt><dd>{d.delai}</dd></>}
            <dt>Commercial</dt><dd><SelectUtilisateur id="fd-com" equipe={actifs} value={d.commercial_id} onChange={(v) => maj({ commercial_id: v }, 'Demande attribuée')} filtre={faitCommercial} /></dd>
          </dl>
          <div>{d.projet ? <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{d.projet}</p> : <p className="discret">Pas de description.</p>}</div>
        </div>
        <Champ label="Notes d’appel"><textarea id="fd-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (d.notes || '') && maj({ notes }, 'Notes enregistrées')} /></Champ>
        {d.statut !== 'convertie' && d.statut !== 'perdue' && (
          <div className="page-actions">
            {d.statut === 'nouvelle' && <Bouton variante="secondaire" onClick={() => maj({ statut: 'contactee' }, 'Marquée comme contactée')}>Client contacté</Bouton>}
            <Bouton variante="secondaire" icone={CalendarPlus} onClick={planifierRdv}>Planifier le RDV commercial</Bouton>
            <Bouton variante="soleil" icone={ArrowRightCircle} onClick={convertir}>Créer le client et le devis</Bouton>
          </div>
        )}
        {d.statut !== 'convertie' && d.statut !== 'perdue' && (
          <div className="filtres"><select id="fd-motif" value={motif} onChange={(e) => setMotif(e.target.value)} aria-label="Motif"><option value="">Motif de perte…</option>{['Hors zone', 'Injoignable', 'Budget insuffisant', 'Projet abandonné', 'Concurrent', 'Doublon', 'Autre'].map((m) => <option key={m}>{m}</option>)}</select><Bouton variante="fantome" icone={XCircle} disabled={!motif} onClick={() => maj({ statut: 'perdue', motif_perte: motif }, 'Demande classée')}>Classer perdue</Bouton></div>
        )}
        {d.chantier_id && <Bouton variante="secondaire" onClick={() => nav(`/chantiers/${d.chantier_id}`)}>Ouvrir le devis</Bouton>}
        {d.motif_perte && <p className="discret">Perdue : {d.motif_perte} · {dateFr(d.updated_at)}</p>}
      </div>
    </Modal>
  );
}
