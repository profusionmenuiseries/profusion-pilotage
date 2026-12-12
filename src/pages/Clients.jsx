import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Plus, Pencil, Phone, Mail, ArrowLeft, Download, HardHat, Trash2 } from 'lucide-react';
import { supabase, q, COLS_CHANTIER, fusionnerChiffres } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { BlocMetre } from './Metre.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, euro, nomClient, nomComplet } from '../lib/format.js';
import { ETAPE_LABEL, STATUT_SAV } from '../lib/constantes.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Vide, useToast, useConfirm } from '../components/ui.jsx';
import { ClientForm, ChantierForm } from '../components/Formulaires.jsx';
import { Commentaires, PiecesJointes, Historique } from '../components/Partages.jsx';
import { useActions } from '../components/Actions.jsx';

const initiales = (c) => ((c.prenom || '')[0] || '') + ((c.nom || c.societe || '?')[0] || '');

export function ClientsListe() {
  const nav = useNavigate();
  const actions = useActions();
  const { peutCreerClient, parAgence } = useAuth();
  const [recherche, setRecherche] = useState('');
  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.from('clients').select('*, chantiers(id, etape)').order('nom').limit(5000)), []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const liste = parAgence(data || []).filter((c) => !recherche || `${c.nom} ${c.prenom || ''} ${c.societe || ''} ${c.ville || ''} ${c.adresse || ''} ${c.telephone || ''} ${c.email || ''} ${c.code_externe || ''}`.toLowerCase().includes(recherche.toLowerCase()));
  return (
    <div>
      <EnTete titre="Clients" sousTitre={`${(data || []).length} client${(data || []).length > 1 ? 's' : ''}`}>
        <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('clients.csv', [['Civilité', 'civilite'], ['Nom', 'nom'], ['Prénom', 'prenom'], ['Société', 'societe'], ['Téléphone', 'telephone'], ['E-mail', 'email'], ['Adresse', 'adresse'], ['CP', 'code_postal'], ['Ville', 'ville'], ['Origine', 'origine']], liste)}>Export</Bouton>
        {peutCreerClient && <Bouton icone={Plus} onClick={() => actions.ouvrir('client')}>Nouveau client</Bouton>}
      </EnTete>
      <div className="filtres"><input className="recherche" id="cl-recherche" placeholder="Rechercher : nom, ville, adresse, téléphone…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></div>
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : liste.length === 0 ? <div className="carte"><Vide titre={recherche ? 'Aucun client trouvé' : 'Pas encore de client'} texte={recherche ? 'Vérifiez l’orthographe ou cherchez par ville ou téléphone.' : 'Déposez un devis ProDevis signé : le client est créé automatiquement avec son dossier.'} action={!recherche && <Link className="btn btn-primaire" to="/import-devis">Déposer un devis</Link>} /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Client</th><th>Ville</th><th>Téléphone</th><th className="num">Dossiers</th><th className="num">CA signé HT</th></tr></thead>
            <tbody>
              {liste.map((c) => (
                <tr key={c.id} className="cliquable" onClick={() => nav(`/clients/${c.id}`)}>
                  <td><span className="avec-avatar"><span className="initiales" aria-hidden="true">{initiales(c)}</span><span><strong>{nomClient(c)}</strong>{c.email && <span className="discret" style={{ display: 'block', fontSize: '.8rem' }}>{c.email}</span>}</span></span></td>
                  <td>{c.ville || '—'}</td><td>{c.telephone || '—'}</td><td className="num">{c.chantiers?.length || 0}</td>
                  <td className="num">{euro((c.chantiers || []).filter((x) => !['prospect', 'devis', 'perdu'].includes(x.etape)).reduce((s, x) => s + Number(x.prix_vente_ht), 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ClientDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const confirmer = useConfirm();
  const { parId, estDirection, voitFinances } = useAuth();
  const [edition, setEdition] = useState(false);
  const [nouveauChantier, setNouveauChantier] = useState(false);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [c, ch, sav] = await Promise.all([
      q(supabase.from('clients').select('*').eq('id', id).maybeSingle()),
      q(supabase.from('chantiers').select(`${COLS_CHANTIER}, factures(id, numero, type, date_facture, montant_ht, montant_ttc, encaissements(id, date_encaissement, montant_ttc, mode))`).eq('client_id', id).order('created_at', { ascending: false })).then((l) => (voitFinances ? fusionnerChiffres(l, 'chantiers_finances') : l)),
      q(supabase.from('sav').select('id, numero, produit, statut, date_declaration').eq('client_id', id)),
    ]);
    return { c, ch, sav };
  }, [id, voitFinances]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const { c, ch, sav } = data;
  if (!c) return <Vide titre="Client introuvable" action={<Link to="/clients">Retour</Link>} />;
  const factures = ch.flatMap((x) => (x.factures || []).map((f) => ({ ...f, chantier: x })));
  const encaissements = factures.flatMap((f) => (f.encaissements || []).map((e) => ({ ...e, facture: f })));
  const supprimer = async () => {
    if (!(await confirmer(`Supprimer la fiche de ${nomClient(c)} ? Impossible si des chantiers y sont rattachés.`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('clients').delete().eq('id', c.id)); toast('Client supprimé'); nav('/clients'); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div>
      <Link to="/clients" className="discret" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginBottom: 10 }}><ArrowLeft size={14} /> Clients</Link>
      <div className="fiche-entete">
        <div><div className="fiche-num">{c.type === 'professionnel' ? 'Client professionnel' : 'Client particulier'}{c.origine ? ` · ${c.origine}` : ''}</div><h1>{nomClient(c)} {c.est_demo && <Badge ton="soleil">Démo</Badge>}</h1></div>
        <div className="page-actions">
          <Bouton icone={Plus} onClick={() => setNouveauChantier(true)}>Nouveau devis / chantier</Bouton>
          <Bouton variante="secondaire" icone={Pencil} onClick={() => setEdition(true)}>Modifier</Bouton>
          {estDirection && <Bouton variante="fantome" icone={Trash2} onClick={supprimer} aria-label="Supprimer" />}
        </div>
      </div>
      <div className="grille g-principal">
        <div className="pile">
          <div className="carte">
            <div className="carte-tete"><h2>Devis, commandes et chantiers</h2></div>
            {ch.length === 0 ? <p className="discret">Aucun dossier pour ce client.</p> : (
              <div className="liste">{ch.map((x) => (
                <Link key={x.id} to={`/chantiers/${x.id}`} className="ligne">
                  <HardHat size={18} />
                  <div className="ligne-corps"><div className="ligne-titre">{x.numero} — {x.intitule}</div><div className="ligne-meta"><span>Devis du {dateFr(x.date_devis)}</span>{x.date_signature && <span>Signé le {dateFr(x.date_signature)}</span>}{voitFinances && <span>{euro(x.prix_vente_ht)} HT</span>}</div></div>
                  <Badge ton={x.etape === 'perdu' ? 'neutre' : 'soleil'}>{ETAPE_LABEL[x.etape]}</Badge>
                </Link>
              ))}</div>
            )}
          </div>
          {/* Métré de chaque dossier en cours : cotes, schémas, métré papier (utile aux poseurs sur le chantier) */}
          {ch.filter((x) => !['perdu', 'cloture'].includes(x.etape)).map((x) => <BlocMetre key={'m' + x.id} chantierId={x.id} etape={x.etape} titre={ch.length > 1 ? `Métré — ${x.numero}` : 'Métré'} />)}
          {voitFinances && (
            <div className="carte">
              <div className="carte-tete"><h2>Factures et encaissements</h2></div>
              {factures.length === 0 ? <p className="discret">Aucune facture.</p> : (
                <div className="table-zone"><table>
                  <thead><tr><th>Facture</th><th>Date</th><th>Dossier</th><th className="num">HT</th><th className="num">TTC</th><th className="num">Réglé TTC</th></tr></thead>
                  <tbody>{factures.map((f) => <tr key={f.id}><td>{f.numero || '—'} <span className="discret">{f.type}</span></td><td>{dateFr(f.date_facture)}</td><td>{f.chantier.numero}</td><td className="num">{euro(f.montant_ht, true)}</td><td className="num">{euro(f.montant_ttc, true)}</td><td className="num">{euro((f.encaissements || []).reduce((s, e) => s + Number(e.montant_ttc), 0), true)}</td></tr>)}</tbody>
                </table></div>
              )}
              {encaissements.length > 0 && <p className="discret">{encaissements.length} règlement(s) reçu(s), dernier le {dateFr(encaissements.map((e) => e.date_encaissement).sort().pop())}.</p>}
            </div>
          )}
          <div className="carte"><div className="carte-tete"><h2>Photos et documents signés</h2></div><PiecesJointes entite="client" id={c.id} dossiers={['devis', 'factures', 'plans', 'photos', 'autre']} dossierDefaut="devis" /></div>
          <div className="carte"><div className="carte-tete"><h2>Commentaires</h2></div><Commentaires entite="client" id={c.id} /></div>
        </div>
        <div className="pile">
          <div className="carte">
            <div className="carte-tete"><h2>Coordonnées</h2></div>
            <dl className="infos">
              {c.code_externe && <><dt>Code client ProDevis</dt><dd>{c.code_externe}</dd></>}
              {c.telephone && <><dt>Téléphone</dt><dd><a href={`tel:${c.telephone.replace(/\s/g, '')}`}><Phone size={13} /> {c.telephone}</a></dd></>}
              {c.telephone2 && <><dt>Téléphone 2</dt><dd>{c.telephone2}</dd></>}
              {c.email && <><dt>E-mail</dt><dd><Mail size={13} /> {c.email}</dd></>}
              <dt>Facturation</dt><dd>{[c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '—'}</dd>
              <dt>Créé le</dt><dd>{dateFr(c.created_at)} par {nomComplet(parId[c.created_by])}</dd>
            </dl>
            {c.commentaires && <p style={{ whiteSpace: 'pre-wrap' }}>{c.commentaires}</p>}
          </div>
          <div className="carte">
            <div className="carte-tete"><h2>SAV</h2></div>
            {sav.length === 0 ? <p className="discret">Aucun SAV.</p> : sav.map((s) => <Link key={s.id} to={`/sav/${s.id}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{s.numero} · {s.produit}</div><div className="ligne-meta"><span>{dateFr(s.date_declaration)}</span></div></div><Badge ton={STATUT_SAV[s.statut].ton}>{STATUT_SAV[s.statut].label}</Badge></Link>)}
          </div>
          {estDirection && <Historique table="clients" id={c.id} />}
        </div>
      </div>
      {edition && <Modal titre="Modifier le client" onClose={() => setEdition(false)}><ClientForm client={c} onFini={() => { setEdition(false); recharger(); }} /></Modal>}
      {nouveauChantier && <Modal titre="Nouveau devis / chantier" onClose={() => setNouveauChantier(false)} large><ChantierForm clientId={c.id} onFini={(cid) => { setNouveauChantier(false); if (cid) nav(`/chantiers/${cid}`); }} /></Modal>}
    </div>
  );
}
