// PROFUSION PILOTAGE — Console de l'équipe ProFusion
// Ouvrir l'appli à un adhérent, suspendre / réactiver son accès, suivre l'usage.
// Aucune donnée client ni aucun chiffre d'un adhérent n'est visible ici : seulement l'usage.
import { useEffect, useState } from 'react';
import { LogOut, Plus, RefreshCw, Copy, Eye, Users, Mail } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { MARQUE } from '../lib/marque.js';
import { Bouton, Champ, Chargement, Modal, useToast, Badge, MotDePasse } from '../components/ui.jsx';
import Connexion from './Connexion.jsx';

async function console_(action, corps = {}) {
  const { data, error } = await supabase.functions.invoke('console-reseau', { body: { action, ...corps } });
  if (error) {
    let m = error.message;
    try { const j = await error.context.json(); if (j?.error) m = j.error; } catch { /* */ }
    throw new Error(m);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

const FORMULES = { decouverte: 'Découverte', essor: 'Essor', premium: 'Premium' };
const dateFr = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export default function Console() {
  const auth = useAuth();
  const [operateur, setOperateur] = useState(null);
  useEffect(() => { console_('moi').then((r) => setOperateur(!!r.operateur), () => setOperateur(false)); }, []);
  if (operateur === null) return <div className="plein-ecran"><Chargement /></div>;
  if (!operateur) return <Connexion inactif />;
  return <TableauConsole onDeconnexion={auth.deconnexion} />;
}

function TableauConsole({ onDeconnexion }) {
  const toast = useToast();
  const [liste, setListe] = useState(null);
  const [ouvrir, setOuvrir] = useState(false);
  const [resultat, setResultat] = useState(null);
  const [filtre, setFiltre] = useState('');
  const charger = () => console_('lister').then((r) => setListe(r.adherents), (e) => toast(e.message, 'erreur'));
  useEffect(() => { charger(); }, []);

  const basculer = async (a) => {
    const action = a.statut === 'suspendu' ? 'reactiver' : 'suspendre';
    if (action === 'suspendre' && !window.confirm(`Suspendre l'accès de ${a.societe} ? Tous ses comptes seront bloqués (ses données sont conservées).`)) return;
    try { await console_(action, { societe_id: a.societe_id }); toast(action === 'suspendre' ? 'Accès suspendu' : 'Accès réactivé'); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const changerFormule = async (a, formule) => {
    try { await console_('formule', { societe_id: a.societe_id, formule }); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };

  const visibles = (liste || []).filter((a) => !filtre || a.societe.toLowerCase().includes(filtre.toLowerCase()));
  const actifs7j = (liste || []).filter((a) => a.derniere_connexion && Date.now() - new Date(a.derniere_connexion) < 7 * 86400000).length;

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 18px' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
        <img src={MARQUE.logo} alt={MARQUE.appli} style={{ height: 46 }} />
        <div style={{ flex: 1 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>Console ProFusion</h1>
          <p className="discret" style={{ margin: 0 }}>Accès des adhérents à l’appli de gestion — usage uniquement, aucune donnée client ni chiffre.</p>
        </div>
        <Bouton variante="secondaire" onClick={charger}><RefreshCw size={16} /> Actualiser</Bouton>
        <Bouton onClick={() => setOuvrir(true)}><Plus size={16} /> Ouvrir un accès</Bouton>
        <button className="icone-btn" onClick={onDeconnexion} title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={18} /></button>
      </header>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <div className="carte" style={{ padding: '12px 18px' }}><strong style={{ fontSize: 22 }}>{liste?.length ?? '…'}</strong><div className="discret">adhérents équipés</div></div>
        <div className="carte" style={{ padding: '12px 18px' }}><strong style={{ fontSize: 22 }}>{liste ? actifs7j : '…'}</strong><div className="discret">connectés ces 7 jours</div></div>
        <div className="carte" style={{ padding: '12px 18px' }}><strong style={{ fontSize: 22 }}>{liste ? liste.filter((a) => a.statut === 'suspendu').length : '…'}</strong><div className="discret">accès suspendus</div></div>
        <input placeholder="Rechercher un adhérent…" value={filtre} onChange={(e) => setFiltre(e.target.value)} style={{ marginLeft: 'auto', minWidth: 240 }} />
      </div>

      <EnvoiReseau />

      <VoirComme />

      {!liste ? <Chargement /> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Adhérent</th><th>Formule</th><th>Ouvert le</th><th>Comptes actifs</th><th>Dernière connexion</th><th>Dossiers créés (30 j)</th><th>RDV planifiés (30 j)</th><th>Envois du mois</th><th>Connexions</th><th>Accès</th></tr></thead>
            <tbody>
              {visibles.length === 0 && <tr><td colSpan={10} className="discret">Aucun adhérent pour l’instant. Cliquez sur « Ouvrir un accès ».</td></tr>}
              {visibles.map((a) => (
                <tr key={a.societe_id}>
                  <td><strong>{a.societe}</strong><div className="discret">{a.contact_email || ''}</div></td>
                  <td>
                    <select value={a.formule || ''} onChange={(e) => changerFormule(a, e.target.value)} aria-label="Formule">
                      <option value="" disabled>—</option>
                      {Object.entries(FORMULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </td>
                  <td>{dateFr(a.ouvert_le)}</td>
                  <td>{a.comptes_actifs}</td>
                  <td>{a.derniere_connexion ? dateFr(a.derniere_connexion) : <span className="discret">jamais</span>}</td>
                  <td>{a.dossiers_30j}</td>
                  <td>{a.evenements_30j}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{a.envois_mois?.emails || 0} e-mails<div className="discret">{a.envois_mois?.sms || 0} SMS</div></td>
                  <td><EtatCnx nom="Revel'Home" c={a.connexions?.revelhome} /><EtatCnx nom="ProDevis" c={a.connexions?.prodevis} /></td>
                  <td><Bouton variante={a.statut === 'suspendu' ? 'primaire' : 'secondaire'} onClick={() => basculer(a)}>{a.statut === 'suspendu' ? 'Réactiver' : 'Suspendre'}</Bouton></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ouvrir && <OuvrirAcces onFermer={() => setOuvrir(false)} onOuvert={(r) => { setOuvrir(false); setResultat(r); charger(); }} />}
      {resultat && <AccesCree r={resultat} onFermer={() => setResultat(null)} />}

      <EquipeProfusion />
    </div>
  );
}

function OuvrirAcces({ onFermer, onOuvert }) {
  const toast = useToast();
  const [f, setF] = useState({ societe: '', siret: '', adresse: '', telephone: '', prenom: '', nom: '', email: '', formule: 'decouverte' });
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const choisirLogo = (e) => {
    const fichier = e.target.files?.[0];
    if (!fichier) return setF((x) => ({ ...x, logo: undefined }));
    if (fichier.size > 2_000_000) { e.target.value = ''; return toast('Logo trop lourd : 2 Mo au plus.', 'erreur'); }
    const lecteur = new FileReader();
    lecteur.onload = () => setF((x) => ({ ...x, logo: String(lecteur.result) }));
    lecteur.readAsDataURL(fichier);
  };
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    try { onOuvert(await console_('ouvrir', f)); } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <Modal titre="Ouvrir l’appli de gestion à un adhérent" onClose={onFermer}>
      <form className="formulaire" onSubmit={valider}>
        <Champ label="Société *" large><input id="co-soc" value={f.societe} onChange={set('societe')} required /></Champ>
        <Champ label="SIRET"><input id="co-siret" value={f.siret} onChange={set('siret')} /></Champ>
        <Champ label="Formule ProFusion">
          <select id="co-formule" value={f.formule} onChange={set('formule')}>{Object.entries(FORMULES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Champ>
        <Champ label="Adresse" large><input id="co-adr" value={f.adresse} onChange={set('adresse')} /></Champ>
        <Champ label="Prénom du dirigeant"><input id="co-prenom" value={f.prenom} onChange={set('prenom')} /></Champ>
        <Champ label="Nom du dirigeant"><input id="co-nom" value={f.nom} onChange={set('nom')} /></Champ>
        <Champ label="E-mail du dirigeant *" aide="Ce sera son identifiant de connexion."><input id="co-email" type="email" value={f.email} onChange={set('email')} required /></Champ>
        <Champ label="Téléphone"><input id="co-tel" value={f.telephone} onChange={set('telephone')} /></Champ>
        <Champ label="Logo de l’entreprise" large aide="PNG, JPEG ou WebP, 2 Mo au plus. Il apparaît dans son appli, ses documents et l’espace client dès la première connexion.">
          <input id="co-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={choisirLogo} />
        </Champ>
        <div className="actions-bas"><Bouton variante="secondaire" type="button" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" disabled={envoi}>{envoi ? 'Ouverture…' : 'Ouvrir l’accès'}</Bouton></div>
      </form>
    </Modal>
  );
}

function AccesCree({ r, onFermer }) {
  return (
    <Modal titre="Accès ouvert" onClose={onFermer}>
      <p>Le compte dirigeant est créé. Une invitation aux couleurs ProFusion vient d’être envoyée à <strong>{r.identifiant}</strong> : il clique sur le lien, choisit lui-même son mot de passe et arrive dans l’appli.</p>
      {r.logo ? <p>Le logo de l’entreprise est déjà en place dans son appli.</p> : <p className="discret">Pas de logo importé : l’adhérent pourra l’ajouter dans Paramètres › Ma société.</p>}
      <p className="discret">Aucun mot de passe n’est affiché ni transmis par ProFusion. Lien valable 24 h ; s’il expire, l’adhérent utilise « Mot de passe oublié ? » sur {r.site}.</p>
      <div className="actions-bas"><Bouton onClick={onFermer}>Terminé</Bouton></div>
    </Modal>
  );
}

/** Connexion d'un logiciel chez l'adhérent : branché, en erreur ou non — jamais la clé */
function EtatCnx({ nom, c }) {
  const ton = !c ? 'neutre' : c.statut === 'erreur' ? 'rouge' : c.statut === 'ok' ? 'vert' : 'info';
  const txt = !c ? 'non' : c.statut === 'erreur' ? 'erreur' : c.statut === 'ok' ? 'connecté' : 'clé saisie';
  return <div style={{ whiteSpace: 'nowrap', marginBottom: 2 }}><Badge ton={ton} title={c ? `depuis le ${dateFr(c.maj_le)}` : 'pas encore branché'}>{nom} : {txt}</Badge></div>;
}

const ROLES_DEMO = [
  ['direction', 'Dirigeant', 'Tout, y compris chiffres et rentabilité'],
  ['administration', 'Bureau', 'Dossiers, clients, planning, SAV'],
  ['responsable', 'Responsable', 'Comme le bureau + organisation des équipes'],
  ['commercial', 'Commercial', 'Ses clients, dossiers et devis'],
  ['metreur', 'Métreur', 'Ses métrages'],
  ['poseur', 'Poseur', 'Ses poses, SAV, tâches, pointage'],
  ['sous_traitant', 'Sous-traitant', 'Seulement ce qui lui est confié'],
];

/** Démo par rôle : l'appli telle que la voit chaque profil, dans la société de démonstration (données fictives) */
function VoirComme() {
  const toast = useToast();
  const [lien, setLien] = useState(null);
  const [encours, setEncours] = useState(null);
  const ouvrir = async (role) => {
    setEncours(role);
    try { const r = await console_('voir_comme', { role }); setLien({ ...r, libelle: ROLES_DEMO.find((x) => x[0] === role)[1] }); }
    catch (e) { toast(e.message, 'erreur'); }
    setEncours(null);
  };
  return (
    <div className="carte" style={{ marginBottom: 16 }}>
      <div className="carte-tete"><h2><Eye size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Voir l’appli comme…</h2><span className="discret">Société de démonstration, données fictives : testez et modifiez librement.</span></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {ROLES_DEMO.map(([k, l, d]) => <Bouton key={k} variante="secondaire" title={d} disabled={!!encours} onClick={() => ouvrir(k)}>{encours === k ? '…' : l}</Bouton>)}
      </div>
      {lien && (
        <Modal titre={`Démo — vue ${lien.libelle}`} onClose={() => setLien(null)} petit>
          <p>Le lien ouvre l’appli connectée en <strong>{lien.libelle}</strong> de la société de démonstration. Il est valable une fois, pendant 1 heure.</p>
          <p className="discret">Conseil : ouvrez-le dans une <strong>fenêtre de navigation privée</strong> pour garder la console ouverte ici. Dans une fenêtre normale, la démo remplace votre session et il faudra vous reconnecter à la console.</p>
          <div className="actions-bas">
            <Bouton variante="secondaire" onClick={() => navigator.clipboard?.writeText(lien.lien).then(() => toast('Lien copié : collez-le dans une fenêtre privée'), () => null)}><Copy size={16} /> Copier le lien</Bouton>
            <a className="btn btn-primaire" href={lien.lien} target="_blank" rel="noreferrer" onClick={() => setLien(null)}>Ouvrir ici</a>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Équipe ProFusion : comptes de la console (sans société, jamais d'accès aux données des adhérents) */
function EquipeProfusion() {
  const toast = useToast();
  const [equipe, setEquipe] = useState(null);
  const [ajout, setAjout] = useState(false);
  const [f, setF] = useState({ nom: '', email: '' });
  const [res, setRes] = useState(null);
  const charger = () => console_('equipe').then((r) => setEquipe(r.equipe), (e) => toast(e.message, 'erreur'));
  useEffect(() => { charger(); }, []); // eslint-disable-line
  const ajouter = async (e) => {
    e.preventDefault();
    try { setRes(await console_('equipe_ajouter', f)); setAjout(false); setF({ nom: '', email: '' }); charger(); } catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <div className="carte" style={{ marginTop: 16 }}>
      <div className="carte-tete"><h2><Users size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />Équipe ProFusion</h2><Bouton variante="secondaire" onClick={() => setAjout(true)}><Plus size={16} /> Ajouter</Bouton></div>
      {!equipe ? <Chargement /> : (
        <table><thead><tr><th>Nom</th><th>E-mail</th><th>Dernière connexion</th></tr></thead>
          <tbody>{equipe.map((m) => <tr key={m.email}><td>{m.nom}</td><td>{m.email}</td><td>{m.derniere_connexion ? dateFr(m.derniere_connexion) : <span className="discret">jamais</span>}</td></tr>)}</tbody></table>
      )}
      {ajout && (
        <Modal titre="Ajouter un membre de l’équipe ProFusion" onClose={() => setAjout(false)} petit>
          <form className="formulaire" onSubmit={ajouter}>
            <Champ label="Nom *" large><input id="eq-nom" value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} required /></Champ>
            <Champ label="E-mail *" large aide="Accès à la console et à la démo uniquement : aucune donnée d’adhérent."><input id="eq-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Champ>
            <div className="actions-bas"><Bouton type="submit">Créer l’accès</Bouton></div>
          </form>
        </Modal>
      )}
      {res && (
        <Modal titre="Accès créé" onClose={() => setRes(null)}>
          <p>Envoyez ce message à la personne (le lien sert à choisir son mot de passe, il n’est valable qu’une fois) :</p>
          <textarea readOnly rows={9} value={res.message} style={{ width: '100%' }} onFocus={(e) => e.target.select()} />
          <div className="actions-bas"><Bouton variante="secondaire" onClick={() => navigator.clipboard?.writeText(res.message).then(() => toast('Message copié'), () => null)}><Copy size={16} /> Copier</Bouton><Bouton onClick={() => setRes(null)}>Terminé</Bouton></div>
        </Modal>
      )}
    </div>
  );
}

/** Compte d'envoi du réseau : tous les e-mails et SMS des adhérents partent de là, à leur nom (rien à souscrire de leur côté) */
function EnvoiReseau() {
  const toast = useToast();
  const [etat, setEtat] = useState(null);
  const [cle, setCle] = useState('');
  const [exp, setExp] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const charger = () => console_('envoi_reseau').then((r) => { setEtat(r); setExp(r.expediteur || ''); }).catch(() => setEtat({}));
  useEffect(() => { charger(); }, []);
  const enregistrer = async (e) => {
    e.preventDefault(); setEnvoi(true);
    try {
      const r = await console_('envoi_reseau_regler', { cle: cle.trim() || undefined, expediteur: exp.trim() !== (etat?.expediteur || '') ? exp.trim() : undefined });
      setEtat(r); setCle(''); toast('Compte d’envoi enregistré');
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const pret = etat?.cle && etat?.expediteur;
  return (
    <div className="carte" style={{ marginBottom: 16 }}>
      <div className="carte-tete">
        <h2><Mail size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />E-mails et SMS des adhérents</h2>
        {etat && <Badge ton={pret ? 'vert' : 'orange'}>{pret ? 'Actif' : 'À activer'}</Badge>}
      </div>
      <p className="discret" style={{ marginTop: 0 }}>Les adhérents n’ont rien à souscrire : leurs e-mails et SMS partent du compte Brevo de ProFusion, au nom de leur entreprise. Les réponses de leurs clients arrivent dans leur propre boîte. L’adresse d’expédition doit être sur un domaine validé dans Brevo ; les SMS se paient en crédits sur ce compte.</p>
      <form className="formulaire" onSubmit={enregistrer}>
        <Champ label="Adresse d’expédition du réseau" aide="Exemple : notifications@ votre domaine. Le nom affiché sera celui de l’adhérent."><input id="reseau-exp" type="email" value={exp} onChange={(e) => setExp(e.target.value)} /></Champ>
        <Champ label={etat?.cle ? 'Remplacer la clé API Brevo' : 'Clé API Brevo du compte ProFusion'} aide="Rangée dans le coffre du serveur, jamais réaffichée. Brevo › SMTP et API › Clés API."><MotDePasse id="reseau-cle" autoComplete="off" value={cle} onChange={(e) => setCle(e.target.value)} placeholder={etat?.cle ? 'Clé enregistrée' : 'xkeysib-…'} /></Champ>
        <div className="actions-bas"><Bouton type="submit" chargement={envoi} disabled={!cle.trim() && exp.trim() === (etat?.expediteur || '')}>Enregistrer</Bouton></div>
      </form>
    </div>
  );
}
