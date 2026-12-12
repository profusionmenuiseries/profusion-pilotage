import { useEffect, useState } from 'react';
import { Link2, Trash2 } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { dateFr } from '../lib/format.js';
import { Bouton, Champ, Badge, useToast, useConfirm } from './ui.jsx';

/**
 * Paramètres > Connexions : chaque société branche SES logiciels (Revel'Home, ProDevis).
 * Les clés partent dans le coffre chiffré du serveur ; l'appli ne peut plus jamais les relire ni les afficher.
 * Le cloisonnement est vérifié par la base (direction de la société uniquement).
 */
const SERVICES = [
  {
    id: 'revelhome',
    nom: "Revel'Home",
    role: 'Remontée automatique des clients signés (et des contacts) depuis votre espace Revel’Home.',
    cle: 'Clé API Revel’Home',
    ou: 'Fournie par Revel’Home (votre interlocuteur ou votre espace pro, rubrique API / intégrations).',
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
      {etat?.statut === 'enregistree' && (
        <p className="discret">La clé est prête. La synchronisation automatique s’activera dès que le branchement {s.nom} sera finalisé par l’équipe ; en attendant, rien ne change dans votre fonctionnement actuel.</p>
      )}
      <form className="formulaire" style={{ marginTop: 12 }} onSubmit={enregistrer}>
        <Champ label={etat ? `Remplacer la ${s.cle.toLowerCase()}` : s.cle} aide={s.ou}>
          <input id={`cle-${s.id}`} type="password" autoComplete="off" spellCheck={false} value={cle} onChange={(e) => setCle(e.target.value)} placeholder="Collez la clé ici" />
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
