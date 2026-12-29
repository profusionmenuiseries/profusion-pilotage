import { useEffect, useState } from 'react';
import { Link2, Trash2, RefreshCw, PlugZap } from 'lucide-react';
import { supabase, q, appelerFonction } from '../lib/supabase.js';
import { dateFr } from '../lib/format.js';
import { Bouton, Champ, Badge, useToast, useConfirm, MotDePasse } from './ui.jsx';

/**
 * Paramètres > Connexions : chaque société branche SES logiciels (Revel'Home, ProDevis).
 * Les clés partent dans le coffre chiffré du serveur ; l'appli ne peut plus jamais les relire ni les afficher.
 * Le cloisonnement est vérifié par la base (direction de la société uniquement).
 */
const SERVICES = [
  {
    id: 'revelhome',
    nom: "Revel'Home",
    role: 'Remontée automatique, toutes les heures, de vos projets Revel’Home : les clients signés deviennent des dossiers, les autres des contacts dans « Demandes ».',
    api: true,
    cle: 'Clé API Revel’Home',
    ou: 'Dans Revel’Home : Paramètres › API › Créer une clé (elle commence par rvh_ et n’est affichée qu’une fois).',
    identifiant: null,
  },
  {
    id: 'prodevis',
    nom: 'ProDevis (ELCIA)',
    role: 'Import de vos devis, commandes et factures ProDevis dans vos dossiers, sans ressaisie.',
    cle: 'Clé connecteur ProDevis',
    ou: 'Délivrée par ELCIA (service client ou votre conseiller commercial) pour connecter ProDevis à un logiciel partenaire.',
    identifiant: 'N° client ELCIA ou identifiant du connecteur (facultatif)',
  },
];

const BADGE = { enregistree: ['info', 'Clé enregistrée'], ok: ['vert', 'Connecté'], erreur: ['rouge', 'Erreur de connexion'] };

export default function Connexions({ agenceId }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [etat, setEtat] = useState(null);
  const charger = () => q(supabase.rpc('etat_connexions', { p_agence: agenceId || null }))
    .then((l) => setEtat(Object.fromEntries((l || []).map((x) => [x.service, x]))))
    .catch((e) => { setEtat({}); toast(e.message, 'erreur'); });
  useEffect(() => { charger(); }, [agenceId]); // eslint-disable-line

  return (
    <div className="pile">
      <div className="bandeau bandeau-info">
        Branchez ici les logiciels de votre société. Chaque clé est rangée dans le coffre chiffré du serveur : elle n’est plus jamais affichée,
        ni lisible depuis l’appli, et elle ne sert qu’à votre société. Seule la direction peut l’ajouter, la remplacer ou la retirer.
      </div>
      {SERVICES.map((s) => <CarteService key={s.id} s={s} etat={etat?.[s.id]} agenceId={agenceId} onChange={charger} toast={toast} confirmer={confirmer} />)}
    </div>
  );
}

function CarteService({ s, etat, agenceId, onChange, toast, confirmer }) {
  const [cle, setCle] = useState('');
  const [ident, setIdent] = useState('');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { setIdent(etat?.identifiant || ''); }, [etat?.identifiant]);
  const [ton, libelle] = etat ? BADGE[etat.statut] || BADGE.enregistree : ['orange', 'Pas encore branché'];

  const enregistrer = async (e) => {
    e.preventDefault();
    if (cle.trim().length < 8) { toast('La clé semble incomplète', 'erreur'); return; }
    setEnvoi(true);
    try {
      await q(supabase.rpc('enregistrer_connexion', { p_service: s.id, p_cle: cle.trim(), p_identifiant: ident.trim() || null, p_agence: agenceId || null }));
      setCle(''); toast(`Clé ${s.nom} enregistrée`); onChange();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const [action, setAction] = useState(null);
  const lancer = async (a) => {
    setAction(a);
    try {
      const r = await appelerFonction('revelhome', { action: a, agence_id: agenceId || null });
      if (a === 'tester') toast(r.ok ? r.message : `Échec : ${r.message}`, r.ok ? 'ok' : 'erreur');
      else toast(r.ok ? `${r.projets} projet(s) lus : ${r.crees} dossier(s) créé(s), ${r.mis_a_jour} mis à jour, ${r.contacts || 0} contact(s)${r.reste ? ' — la suite arrive à la prochaine synchronisation' : ''}` : `Échec : ${r.message}`, r.ok ? 'ok' : 'erreur');
      onChange();
    } catch (err) { toast(err.message, 'erreur'); }
    setAction(null);
  };
  const retirer = async () => {
    if (!(await confirmer(`Retirer la connexion ${s.nom} ? La clé sera effacée du coffre et la synchronisation s’arrêtera.`, { danger: true, libelle: 'Retirer' }))) return;
    try { await q(supabase.rpc('supprimer_connexion', { p_service: s.id, p_agence: agenceId || null })); toast('Connexion retirée'); onChange(); }
    catch (err) { toast(err.message, 'erreur'); }
  };

  return (
    <div className={`carte ${etat?.statut === 'ok' ? 'envois-etat ok' : ''}`}>
      <div className="carte-tete">
        <h2><Link2 size={18} style={{ verticalAlign: '-3px', marginRight: 6 }} />{s.nom}</h2>
        <Badge ton={ton}>{libelle}</Badge>
      </div>
      <p style={{ marginTop: 0 }}>{s.role}</p>
      {etat && (
        <dl className="infos">
          <dt>Clé enregistrée</dt><dd>•••• {etat.fin_cle} <span className="discret">le {dateFr(etat.maj_le)}</span></dd>
          {s.identifiant && <><dt>Identifiant</dt><dd>{etat.identifiant || '—'}</dd></>}
          {etat.dernier_test && <><dt>Dernier essai</dt><dd>{dateFr(etat.dernier_test)}{etat.message ? ` — ${etat.message}` : ''}</dd></>}
        </dl>
      )}
      {etat?.derniere_synchro && (
        <p className="discret">Dernière synchronisation le {dateFr(etat.derniere_synchro)}
          {etat.bilan_synchro ? ` : ${etat.bilan_synchro.projets || 0} projet(s) lus, ${etat.bilan_synchro.crees || 0} dossier(s) créé(s), ${etat.bilan_synchro.mis_a_jour || 0} mis à jour, ${etat.bilan_synchro.contacts || 0} contact(s)${(etat.bilan_synchro.erreurs || []).length ? `, ${etat.bilan_synchro.erreurs.length} erreur(s)` : ''}.` : '.'}</p>
      )}
      {etat && s.api && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Bouton type="button" variante="secondaire" chargement={action === 'tester'} onClick={() => lancer('tester')}><PlugZap size={16} /> Tester la connexion</Bouton>
          <Bouton type="button" variante="secondaire" chargement={action === 'synchroniser'} disabled={etat.statut !== 'ok'} onClick={() => lancer('synchroniser')}><RefreshCw size={16} /> Synchroniser maintenant</Bouton>
        </div>
      )}
      {etat?.statut === 'enregistree' && s.api && <p className="discret">Cliquez sur « Tester la connexion » : si la clé est acceptée, la synchronisation automatique démarre.</p>}
      {etat?.statut === 'enregistree' && !s.api && (
        <p className="discret">La clé est prête. La synchronisation automatique s’activera dès que le branchement {s.nom} sera finalisé par l’équipe ; en attendant, rien ne change dans votre fonctionnement actuel.</p>
      )}
      <form className="formulaire" style={{ marginTop: 12 }} onSubmit={enregistrer}>
        <Champ label={etat ? `Remplacer la ${s.cle.toLowerCase()}` : s.cle} aide={s.ou}>
          <MotDePasse id={`cle-${s.id}`} autoComplete="off" spellCheck={false} value={cle} onChange={(e) => setCle(e.target.value)} placeholder="Collez la clé ici" />
        </Champ>
        {s.identifiant && (
          <Champ label={s.identifiant}>
            <input id={`ident-${s.id}`} autoComplete="off" maxLength={120} value={ident} onChange={(e) => setIdent(e.target.value)} />
          </Champ>
        )}
        <div className="champ champ-large" style={{ flexDirection: 'row', gap: 8 }}>
          <Bouton type="submit" chargement={envoi} disabled={!cle.trim()}>Enregistrer la clé</Bouton>
          {etat && <Bouton type="button" variante="secondaire" onClick={retirer}><Trash2 size={16} /> Retirer</Bouton>}
        </div>
      </form>
    </div>
  );
}
