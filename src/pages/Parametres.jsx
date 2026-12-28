import { MARQUE, estProfusion } from '../lib/marque.js';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { UserPlus, KeyRound, Database, Trash2, Plus, Send } from 'lucide-react';
import { supabase, q, appelerFonction } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { ROLES, ETAPES, faitCommercial } from '../lib/constantes.js';
import { supprimerDemo } from '../lib/donnees.js';
import { nomComplet, dateFr } from '../lib/format.js';
import { Bouton, Champ, Modal, Chargement, EnTete, Onglets, Badge, useToast, useConfirm, Avatar } from '../components/ui.jsx';
import CatalogueToiles from './CatalogueToiles.jsx';
import { IntervenantsExternes, EquipesPose } from '../components/Intervenants.jsx';
import { ModelesPlanning } from '../components/ModelesPlanning.jsx';
import Connexions from '../components/Connexions.jsx';

/** Profils proposés à la création d'un compte, du plus large au plus restreint */
const PROFILS = [
  ['direction', 'Admin (direction)', 'Voit et règle tout, y compris les chiffres.'],
  ['administration', 'Bureau / administration', 'Tous les dossiers, clients, planning et SAV de l’agence.'],
  ['responsable', 'Responsable d’agence', 'Comme le bureau, et il organise les équipes.'],
  ['commercial', 'Commercial', 'Ses clients, ses dossiers et ses devis.'],
  ['metreur', 'Métreur', 'Ses métrages et les dossiers qui lui sont confiés.'],
  ['poseur', 'Poseur / technicien', 'Ses poses, ses SAV, ses tâches et son pointage.'],
  ['sous_traitant', 'Sous-traitant', 'Uniquement les chantiers et SAV qui lui sont confiés.'],
];
const ACCES = [
  ['Tous les dossiers et clients', ['direction', 'administration', 'responsable']],
  ['Ses propres clients et dossiers', ['direction', 'administration', 'responsable', 'commercial']],
  ['Les chantiers, rendez-vous et SAV qui lui sont confiés', ['direction', 'administration', 'responsable', 'commercial', 'metreur', 'poseur', 'sous_traitant']],
  ['Planning de toute l’équipe', ['direction', 'administration', 'responsable', 'commercial']],
  ['Carte des chantiers', ['direction', 'administration', 'responsable', 'commercial', 'metreur', 'poseur', 'sous_traitant']],
  ['Pointage des heures', ['direction', 'administration', 'responsable', 'commercial', 'metreur', 'poseur']],
  ['Reste à payer du client sur ses chantiers (QR code, encaissement sur place)', ['direction', 'administration', 'responsable', 'commercial', 'metreur', 'poseur', 'sous_traitant']],
  ['Faire signer le PV et l’attestation de fin de travaux', ['direction', 'administration', 'responsable', 'commercial', 'metreur', 'poseur', 'sous_traitant']],
  ['Prix d’achat, marges, rentabilité, trésorerie', ['direction']],
  ['Comptes et paramètres', ['direction']],
];

const SPECIALITES = ['Commercial', 'Menuiserie PVC', 'Menuiserie alu', 'Baies / grandes dimensions', 'Portes d’entrée', 'Portes de garage', 'Volets roulants', 'Motorisation / électricité', 'Stores / BSO', 'Pergolas', 'Portails / clôtures', 'SAV / dépannage', 'Métrage', 'Nacelle / CACES'];

/** Société (agence) dont on règle les paramètres : chaque agence est une entreprise distincte */
const CibleCtx = createContext(null);
const useCible = () => useContext(CibleCtx);
const majReglages = (agence, valeurs) => q(supabase.rpc('enregistrer_reglages', { p_agence: agence, p_valeurs: valeurs }));

export default function Parametres() {
  const { estReseau, agences, agenceActive, setAgenceActive, profil } = useAuth();
  const cible = agenceActive || profil.agence_id || agences?.[0]?.id || null;
  // Le gérant d'une société franchisée règle sa société et son équipe ; le reste est commun au réseau
  const onglets = estReseau
    ? [['societe', 'Ma société'], ['finances', 'Objectifs et finances'], ['revelhome', "Revel'Home"], ['connexions', 'Connexions'], ['envois', 'E-mails et SMS'], ['client', 'Espace client'], ['rdv', 'RDV en ligne'], ['equipe', 'Accès et équipe'], ['agences', 'Sociétés du réseau'], ['parcours', 'Parcours des dossiers'], ['toiles', 'Catalogue de toiles'], ['automatisations', 'Automatisations'], ['rapports', 'Rapports'], ['donnees', 'Données']]
    : estProfusion
      // ProFusion : chaque dirigeant règle ses propres envois et automatisations (contrôle en base : direction de SA société)
      ? [['societe', 'Ma société'], ['finances', 'Objectifs et finances'], ['envois', 'E-mails et SMS'], ['client', 'Espace client'], ['automatisations', 'Automatisations'], ['revelhome', "Revel'Home"], ['connexions', 'Connexions'], ['equipe', 'Accès et équipe']]
      : [['societe', 'Ma société'], ['revelhome', "Revel'Home"], ['connexions', 'Connexions'], ['equipe', 'Accès et équipe']];
  const [onglet, setOnglet] = useState('societe');
  return (
    <div>
      <EnTete titre="Paramètres" sousTitre={estReseau ? 'Administration du réseau. Chaque modification est historisée.' : 'Réglages de votre société : vos données ne sont visibles que par votre équipe.'} />
      {agences?.length > 1 && (
        <div className="carte" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <strong>Société réglée :</strong>
          <select id="param-agence" value={cible || ''} onChange={(e) => setAgenceActive(e.target.value)}>{agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select>
          <span className="discret">Chaque agence est une entreprise distincte : ses réglages (société, objectifs, finances, espace client, RDV en ligne, automatisations, rapports) ne concernent qu’elle.</span>
        </div>
      )}
      <Onglets valeur={onglet} onChange={setOnglet} options={onglets} />
      <CibleCtx.Provider value={cible}>
      {onglet === 'societe' && <MaSociete />}
      {onglet === 'finances' && <Finances />}
      {onglet === 'revelhome' && <SynchroRevelhome key={cible} agenceId={estReseau ? cible : null} nomAgence={agences?.find((x) => x.id === cible)?.nom} />}
      {onglet === 'connexions' && <Connexions key={cible} agenceId={cible} />}
      {onglet === 'envois' && <EnvoisEmailSms />}
      {onglet === 'client' && <EspaceClientParam />}
      {onglet === 'rdv' && <RdvEnLigne />}
      {onglet === 'equipe' && <Equipe />}
      {onglet === 'agences' && <Agences />}
      {onglet === 'automatisations' && <Automatisations />}
      {onglet === 'rapports' && <ParamRapports />}
      {onglet === 'parcours' && <Parcours />}
      {onglet === 'donnees' && <Donnees />}
      {onglet === 'toiles' && <CatalogueToiles />}
      </CibleCtx.Provider>
    </div>
  );
}

/* ---------- Ma société (propre à chaque agence / société franchisée) ---------- */
function MaSociete() {
  const toast = useToast();
  const { profil, estReseau } = useAuth();
  const agence = useCible();
  const { data, recharger } = useDonnees(() => (agence ? q(supabase.from('parametres_agence').select('*').eq('agence_id', agence).maybeSingle()) : Promise.resolve(null)), [agence]);
  const [f, setF] = useState({});
  useEffect(() => setF(data || {}), [data]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async (e) => {
    e.preventDefault();
    const champs = ['raison_sociale', 'adresse', 'telephone', 'email', 'siret', 'iban', 'bic', 'titulaire_compte', 'lien_paiement', 'cgv', 'email_expediteur', 'message_relance_devis'];
    const ligne = { agence_id: agence, ...Object.fromEntries(champs.map((k) => [k, f[k] ? String(f[k]).trim() : null])), acompte_pct: f.acompte_pct === '' || f.acompte_pct == null ? null : Number(String(f.acompte_pct).replace(',', '.')), attestation_tva_actif: !!f.attestation_tva_actif, updated_at: new Date().toISOString() };
    try { await q(supabase.from('parametres_agence').upsert(ligne, { onConflict: 'agence_id' })); toast('Réglages de la société enregistrés'); recharger(); } catch (err) { toast(err.message, 'erreur'); }
  };
  const champ = (k, l, aide, large) => <Champ label={l} aide={aide} large={large}><input id={`ms-${k}`} value={f[k] ?? ''} onChange={set(k)} /></Champ>;
  return (
    <form className="carte formulaire" onSubmit={enregistrer}>
      <div className="separateur champ-large" style={{ borderTop: 0, paddingTop: 0 }}>Identité (documents et espace client)</div>
      {champ('raison_sociale', 'Raison sociale')}
      {champ('siret', 'SIRET')}
      {champ('adresse', 'Adresse', null, true)}
      {champ('telephone', 'Téléphone')}
      {champ('email', 'E-mail de contact')}
      {estProfusion && <LogoSociete agence={agence} logo={f.reglages?.logo_url} onFini={recharger} />}
      {estProfusion && agence && <LiensPublics agence={agence} />}
      <div className="separateur champ-large">Règlements des clients</div>
      {champ('titulaire_compte', 'Titulaire du compte')}
      {champ('bic', 'BIC')}
      {champ('iban', 'IBAN (QR code de virement, espace client)', null, true)}
      {champ('lien_paiement', 'Lien de paiement par carte (facultatif)', 'SumUp, Stripe, Qonto, PayPal…', true)}
      <Champ label="Acompte demandé à la signature (%)"><input id="ms-acompte" inputMode="decimal" value={f.acompte_pct ?? ''} onChange={set('acompte_pct')} /></Champ>
      <label className="champ champ-case"><input type="checkbox" id="ms-att" checked={!!f.attestation_tva_actif} onChange={(e) => setF({ ...f, attestation_tva_actif: e.target.checked })} /> <span>Attestation de TVA réduite signée avec le devis</span></label>
      <div className="separateur champ-large">Communication avec les clients</div>
      {estProfusion
        ? champ('email_expediteur', 'Adresse qui reçoit les réponses de vos clients', 'Vos e-mails partent au nom de votre entreprise ; quand un client répond, sa réponse arrive ici. Laissée vide : l’e-mail de contact.', true)
        : champ('email_expediteur', 'Adresse d’envoi des e-mails aux clients', null, true)}
      <Champ label="Message de relance des devis (facultatif)" large><textarea id="ms-msg" rows={3} value={f.message_relance_devis || ''} onChange={set('message_relance_devis')} /></Champ>
      <Champ label="Conditions générales de vente" large aide="Acceptées par le client lors de la signature en ligne."><textarea id="ms-cgv" rows={5} value={f.cgv || ''} onChange={set('cgv')} /></Champ>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}

/* Logo de la société : affiché dans l'appli, l'espace client, les e-mails et les documents signés */
function LogoSociete({ agence, logo, onFini }) {
  const toast = useToast();
  const [envoi, setEnvoi] = useState(false);
  const deposer = async (e) => {
    const fichier = e.target.files?.[0];
    if (!fichier || !agence) return;
    if (!/^image\/(png|jpeg|webp)$/.test(fichier.type)) return toast('Logo au format PNG, JPG ou WebP', 'erreur');
    if (fichier.size > 2 * 1024 * 1024) return toast('Logo trop lourd (2 Mo maximum)', 'erreur');
    setEnvoi(true);
    try {
      const chemin = `${agence}/logo-${Date.now()}.${fichier.type.split('/')[1]}`;
      const { error } = await supabase.storage.from('logos').upload(chemin, fichier, { upsert: true, contentType: fichier.type });
      if (error) throw error;
      const url = supabase.storage.from('logos').getPublicUrl(chemin).data.publicUrl;
      await q(majReglages(agence, { logo_url: url }));
      toast('Logo enregistré'); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <Champ label="Logo de la société" large aide="PNG ou JPG, fond transparent ou blanc de préférence.">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {logo && <img src={logo} alt="Logo" style={{ maxHeight: 56, maxWidth: 200, objectFit: 'contain', background: '#fff', borderRadius: 6, padding: 4 }} />}
        <input id="ms-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={deposer} disabled={envoi} />
      </div>
    </Champ>
  );
}

/* Liens publics propres à la société : à mettre sur son site, sa fiche Google, ses réseaux */
function LiensPublics({ agence }) {
  const toast = useToast();
  const base = window.location.origin;
  const liens = [['Formulaire de demande de devis', `${base}/demande?agence=${agence}`], ['Prise de rendez-vous en ligne', `${base}/rendez-vous?agence=${agence}`]];
  const copier = (u) => navigator.clipboard?.writeText(u).then(() => toast('Lien copié'), () => null);
  return (
    <div className="champ champ-large">
      <span className="champ-label">Vos liens publics (site internet, fiche Google, réseaux sociaux)</span>
      {liens.map(([l, u]) => (
        <div key={u} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <span style={{ minWidth: 230 }}>{l}</span>
          <input readOnly value={u} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
          <Bouton type="button" variante="secondaire" onClick={() => copier(u)}>Copier</Bouton>
        </div>
      ))}
    </div>
  );
}

function useParametres() {
  const cible = useCible();
  return useDonnees(() => q(supabase.rpc('parametres_de', { p_agence: cible })), [cible]);
}

function Finances() {
  const toast = useToast();
  const { data, recharger } = useParametres();
  const cible = useCible();
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF(data); }, [data]);
  if (!f) return <Chargement />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const n = (v) => (v === '' || v === null ? null : Number(String(v).replace(',', '.')));
  const enregistrer = async (e) => {
    e.preventDefault();
    try {
      await q(majReglages(cible, {
        objectif_ca_annuel: n(f.objectif_ca_annuel) || 0, objectif_prudent: n(f.objectif_prudent) || 0, objectif_ambitieux: n(f.objectif_ambitieux) || 0,
        taux_marge_cible: n(f.taux_marge_cible) || 0, charges_fixes_mensuelles: n(f.charges_fixes_mensuelles) || 0, tresorerie_disponible: n(f.tresorerie_disponible),
        tresorerie_date: f.tresorerie_date || null, cout_horaire_defaut: n(f.cout_horaire_defaut) || 0, seuil_vert: n(f.seuil_vert) || 0, seuil_orange: n(f.seuil_orange) || 0,
        quote_part_frais_generaux: n(f.quote_part_frais_generaux) || 0, delai_relance_devis_jours: n(f.delai_relance_devis_jours) || 7, horaires_travail: f.horaires_travail,
      }));
      toast('Paramètres enregistrés — les indicateurs sont recalculés'); recharger();
    } catch (err) { toast(err.message, 'erreur'); }
  };
  const champ = (k, l, aide) => <Champ label={l} aide={aide}><input id={`p-${k}`} inputMode="decimal" value={f[k] ?? ''} onChange={set(k)} /></Champ>;
  return (
    <form className="carte formulaire" onSubmit={enregistrer}>
      <div className="separateur champ-large" style={{ borderTop: 0, paddingTop: 0 }}>Objectifs de chiffre d’affaires (HT)</div>
      {champ('objectif_ca_annuel', 'Objectif annuel (scénario réaliste)', `Objectif mensuel : ${(Number(f.objectif_ca_annuel) / 12).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })}`)}
      {champ('taux_marge_cible', 'Taux de marge souhaité (%)')}
      {champ('objectif_prudent', 'Scénario prudent')}
      {champ('objectif_ambitieux', 'Scénario ambitieux')}
      <div className="separateur champ-large">Charges et trésorerie</div>
      {champ('charges_fixes_mensuelles', 'Charges fixes mensuelles (€)', 'Loyer, salaires administratifs, véhicules, assurances, logiciels…')}
      {champ('quote_part_frais_generaux', 'Quote-part de frais généraux par chantier (% du PV)')}
      {champ('tresorerie_disponible', 'Trésorerie disponible (€)')}
      <Champ label="Trésorerie à la date du"><input id="p-tdate" type="date" value={f.tresorerie_date || ''} onChange={set('tresorerie_date')} /></Champ>
      <div className="separateur champ-large">Rentabilité et main-d’œuvre</div>
      {champ('cout_horaire_defaut', 'Coût horaire chargé par défaut (€ / h)', 'Utilisé si le collaborateur n’a pas de coût horaire propre.')}
      {champ('delai_relance_devis_jours', 'Délai de relance des devis (jours)')}
      {champ('seuil_vert', 'Seuil vert : taux de marge ≥ (%)')}
      {champ('seuil_orange', 'Seuil orange : taux de marge ≥ (%)', 'En dessous : rouge (rentabilité insuffisante).')}
      <Champ label="Horaires de travail" large><input id="p-horaires" value={f.horaires_travail || ''} onChange={set('horaires_travail')} /></Champ>
      <p className="discret champ-large">Coordonnées bancaires, CGV et expéditeur des e-mails : onglet « Ma société » (propres à chaque société).</p>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}


/** Comptes jamais ouverts (aucune connexion) : statut lu côté serveur, réservé à la direction. */
function useStatutsConnexion(ids) {
  const cle = (ids || []).filter(Boolean).sort().join(',');
  const { data, recharger } = useDonnees(() => (cle ? appelerFonction('gestion-utilisateurs', { action: 'statuts', ids: cle.split(',') }).then((r) => r?.statuts || {}).catch(() => ({})) : Promise.resolve({})), [cle]);
  return [data || {}, recharger];
}

function EtatAcces({ u, statut, onFait }) {
  const toast = useToast();
  const [envoi, setEnvoi] = useState(false);
  if (!u.actif) return <Badge>Inactif</Badge>;
  if (!statut?.jamais) return <Badge ton="vert">Actif</Badge>;
  const reinviter = async () => {
    setEnvoi(true);
    try {
      const r = await appelerFonction('gestion-utilisateurs', { action: 'reinviter', id: u.id, origine: window.location.origin });
      toast(`Invitation renvoyée à ${r.email}${r.sms ? ' (et prévenu par SMS)' : ''}`);
      onFait?.();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <Badge ton="soleil">Jamais connecté</Badge>
      <Bouton taille="petit" variante="secondaire" icone={Send} onClick={reinviter} disabled={envoi}>{envoi ? 'Envoi…' : 'Renvoyer l’invitation'}</Bouton>
      <Bouton taille="petit" variante="fantome" disabled={envoi} onClick={async () => {
        const tel = window.prompt(`Envoyer l’identifiant et le lien de création du mot de passe de ${u.prenom || ''} ${u.nom || ''} par SMS au numéro :`, u.telephone || '');
        if (!tel) return;
        setEnvoi(true);
        try { await appelerFonction('gestion-utilisateurs', { action: 'reinviter', id: u.id, origine: window.location.origin, telephone: tel }); toast(`SMS envoyé au ${tel}`); onFait?.(); } catch (e) { toast(e.message, 'erreur'); }
        setEnvoi(false);
      }}>Par SMS…</Bouton>
      {statut.invite_le && <span className="discret" style={{ fontSize: '.78rem' }}>relancé le {new Date(statut.invite_le).toLocaleDateString('fr-FR')}</span>}
    </span>
  );
}

function Equipe() {
  const { equipe, recharger, profil } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const { data: agences } = useDonnees(() => q(supabase.from('agences').select('*').order('nom')), []);
  const { data: couts } = useDonnees(() => q(supabase.from('profils_couts').select('*')), [equipe]);
  const coutDe = Object.fromEntries((couts || []).map((c) => [c.id, c.cout_horaire_charge]));
  // Les gérants et équipes des sociétés franchisées se gèrent dans « Sociétés du réseau », pas ici
  const socDe = (ag) => agences?.find((a) => a.id === ag)?.societe_id;
  const maSoc = socDe(profil.agence_id);
  const membres = agences ? equipe.filter((u) => !u.agence_id || !maSoc || socDe(u.agence_id) === maSoc) : equipe;
  const [creation, setCreation] = useState(false);
  const [edit, setEdit] = useState(null);
  const [mdp, setMdp] = useState(null);
  const [statuts, rechargerStatuts] = useStatutsConnexion(membres.map((u) => u.id));
  const basculer = async (u) => {
    if (!(await confirmer(u.actif ? `Désactiver le compte de ${nomComplet(u)} ? Il ne pourra plus se connecter (ses données sont conservées).` : `Réactiver le compte de ${nomComplet(u)} ?`, { danger: u.actif, libelle: u.actif ? 'Désactiver' : 'Réactiver' }))) return;
    try { await appelerFonction('gestion-utilisateurs', { action: 'activer', id: u.id, actif: !u.actif }); toast(u.actif ? 'Compte désactivé' : 'Compte réactivé'); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const reinitMfa = async (u) => {
    if (!(await confirmer(`Réinitialiser la double authentification de ${nomComplet(u)} ? À sa prochaine connexion, il devra la réactiver en scannant un nouveau QR code.`, { libelle: 'Réinitialiser' }))) return;
    try { await appelerFonction('gestion-utilisateurs', { action: 'reinitialiser_mfa', user_id: u.id }); toast('Double authentification réinitialisée'); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="pile">
      <div className="page-actions"><Bouton icone={UserPlus} onClick={() => setCreation(true)}>Ajouter un collaborateur</Bouton></div>
      <div className="carte">
        <div className="carte-tete"><h2>Qui voit quoi</h2><span className="discret">Les droits sont appliqués par la base de données : un poseur ne peut pas voir un prix, même en cherchant.</span></div>
        <div className="table-zone matrice-acces"><table>
          <thead><tr><th />{PROFILS.map(([k, t]) => <th key={k} className="centre">{t.replace(' (direction)', '').replace(' / technicien', '').replace(' / administration', '')}</th>)}</tr></thead>
          <tbody>{ACCES.map(([l, roles]) => <tr key={l}><td>{l}</td>{PROFILS.map(([k]) => <td key={k} className="centre">{roles.includes(k) ? <span className="oui" aria-label="oui">●</span> : <span className="non" aria-label="non">–</span>}</td>)}</tr>)}</tbody>
        </table></div>
        <p className="discret" style={{ marginBottom: 0 }}>Pour le bureau et les commerciaux, vous pouvez ouvrir les chiffres au cas par cas avec la case « Accès aux chiffres » (bouton Modifier).</p>
      </div>
      <div className="table-zone">
        <table>
          <thead><tr><th>Collaborateur</th><th>Profil</th><th>Agence</th><th>Contrat</th><th className="num">Coût horaire chargé</th><th>Accès aux chiffres</th><th>État</th><th /></tr></thead>
          <tbody>{membres.map((u) => (
            <tr key={u.id}>
              <td><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar p={u} /><div><strong>{nomComplet(u)}</strong><div className="discret">{u.email}</div></div></div></td>
              <td>{ROLES[u.role]}</td><td>{agences?.find((a) => a.id === u.agence_id)?.nom || '—'}</td><td>{u.contrat_heures} h</td>
              <td className="num">{coutDe[u.id] ? `${coutDe[u.id]} €` : <span className="discret">défaut</span>}</td>
              <td>{u.role === 'direction' || u.acces_chiffres ? <Badge ton="soleil">Oui</Badge> : <span className="discret">Non</span>}</td>
              <td><EtatAcces u={u} statut={statuts[u.id]} onFait={rechargerStatuts} /></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <Bouton taille="petit" variante="secondaire" onClick={() => setEdit({ ...u, cout_horaire_charge: coutDe[u.id] ?? '' })}>Modifier</Bouton>{' '}
                <Bouton taille="petit" variante="fantome" icone={KeyRound} onClick={() => setMdp(u)} aria-label="Mot de passe" title="Identifiant et mot de passe" />{' '}
                {u.id !== profil.id && <Bouton taille="petit" variante="fantome" onClick={() => basculer(u)}>{u.actif ? 'Désactiver' : 'Réactiver'}</Bouton>}
                {estProfusion && u.id !== profil.id && (u.role === 'direction' || u.acces_chiffres) && <Bouton taille="petit" variante="fantome" onClick={() => reinitMfa(u)}>Réinit. double authentification</Bouton>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <ModelesPlanning />
      <EquipesPose actifs={(equipe || []).filter((u) => u.actif !== false)} />
      <IntervenantsExternes />
      <p className="discret">Chaque collaborateur se connecte avec son e-mail et son mot de passe personnel. Les droits sont appliqués par la base de données elle-même. Les chiffres (prix, coûts, marges, factures, trésorerie, objectifs, coûts horaires) ne sont visibles que par la direction et les collaborateurs à qui vous donnez « accès aux chiffres ». Un poseur ne voit que ses chantiers, ses SAV, ses tâches et son pointage.</p>
      {creation && <Modal titre="Nouveau collaborateur" onClose={() => setCreation(false)}><FormCollaborateur agences={(agences || []).filter((a) => !maSoc || a.societe_id === maSoc)} onFini={() => { setCreation(false); recharger(); }} /></Modal>}
      {edit && <Modal titre={`Modifier ${nomComplet(edit)}`} onClose={() => setEdit(null)}><FormCollaborateur u={edit} agences={agences || []} onFini={() => { setEdit(null); recharger(); }} /></Modal>}
      {mdp && <Modal titre={`Identifiant et mot de passe — ${nomComplet(mdp)}`} onClose={() => setMdp(null)} petit><FormMdp u={mdp} onFini={() => setMdp(null)} /></Modal>}
    </div>
  );
}

function FormCollaborateur({ u, agences, onFini }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ prenom: '', nom: '', email: '', telephone: '', role: 'poseur', contrat_heures: 35, cout_horaire_charge: '', agence_id: agences[0]?.id || '', couleur: '#F2B832', mot_de_passe: '', specialites: [], acces_chiffres: false, ...(u || {}) }));
  const [envoi, setEnvoi] = useState(false);
  const [cree, setCree] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault();
    if (!u && f.mot_de_passe !== f.mot_de_passe.trim()) return toast('Le mot de passe commence ou finit par un espace : retirez-le.', 'erreur');
    if (f.role !== 'direction' && !f.agence_id) return toast('Choisissez l’agence de ce collaborateur : sans agence, il verrait toutes les agences.', 'erreur');
    setEnvoi(true);
    try {
      const cout = f.cout_horaire_charge === '' || f.cout_horaire_charge === null ? null : Number(String(f.cout_horaire_charge).replace(',', '.'));
      if (u) {
        await q(supabase.from('profils').update({ prenom: f.prenom, nom: f.nom, telephone: f.telephone || null, role: f.role, contrat_heures: Number(f.contrat_heures), cout_horaire_charge: cout, agence_id: f.agence_id || null, couleur: f.couleur, specialites: f.specialites, acces_chiffres: f.role === 'direction' || !!f.acces_chiffres }).eq('id', u.id));
        toast('Collaborateur modifié');
      } else {
        const r = await appelerFonction('gestion-utilisateurs', { action: 'creer', agence_id: f.agence_id || null, email: f.email, mot_de_passe: f.mot_de_passe, prenom: f.prenom, nom: f.nom, role: f.role, telephone: f.telephone, contrat_heures: Number(f.contrat_heures), cout_horaire_charge: cout });
        await q(supabase.from('profils').update({ agence_id: f.agence_id || null, couleur: f.couleur, specialites: f.specialites, acces_chiffres: f.role === 'direction' || !!f.acces_chiffres }).eq('id', r.id));
        setEnvoi(false);
        return setCree({ prenom: f.prenom, email: f.email.trim().toLowerCase(), mot_de_passe: f.mot_de_passe, telephone: f.telephone });
      }
      onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  if (cree) return <IdentifiantsCrees {...cree} onFini={onFini} />;
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Prénom *"><input id="u-prenom" value={f.prenom} onChange={set('prenom')} required /></Champ>
      <Champ label="Nom *"><input id="u-nom" value={f.nom} onChange={set('nom')} required /></Champ>
      {!u && <Champ label="E-mail (identifiant) *"><input id="u-email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={f.email} onChange={set('email')} required /></Champ>}
      {!u && <Champ label="Mot de passe provisoire *" aide="8 caractères minimum"><input id="u-mdp" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={f.mot_de_passe} onChange={set('mot_de_passe')} minLength={8} required /></Champ>}
      <Champ label="Téléphone"><input id="u-tel" type="tel" value={f.telephone || ''} onChange={set('telephone')} /></Champ>
      <div className="champ champ-large"><span className="champ-label">Ce que cette personne fait</span>
        <div className="choix-role" role="radiogroup" aria-label="Profil">
          {PROFILS.map(([k, titre, resume]) => (
            <label key={k} className={f.role === k ? 'choisi' : ''}><input type="radio" name="u-role" value={k} checked={f.role === k} onChange={() => setF({ ...f, role: k, acces_chiffres: k === 'direction' ? true : ['poseur', 'metreur', 'sous_traitant'].includes(k) ? false : f.acces_chiffres })} /><strong>{titre}</strong><small>{resume}</small></label>
          ))}
        </div>
      </div>
      <Champ label={f.role === 'direction' ? 'Agence' : 'Agence *'} aide={f.role === 'direction' ? 'La direction voit toutes les agences.' : 'La personne ne verra que les dossiers, clients, planning et chiffres de cette agence.'}><select id="u-agence" value={f.agence_id || ''} onChange={set('agence_id')} required={f.role !== 'direction'}><option value="">{f.role === 'direction' ? 'Toutes' : '— Choisir —'}</option>{agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></Champ>
      <Champ label="Contrat"><select id="u-contrat" value={f.contrat_heures} onChange={set('contrat_heures')}><option value={35}>35 h</option><option value={39}>39 h</option></select></Champ>
      {!['poseur', 'metreur', 'sous_traitant'].includes(f.role) && <label className="champ champ-large champ-case"><input type="checkbox" id="u-chiffres" checked={f.role === 'direction' || !!f.acces_chiffres} disabled={f.role === 'direction'} onChange={(e) => setF({ ...f, acces_chiffres: e.target.checked })} /> <span><strong>Accès aux chiffres</strong> — prix, marges, rentabilité, factures, trésorerie, objectifs (toujours actif pour la direction)</span></label>}
      <Champ label="Coût horaire chargé (€)" aide="Vide = coût par défaut des paramètres"><input id="u-cout" inputMode="decimal" value={f.cout_horaire_charge ?? ''} onChange={set('cout_horaire_charge')} /></Champ>
      <div className="champ champ-large"><span className="champ-label">Spécialités</span><div className="puces-choix">{SPECIALITES.map((k) => <button type="button" key={k} className={(f.specialites || []).includes(k) ? 'choisi' : ''} onClick={() => setF({ ...f, specialites: (f.specialites || []).includes(k) ? f.specialites.filter((x) => x !== k) : [...(f.specialites || []), k] })}>{k}</button>)}</div></div>
      <Champ label="Couleur dans le planning"><input id="u-couleur" type="color" value={f.couleur || '#F2B832'} onChange={set('couleur')} style={{ height: 40, padding: 2 }} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{u ? 'Enregistrer' : 'Créer le compte'}</Bouton></div>
    </form>
  );
}

function FormMdp({ u, onFini }) {
  const toast = useToast();
  const { recharger } = useAuth();
  const [email, setEmail] = useState(u.email || '');
  const [m, setM] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState(null);
  if (fait) return <IdentifiantsCrees prenom={u.prenom} email={fait.email} mot_de_passe={fait.m} telephone={u.telephone} onFini={onFini} nouveau={false} />;
  const emailNet = email.trim().toLowerCase();
  const changeEmail = emailNet && emailNet !== String(u.email || '').toLowerCase();
  const valider = async (e) => {
    e.preventDefault();
    if (m && m !== m.trim()) return toast('Le mot de passe commence ou finit par un espace : retirez-le.', 'erreur');
    if (!m && !changeEmail) return toast('Saisissez un nouveau mot de passe ou un nouvel e-mail.', 'erreur');
    setEnvoi(true);
    try {
      await appelerFonction('gestion-utilisateurs', { action: 'identifiants', id: u.id, email: changeEmail ? emailNet : undefined, mot_de_passe: m || undefined });
      recharger?.();
      if (m) setFait({ email: emailNet, m }); else { toast('Identifiant modifié'); onFini(); }
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="E-mail (identifiant de connexion)" large><input id="mdp-email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required /></Champ>
      <Champ label="Nouveau mot de passe" large aide="8 caractères minimum ; laissez vide pour ne changer que l’e-mail"><input id="mdp-nouveau" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={m} onChange={(e) => setM(e.target.value)} minLength={8} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Enregistrer</Bouton></div>
    </form>
  );
}

/** Après création d'un accès : identifiants à transmettre (aucun e-mail n'est envoyé automatiquement) */
function IdentifiantsCrees({ prenom, email, mot_de_passe, telephone, onFini, nouveau = true }) {
  const toast = useToast();
  const lien = window.location.origin;
  const texte = `Bonjour ${prenom || ''},\n\n${nouveau ? `Votre accès à ${MARQUE.appli} est prêt` : `Votre mot de passe ${MARQUE.appli} a été changé`}.\n\nAdresse : ${lien}\nIdentifiant : ${email}\nMot de passe : ${mot_de_passe}\n\nVous pourrez changer ce mot de passe dans « Mon compte » (en bas du menu) après la première connexion.`;
  const copier = async () => { try { await navigator.clipboard.writeText(texte); toast('Copié : collez-le dans un SMS, WhatsApp ou un e-mail'); } catch { toast('Copie impossible : sélectionnez le texte à la main', 'erreur'); } };
  const mailto = `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(`Votre accès ${MARQUE.appli}`)}&body=${encodeURIComponent(texte)}`;
  const tel = String(telephone || '').replace(/[^\d+]/g, '');
  const [auto, setAuto] = useState(null);
  const envoyerAuto = async () => {
    setAuto('envoi');
    try {
      const r = await appelerFonction('messages-sortants', { action: 'identifiants', email, telephone: tel || null, texte });
      const ok = [r.email, r.sms].filter(Boolean);
      const echec = ok.find((x) => !x.ok);
      if (echec) { toast(`Envoi impossible : ${echec.raison}. Utilisez « Copier » ou « Envoyer par e-mail ».`, 'erreur'); setAuto(null); }
      else { toast(`Identifiants envoyés à ${prenom || 'la personne'}`); setAuto('fait'); }
    } catch (err) { toast(err.message, 'erreur'); setAuto(null); }
  };
  return (
    <div className="pile">
      <div className="bandeau bandeau-info">{nouveau ? 'Accès créé.' : 'Mot de passe modifié.'} Envoyez ces identifiants à {prenom || 'la personne'} : automatiquement, ou en les copiant.</div>
      <pre className="identifiants">{texte}</pre>
      <div className="actions-bas" style={{ flexWrap: 'wrap' }}>
        <Bouton variante="soleil" chargement={auto === 'envoi'} disabled={auto === 'fait'} onClick={envoyerAuto}>{auto === 'fait' ? 'Envoyé' : `Envoyer automatiquement${tel ? ' (e-mail + SMS)' : ' par e-mail'}`}</Bouton>
        <Bouton variante="secondaire" onClick={copier}>Copier</Bouton>
        <a className="btn btn-secondaire" href={mailto}>Envoyer par e-mail</a>
        {tel && <a className="btn btn-secondaire" href={`sms:${tel}?&body=${encodeURIComponent(texte)}`}>Envoyer par SMS</a>}
        <Bouton onClick={onFini}>Terminé</Bouton>
      </div>
    </div>
  );
}

function Agences() {
  const toast = useToast();
  const { equipe, recharger: rechargerEquipe } = useAuth();
  const confirmer = useConfirm();
  const [gEdit, setGEdit] = useState(null);
  const [gMdp, setGMdp] = useState(null);
  const basculerG = async (u) => {
    if (!(await confirmer(u.actif ? `Désactiver l’accès de ${nomComplet(u)} ? Il ne pourra plus se connecter (ses données sont conservées).` : `Réactiver l’accès de ${nomComplet(u)} ?`, { danger: u.actif, libelle: u.actif ? 'Désactiver' : 'Réactiver' }))) return;
    try { await appelerFonction('gestion-utilisateurs', { action: 'activer', id: u.id, actif: !u.actif }); toast(u.actif ? 'Accès désactivé' : 'Accès réactivé'); rechargerEquipe(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const { data, recharger } = useDonnees(async () => ({
    agences: await q(supabase.from('agences').select('*').order('nom')),
    societes: await q(supabase.from('societes').select('*').order('nom')),
    objectifs: await q(supabase.from('objectifs_agences').select('*').eq('annee', new Date().getFullYear())),
    // Tous les gérants du réseau, quelle que soit l'agence affichée (la liste d'équipe, elle, est cloisonnée à l'agence en cours).
    gerants: await q(supabase.rpc('gerants_reseau')).catch(() => null),
  }), [equipe]);
  const [statutsG, rechargerStatutsG] = useStatutsConnexion((data?.gerants || []).filter((u) => u.role === 'direction').map((u) => u.id));
  const [nouvelle, setNouvelle] = useState(false);
  const [acces, setAcces] = useState(null); // société dont on crée l'accès du gérant
  if (!data) return <Chargement />;
  const fixerObjectif = async (a, valeur) => {
    const v = Number(String(valeur).replace(/\s/g, '').replace(',', '.')) || 0;
    try { await q(supabase.from('objectifs_agences').upsert({ agence_id: a.id, annee: new Date().getFullYear(), objectif_ca: v }, { onConflict: 'agence_id,annee' })); toast(`Objectif ${a.nom} enregistré`); recharger(); }
    catch (err) { toast(err.message, 'erreur'); }
  };
  const fini = () => { setNouvelle(false); setAcces(null); recharger(); rechargerEquipe(); };
  return (
    <div className="pile">
      <div className="page-actions"><Bouton icone={Plus} onClick={() => setNouvelle(true)}>Ajouter une société franchisée</Bouton></div>
      <p className="discret">Chaque société franchisée est indépendante : ses clients, ses dossiers, ses charges, sa rentabilité et ses accès ne sont visibles que par elle. Vous seul, en tant qu’administrateur du réseau, voyez toutes les sociétés.</p>
      <div className="grille g2">
        {data.societes.map((x) => {
          const ags = data.agences.filter((a) => a.societe_id === x.id);
          const gerants = (data.gerants || equipe).filter((u) => u.role === 'direction' && ags.some((a) => a.id === u.agence_id));
          return (
            <div key={x.id} className="carte">
              <div className="carte-tete"><h2>{x.nom}</h2>{gerants.length ? <Badge ton="vert">Accès créé</Badge> : <Badge ton="soleil">Sans accès</Badge>}</div>
              <div className="ligne-meta" style={{ marginBottom: 10 }}>{x.forme && <span>{x.forme}</span>}{x.siret && <span>{x.siret}</span>}{x.adresse && <span>{x.adresse}</span>}</div>
              <div className="liste">
                {ags.map((a) => (
                  <div key={a.id} className="ligne">
                    <div className="ligne-corps"><div className="ligne-titre">Agence {a.nom}</div><div className="ligne-meta">{a.adresse && <span>{a.adresse}</span>}</div></div>
                    <input aria-label={`Objectif ${new Date().getFullYear()} ${a.nom}`} id={`obj-${a.id}`} inputMode="numeric" placeholder={`Objectif ${new Date().getFullYear()} HT`} defaultValue={data.objectifs.find((o) => o.agence_id === a.id)?.objectif_ca ?? ''} onBlur={(e) => e.target.value !== '' && fixerObjectif(a, e.target.value)} style={{ width: 150 }} />
                  </div>
                ))}
                {gerants.map((u) => (
                  <div key={u.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{nomComplet(u)}</div><div className="ligne-meta"><span>Gérant</span><span>{u.email}</span>{!u.actif && <span>désactivé</span>}</div><div style={{ marginTop: 4 }}><EtatAcces u={u} statut={statutsG[u.id]} onFait={rechargerStatutsG} /></div></div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <Bouton taille="petit" variante="secondaire" onClick={() => setGEdit({ u, ags })}>Modifier</Bouton>
                      <Bouton taille="petit" variante="secondaire" icone={KeyRound} onClick={() => setGMdp(u)}>Identifiant / mot de passe</Bouton>
                      <Bouton taille="petit" variante="fantome" onClick={() => basculerG(u)}>{u.actif ? 'Désactiver' : 'Réactiver'}</Bouton>
                    </div></div>
                ))}
              </div>
              {ags.length > 0 && <div className="actions-bas"><Bouton variante={gerants.length ? 'secondaire' : 'primaire'} icone={UserPlus} onClick={() => setAcces({ societe: x, agences: ags })}>{gerants.length ? 'Ajouter un autre accès gérant' : 'Créer l’accès du gérant'}</Bouton></div>}
            </div>
          );
        })}
      </div>
      {nouvelle && <Modal titre="Nouvelle société franchisée" onClose={() => setNouvelle(false)}><FormSociete onFini={fini} /></Modal>}
      {gEdit && <Modal titre={`Modifier — ${nomComplet(gEdit.u)}`} onClose={() => setGEdit(null)} large><FormCollaborateur u={gEdit.u} agences={gEdit.ags} onFini={() => { setGEdit(null); rechargerEquipe(); }} /></Modal>}
      {gMdp && <Modal titre={`Identifiant et mot de passe — ${nomComplet(gMdp)}`} onClose={() => setGMdp(null)} petit><FormMdp u={gMdp} onFini={() => { setGMdp(null); rechargerEquipe(); }} /></Modal>}
      {acces && <Modal titre={`Accès du gérant — ${acces.societe.nom}`} onClose={() => setAcces(null)}><FormGerant societe={acces.societe} agences={acces.agences} onFini={fini} /></Modal>}
    </div>
  );
}

/** Création d'une société franchisée : la société, son agence et ses réglages (repris du Kbis) */
function FormSociete({ onFini }) {
  const toast = useToast();
  const [f, setF] = useState({ nom: '', forme: '', rcs: '', adresse: '', agence: '', telephone: '', email: '' });
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    try {
      const so = await q(supabase.from('societes').insert({ nom: f.nom.trim(), forme: f.forme || null, siret: f.rcs || null, adresse: f.adresse || null }).select('id').single());
      const ag = await q(supabase.from('agences').insert({ nom: f.agence.trim(), adresse: f.adresse || null, societe_id: so.id }).select('id').single());
      await q(supabase.from('parametres_agence').upsert({ agence_id: ag.id, raison_sociale: f.nom.trim(), adresse: f.adresse || null, siret: f.rcs || null, telephone: f.telephone || null, email: f.email || null, email_expediteur: f.email || null, titulaire_compte: f.nom.trim(), acompte_pct: 50, attestation_tva_actif: true }, { onConflict: 'agence_id' }));
      toast('Société créée. Créez maintenant l’accès de son gérant.'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Raison sociale *"><input id="fs-nom" value={f.nom} onChange={set('nom')} required placeholder="Ex. : MFA MENUISERIES" /></Champ>
      <Champ label="Forme et capital"><input id="fs-forme" value={f.forme} onChange={set('forme')} placeholder="SARL au capital de 1 000 €" /></Champ>
      <Champ label="RCS / SIRET"><input id="fs-rcs" value={f.rcs} onChange={set('rcs')} /></Champ>
      <Champ label="Nom de l’agence *" aide="Tel qu’il apparaîtra dans l’application"><input id="fs-agence" value={f.agence} onChange={set('agence')} required placeholder="Ex. : Montauroux" /></Champ>
      <Champ label="Adresse" large><input id="fs-adresse" value={f.adresse} onChange={set('adresse')} /></Champ>
      <Champ label="Téléphone"><input id="fs-tel" value={f.telephone} onChange={set('telephone')} /></Champ>
      <Champ label="E-mail de la société"><input id="fs-email" type="email" value={f.email} onChange={set('email')} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Créer la société</Bouton></div>
    </form>
  );
}

/** Accès du gérant d'une société : un compte dirigeant, sans contrat ni coût horaire (ce n'est pas un salarié) */
function FormGerant({ societe, agences, onFini }) {
  const toast = useToast();
  const [f, setF] = useState({ prenom: '', nom: '', email: '', telephone: '', mot_de_passe: '', agence_id: agences[0]?.id });
  const [envoi, setEnvoi] = useState(false);
  const [cree, setCree] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault();
    if (f.mot_de_passe !== f.mot_de_passe.trim()) return toast('Le mot de passe commence ou finit par un espace : retirez-le.', 'erreur');
    setEnvoi(true);
    try {
      await appelerFonction('gestion-utilisateurs', { action: 'creer', role: 'direction', gerant: true, agence_id: f.agence_id, email: f.email, mot_de_passe: f.mot_de_passe, prenom: f.prenom, nom: f.nom, telephone: f.telephone });
      setCree({ prenom: f.prenom, email: f.email.trim().toLowerCase(), mot_de_passe: f.mot_de_passe, telephone: f.telephone });
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  if (cree) return <IdentifiantsCrees {...cree} onFini={onFini} />;
  return (
    <form className="formulaire" onSubmit={valider}>
      <p className="discret champ-large" style={{ marginTop: 0 }}>Le gérant pilote sa société en toute autonomie : il voit uniquement ses clients, ses dossiers et ses chiffres, et crée lui-même les comptes de son équipe.</p>
      <Champ label="Prénom *"><input id="g-prenom" value={f.prenom} onChange={set('prenom')} required /></Champ>
      <Champ label="Nom *"><input id="g-nom" value={f.nom} onChange={set('nom')} required /></Champ>
      <Champ label="E-mail (identifiant) *"><input id="g-email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={f.email} onChange={set('email')} required /></Champ>
      <Champ label="Téléphone"><input id="g-tel" type="tel" value={f.telephone} onChange={set('telephone')} /></Champ>
      <Champ label="Mot de passe provisoire *" aide="8 caractères minimum ; le gérant pourra le changer"><input id="g-mdp" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={f.mot_de_passe} onChange={set('mot_de_passe')} minLength={8} required /></Champ>
      {agences.length > 1 && <Champ label="Agence"><select id="g-agence" value={f.agence_id} onChange={set('agence_id')}>{agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></Champ>}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Créer l’accès</Bouton></div>
    </form>
  );
}

function ParamRapports() {
  const toast = useToast();
  const { data, recharger } = useParametres();
  const cible = useCible();
  const [dest, setDest] = useState(null);
  useEffect(() => { if (data) setDest((data.rapport_destinataires || []).join(', ')); }, [data]);
  if (!data || dest === null) return <Chargement />;
  const enregistrer = async (actif) => {
    const liste = dest.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    try { await q(majReglages(cible, { rapport_destinataires: liste, rapport_hebdo_actif: actif ?? data.rapport_hebdo_actif })); toast('Rapports mis à jour'); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="carte formulaire">
      <label className="champ champ-large" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="rp-actif" checked={data.rapport_hebdo_actif} onChange={(e) => enregistrer(e.target.checked)} /> Rapport hebdomadaire automatique chaque lundi à 7 h</label>
      <Champ label="Destinataires de l’e-mail" large aide="Séparez les adresses par des virgules. Vide : direction et responsables."><input id="rp-dest" value={dest} onChange={(e) => setDest(e.target.value)} placeholder="direction@…, comptable@…" /></Champ>
      <div className="actions-bas"><Bouton onClick={() => enregistrer()}>Enregistrer</Bouton></div>
      <div className="bandeau bandeau-info champ-large">Le rapport arrive déjà chaque lundi en notification dans l’application (et sur téléphone si les notifications sont activées). Pour l’envoi par e-mail (rapport, devis, relances, messages clients), voir l’onglet « E-mails et SMS ».</div>
    </div>
  );
}

function Automatisations() {
  const toast = useToast();
  const { data, recharger } = useParametres();
  const cible = useCible();
  if (!data) return <Chargement />;
  const a = data.automatisations || {};
  const basculer = async (k) => {
    try { await q(majReglages(cible, { automatisations: { ...a, [k]: !(a[k] ?? true) } })); toast('Automatisation mise à jour'); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const lignes = [
    ['controle_facturation', 'Pose terminée → créer la tâche « Contrôle avant facturation »', 'Une seule tâche par chantier (protection contre les doublons), attribuée à l’administration.'],
    ['relance_devis', 'Devis envoyé sans réponse → relance automatique du client', 'Deux relances par e-mail espacées du délai de relance (Finances), puis une tâche « Appeler le client » pour le commercial. Le commercial est prévenu à chaque ouverture importante du devis.'],
    ['relance_paiement', 'Facture échue non réglée → relance automatique du client', 'E-mail au client 3, 10 puis 20 jours après l’échéance, avec le lien de paiement (virement prérempli ou carte). Les administrateurs sont prévenus.'],
    ['alerte_retard', 'Tâches et chantiers en retard → alerte au tableau de bord', ''],
  ];
  return (
    <div className="carte">
      <div className="check-liste">
        {lignes.map(([k, l, d]) => <label key={k}><input type="checkbox" checked={a[k] ?? true} onChange={() => basculer(k)} id={`auto-${k}`} /><div><strong>{l}</strong>{d && <div className="discret">{d}</div>}</div></label>)}
      </div>
      <p className="discret" style={{ marginTop: 12 }}>Toujours actives : notification à l’attribution d’une tâche, notification des responsables pour tout SAV urgent, mise à jour du planning et du coût du chantier quand un poseur arrête son chronomètre ou valide son intervention, recalcul de la rentabilité réelle à chaque saisie.</p>
    </div>
  );
}

function Donnees() {
  const toast = useToast();
  const confirmer = useConfirm();
  const [envoi, setEnvoi] = useState(false);
  const charger = async () => {
    setEnvoi(true);
    const { error } = await supabase.rpc('charger_demo');
    setEnvoi(false);
    if (error) return toast(error.message, 'erreur');
    toast('Démonstration chargée'); window.dispatchEvent(new Event('lms:maj'));
  };
  const effacer = async () => {
    if (!(await confirmer('Supprimer toutes les données marquées « démo » ? Vos données réelles ne sont pas touchées.', { danger: true, libelle: 'Supprimer la démo' }))) return;
    setEnvoi(true);
    try { await supprimerDemo(); toast('Données de démonstration supprimées'); window.dispatchEvent(new Event('lms:maj')); } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="grille g2">
      <div className="carte">
        <div className="carte-tete"><h2>Scénario de démonstration</h2></div>
        <p>22 dossiers fictifs (clients « démo »), factures, règlements, 3 SAV et 5 tâches, pour un objectif de 550 000 € HT. Ils sont signalés partout par un bandeau et peuvent être retirés en un clic.</p>
        <div className="page-actions"><Bouton variante="soleil" icone={Database} onClick={charger} chargement={envoi}>Charger la démo</Bouton><Bouton variante="secondaire" icone={Trash2} onClick={effacer} disabled={envoi}>Supprimer la démo</Bouton></div>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Sauvegardes et données personnelles</h2></div>
        <p>Les données sont hébergées en France (Paris) sur une base PostgreSQL avec sauvegarde quotidienne automatique (7 jours conservés avec l’offre actuelle). Les échanges sont chiffrés (HTTPS).</p>
        <p className="discret">Pointages : seuls la personne concernée, la direction, les responsables et l’administration y ont accès. Aucune géolocalisation n’est collectée. Pensez à définir une durée de conservation (par exemple 5 ans pour les éléments de paie) et à informer les salariés du dispositif.</p>
      </div>
    </div>
  );
}

function Parcours() {
  const toast = useToast();
  const confirmer = useConfirm();
  const { data, recharger } = useDonnees(() => q(supabase.from('jalons_modele').select('*').order('ordre')), []);
  const [n, setN] = useState({ nom: '', etape_declencheur: 'devis_signe', delai_jours: 7, role_responsable: 'administration' });
  if (!data) return <Chargement />;
  const maj = async (j, champs) => { try { await q(supabase.from('jalons_modele').update(champs).eq('id', j.id)); recharger(); } catch (e) { toast(e.message, 'erreur'); } };
  const ajouter = async (e) => {
    e.preventDefault();
    try { await q(supabase.from('jalons_modele').insert({ ...n, delai_jours: Number(n.delai_jours) || 7, ordre: (data.at(-1)?.ordre || 0) + 10 })); setN({ ...n, nom: '' }); toast('Étape ajoutée au parcours'); recharger(); } catch (err) { toast(err.message, 'erreur'); }
  };
  const supprimer = async (j) => {
    if (!(await confirmer(`Retirer « ${j.nom} » du parcours ? Les coches déjà faites sur les chantiers seront perdues.`, { danger: true, libelle: 'Retirer' }))) return;
    try { await q(supabase.from('jalons_modele').delete().eq('id', j.id)); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="pile">
      <p className="discret" style={{ margin: 0 }}>Les points de contrôle de chaque dossier, en plus des grandes étapes. Chacun apparaît sur la fiche chantier à partir de l’étape choisie et déclenche une alerte s’il n’est pas fait dans le délai.</p>
      <div className="table-zone">
        <table>
          <thead><tr><th>Point de contrôle</th><th>À partir de l’étape</th><th className="num">Délai (jours)</th><th>Qui s’en charge</th><th>Actif</th><th /></tr></thead>
          <tbody>{data.map((j) => (
            <tr key={j.id}>
              <td><input defaultValue={j.nom} onBlur={(e) => e.target.value !== j.nom && maj(j, { nom: e.target.value })} aria-label="Nom" id={`jn-${j.id}`} /></td>
              <td><select value={j.etape_declencheur || ''} onChange={(e) => maj(j, { etape_declencheur: e.target.value })} id={`je-${j.id}`} aria-label="Étape">{ETAPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td className="num"><input type="number" min={0} defaultValue={j.delai_jours} onBlur={(e) => maj(j, { delai_jours: Number(e.target.value) || 0 })} style={{ width: 80 }} aria-label="Délai" id={`jd-${j.id}`} /></td>
              <td><select value={j.role_responsable || ''} onChange={(e) => maj(j, { role_responsable: e.target.value || null })} id={`jr-${j.id}`} aria-label="Rôle"><option value="">—</option>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td><input type="checkbox" checked={j.actif} onChange={(e) => maj(j, { actif: e.target.checked })} aria-label="Actif" id={`ja-${j.id}`} /></td>
              <td><Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(j)} aria-label="Retirer" /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <form className="filtres" onSubmit={ajouter}>
        <input id="jn-nouveau" placeholder="Nouveau point de contrôle (ex. : Photos avant pose envoyées)" value={n.nom} onChange={(e) => setN({ ...n, nom: e.target.value })} required style={{ flex: 1 }} />
        <select id="je-nouveau" value={n.etape_declencheur} onChange={(e) => setN({ ...n, etape_declencheur: e.target.value })} aria-label="Étape">{ETAPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input id="jd-nouveau" type="number" value={n.delai_jours} onChange={(e) => setN({ ...n, delai_jours: e.target.value })} style={{ width: 80 }} aria-label="Délai" />
        <Bouton type="submit" icone={Plus}>Ajouter</Bouton>
      </form>
    </div>
  );
}

/* ---------- Espace client : signature, acompte, attestation TVA, PV, relance ---------- */
function EspaceClientParam() {
  const toast = useToast();
  const { data, recharger } = useParametres();
  const cible = useCible();
  const [f, setF] = useState(null);
  const [nouveau, setNouveau] = useState('');
  useEffect(() => { if (data) setF({ ...data, pv_points: data.pv_points || [] }); }, [data]);
  if (!f) return <Chargement />;
  const enregistrer = async (e) => {
    e?.preventDefault();
    try {
      await q(majReglages(cible, {
        acompte_pct: Number(String(f.acompte_pct).replace(',', '.')) || 0, attestation_tva_actif: !!f.attestation_tva_actif,
        delai_reserves_semaines: Number(f.delai_reserves_semaines) || 4, message_relance_devis: f.message_relance_devis || null,
        delai_relance_devis_jours: Number(f.delai_relance_devis_jours) || 7, pv_points: f.pv_points,
      }));
      toast('Réglages de l’espace client enregistrés'); recharger();
    } catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <form className="carte formulaire" onSubmit={enregistrer}>
      <div className="separateur champ-large" style={{ borderTop: 0, paddingTop: 0 }}>Signature des devis</div>
      <Champ label="Acompte demandé à la signature (%)" aide="Une facture d’acompte est créée automatiquement et proposée au paiement en ligne. 0 = pas d’acompte."><input id="pc-acompte" inputMode="decimal" value={f.acompte_pct ?? ''} onChange={(e) => setF({ ...f, acompte_pct: e.target.value })} /></Champ>
      <label className="champ champ-case"><input type="checkbox" id="pc-att" checked={!!f.attestation_tva_actif} onChange={(e) => setF({ ...f, attestation_tva_actif: e.target.checked })} /> <span>Attestation de TVA à taux réduit (5,5 % / 10 %) remplie et signée par le client avec le devis</span></label>
      <div className="separateur champ-large">Relance automatique des devis</div>
      <Champ label="Délai avant relance (jours)"><input id="pc-delai" inputMode="numeric" value={f.delai_relance_devis_jours ?? 7} onChange={(e) => setF({ ...f, delai_relance_devis_jours: e.target.value })} /></Champ>
      <Champ label="Message de relance (facultatif)" large aide="Laissez vide pour le message standard. Le bouton « Voir mon devis » est ajouté automatiquement."><textarea id="pc-msg" rows={4} value={f.message_relance_devis || ''} onChange={(e) => setF({ ...f, message_relance_devis: e.target.value })} placeholder="Avez-vous pu prendre connaissance de notre proposition ? Nous restons à votre disposition…" /></Champ>
      <div className="separateur champ-large">PV de réception</div>
      <Champ label="Délai pour lever les réserves (semaines)"><input id="pc-reserves" inputMode="numeric" value={f.delai_reserves_semaines ?? 4} onChange={(e) => setF({ ...f, delai_reserves_semaines: e.target.value })} /></Champ>
      <div className="champ champ-large"><span className="champ-label">Points de vérification du PV</span>
        <div className="check-liste">{f.pv_points.map((pt, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ flex: 1 }}>{pt}</span><button type="button" className="lien" onClick={() => setF({ ...f, pv_points: f.pv_points.filter((_, j) => j !== i) })}>Retirer</button></div>)}</div>
        <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><input id="pc-point" value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nouveau point de vérification" style={{ flex: 1 }} /><Bouton type="button" variante="secondaire" icone={Plus} onClick={() => { if (nouveau.trim()) { setF({ ...f, pv_points: [...f.pv_points, nouveau.trim()] }); setNouveau(''); } }}>Ajouter</Bouton></div>
      </div>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}

/* ---------- Prise de rendez-vous en ligne ---------- */
const JOURS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
function RdvEnLigne() {
  const toast = useToast();
  const { actifs } = useAuth();
  const { data, recharger } = useParametres();
  const cible = useCible();
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF({ ...data, rdv_plages: data.rdv_plages || [], rdv_responsables: data.rdv_responsables || [] }); }, [data]);
  if (!f) return <Chargement />;
  const lien = `${window.location.origin}/rendez-vous`;
  const enregistrer = async (e) => {
    e?.preventDefault();
    try {
      await q(majReglages(cible, { rdv_actif: !!f.rdv_actif, rdv_duree_min: Number(f.rdv_duree_min) || 60, rdv_plages: f.rdv_plages, rdv_responsables: f.rdv_responsables, rdv_delai_min_heures: Number(f.rdv_delai_min_heures) || 0 }));
      toast(f.rdv_actif ? 'Prise de rendez-vous en ligne activée' : 'Réglages enregistrés'); recharger();
    } catch (err) { toast(err.message, 'erreur'); }
  };
  const majPlage = (i, k, v) => setF({ ...f, rdv_plages: f.rdv_plages.map((p, j) => (j === i ? { ...p, [k]: k === 'jour' ? Number(v) : v } : p)) });
  return (
    <form className="carte formulaire" onSubmit={enregistrer}>
      <label className="champ champ-large champ-case"><input type="checkbox" id="rdv-actif" checked={!!f.rdv_actif} onChange={(e) => setF({ ...f, rdv_actif: e.target.checked })} /> <span><strong>Page de prise de rendez-vous en ligne active</strong> — vos clients choisissent un créneau libre ; le RDV arrive dans le planning et la demande dans « Demandes ».</span></label>
      <Champ label="Adresse de la page" large aide="À mettre sur votre site internet, Google, Facebook, signature e-mail…"><div style={{ display: 'flex', gap: 8 }}><input readOnly value={lien} id="rdv-lien" style={{ flex: 1 }} onFocus={(e) => e.target.select()} /><Bouton type="button" variante="secondaire" onClick={() => { navigator.clipboard?.writeText(lien); toast('Lien copié'); }}>Copier</Bouton></div></Champ>
      <Champ label="Durée d’un rendez-vous (minutes)"><input id="rdv-duree" inputMode="numeric" value={f.rdv_duree_min} onChange={(e) => setF({ ...f, rdv_duree_min: e.target.value })} /></Champ>
      <Champ label="Délai minimum avant un RDV (heures)"><input id="rdv-delai" inputMode="numeric" value={f.rdv_delai_min_heures} onChange={(e) => setF({ ...f, rdv_delai_min_heures: e.target.value })} /></Champ>
      <div className="champ champ-large"><span className="champ-label">Qui reçoit les rendez-vous ? (vide = commerciaux et direction)</span>
        <div className="puces-choix">{actifs.filter((u) => faitCommercial(u) || u.role === 'metreur').map((u) => <button type="button" key={u.id} className={f.rdv_responsables.includes(u.id) ? 'choisi' : ''} onClick={() => setF({ ...f, rdv_responsables: f.rdv_responsables.includes(u.id) ? f.rdv_responsables.filter((x) => x !== u.id) : [...f.rdv_responsables, u.id] })}>{u.prenom} {u.nom}</button>)}</div>
      </div>
      <div className="champ champ-large"><span className="champ-label">Plages horaires ouvertes (heure de Paris)</span>
        {f.rdv_plages.map((p, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <select value={p.jour} onChange={(e) => majPlage(i, 'jour', e.target.value)} aria-label="Jour">{JOURS.slice(1).map((j, k) => <option key={j} value={k + 1}>{j}</option>)}</select>
            <input type="time" value={p.debut} onChange={(e) => majPlage(i, 'debut', e.target.value)} aria-label="Début" />
            <span>à</span>
            <input type="time" value={p.fin} onChange={(e) => majPlage(i, 'fin', e.target.value)} aria-label="Fin" />
            <button type="button" className="lien" onClick={() => setF({ ...f, rdv_plages: f.rdv_plages.filter((_, j) => j !== i) })}>Retirer</button>
          </div>
        ))}
        <Bouton type="button" variante="secondaire" icone={Plus} onClick={() => setF({ ...f, rdv_plages: [...f.rdv_plages, { jour: 1, debut: '09:00', fin: '12:00' }] })}>Ajouter une plage</Bouton>
      </div>
      <p className="discret champ-large">Les créneaux déjà pris dans le planning (rendez-vous, poses, absences) ne sont jamais proposés.</p>
      <div className="actions-bas"><Bouton type="submit">Enregistrer</Bouton></div>
    </form>
  );
}


/** Synchro Revel'Home : un favori à glisser dans la barre du navigateur, à cliquer depuis Revel'Home */
/** E-mails et SMS sortants via Brevo : service du réseau ProFusion (ou compte propre facultatif), expéditeur, essais */
function EnvoisEmailSms() {
  const toast = useToast();
  const cible = useCible();
  const { profil } = useAuth();
  const { data: p, recharger } = useParametres();
  const [etat, setEtat] = useState(null);
  const [cle, setCle] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [testEmail, setTestEmail] = useState(profil.email || '');
  const [testSms, setTestSms] = useState(profil.telephone || '');
  const [smsNom, setSmsNom] = useState('');
  const charger = () => appelerFonction('messages-sortants', { action: 'etat', agence_id: cible }).then(setEtat).catch(() => setEtat({ configure: false }));
  useEffect(() => { charger(); }, [cible]); // eslint-disable-line
  useEffect(() => { if (p) setSmsNom(p.sms_expediteur || ''); }, [p]);
  const enregistrerCle = async (e) => {
    e.preventDefault();
    if (!cle.trim()) return;
    setEnvoi(true);
    try { await q(supabase.rpc('enregistrer_cle_service', estProfusion ? { p_nom: 'brevo_api_key', p_valeur: cle.trim(), p_agence: cible || null } : { p_nom: 'brevo_api_key', p_valeur: cle.trim() })); setCle(''); toast('Clé enregistrée'); charger(); }
    catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const essai = async (action, a) => {
    try {
      const r = await appelerFonction('messages-sortants', { action, a, agence_id: cible });
      toast(r.ok ? (action === 'test_email' ? `E-mail d’essai envoyé à ${a}` : `SMS d’essai envoyé au ${a}`) : `Échec : ${r.raison}`, r.ok ? 'ok' : 'erreur');
    } catch (err) { toast(err.message, 'erreur'); }
  };
  const majSms = async (valeurs) => { try { await majReglages(cible, valeurs); toast('Enregistré'); recharger(); charger(); } catch (err) { toast(err.message, 'erreur'); } };
  return (
    <div className="pile">
      {estProfusion && etat?.reseau ? (
      <div className={`carte envois-etat ${etat?.configure ? 'ok' : ''}`}>
        <div className="carte-tete"><h2>Envois assurés par ProFusion</h2><Badge ton={etat.configure ? 'vert' : 'orange'}>{etat.configure ? 'Actif' : 'Bientôt actif'}</Badge></div>
        <p style={{ marginTop: 0 }}>Rien à souscrire : vos e-mails (devis, relances, messages de l’espace client, identifiants) et vos SMS (rappels de rendez-vous, messages aux clients) partent par le service d’envoi du réseau ProFusion, <strong>au nom de {etat.marque}</strong>. Quand un client répond, sa réponse arrive dans votre boîte.</p>
        <dl className="infos">
          <dt>Les réponses arrivent sur</dt><dd>{etat.reponses || <span style={{ color: "var(--orange, #b45309)" }}>à renseigner dans « Ma société »</span>}</dd>
        </dl>
        {!etat.configure && <p className="discret">Le service sera ouvert par ProFusion très prochainement : vous n’avez rien à faire.</p>}
        <details style={{ marginTop: 12 }}>
          <summary className="discret">Utiliser plutôt votre propre compte Brevo (facultatif)</summary>
          <form className="envois-cle" onSubmit={enregistrerCle} style={{ marginTop: 10 }}>
            <Champ label="Clé API Brevo de votre entreprise" aide="Vos e-mails partiront alors directement de votre adresse, validée dans votre compte Brevo. La clé n’est plus jamais affichée."><input id="brevo-cle" type="password" autoComplete="off" value={cle} onChange={(e) => setCle(e.target.value)} placeholder="xkeysib-…" /></Champ>
            <Bouton type="submit" variante="secondaire" chargement={envoi} disabled={!cle.trim()}>Enregistrer la clé</Bouton>
          </form>
        </details>
      </div>
      ) : (
      <div className={`carte envois-etat ${etat?.configure ? 'ok' : ''}`}>
        <div className="carte-tete"><h2>Service d’envoi</h2>{etat && <Badge ton={etat.configure ? 'vert' : 'orange'}>{etat.configure ? 'Branché' : 'Pas encore branché'}</Badge>}</div>
        <p style={{ marginTop: 0 }}>Les e-mails (devis, relances, messages de l’espace client, rapport hebdo, identifiants) et les SMS (rappel de rendez-vous la veille, messages aux clients) partent par <strong>Brevo</strong>, un service français. {estProfusion ? 'Chaque société branche son propre compte Brevo : vos e-mails partent de votre adresse, et les réponses de vos clients arrivent dans votre boîte.' : 'Une seule clé suffit pour les deux, pour toutes les sociétés du réseau.'}</p>
        {!etat?.configure && (
          <ol className="etapes-brevo">
            <li>Créez un compte gratuit sur <a href="https://www.brevo.com/fr/" target="_blank" rel="noreferrer">brevo.com</a> (300 e-mails par jour offerts).</li>
            <li>Dans Brevo, menu <strong>Expéditeurs, domaines et IP dédiées → Expéditeurs</strong> : ajoutez <strong>{etat?.expediteur || 'votre adresse d’envoi'}</strong> et validez le lien reçu par e-mail.</li>
            <li>Pour les SMS : menu <strong>Plan et facturation → Crédits SMS</strong>, achetez un pack (environ 4,5 centimes le SMS en France).</li>
            <li>Menu <strong>SMTP et API → Clés API → Générer une nouvelle clé</strong>, copiez-la et collez-la ci-dessous.</li>
          </ol>
        )}
        <form className="envois-cle" onSubmit={enregistrerCle}>
          <Champ label={etat?.configure ? 'Remplacer la clé Brevo' : 'Clé API Brevo'} aide="La clé est rangée dans le coffre du serveur : elle n’est plus jamais affichée ni lisible depuis l’appli."><input id="brevo-cle" type="password" autoComplete="off" value={cle} onChange={(e) => setCle(e.target.value)} placeholder="xkeysib-…" /></Champ>
          <Bouton type="submit" chargement={envoi} disabled={!cle.trim()}>Enregistrer la clé</Bouton>
        </form>
      </div>
      )}
      <div className="carte">
        <div className="carte-tete"><h2>Expéditeurs de cette société</h2></div>
        <dl className="infos">
          {estProfusion && etat?.reseau
            ? <><dt>Nom affiché sur les e-mails</dt><dd>{etat?.marque || '—'} <span className="discret">(raison sociale, dans « Ma société »)</span></dd></>
            : <><dt>E-mails envoyés depuis</dt><dd>{etat?.expediteur || '—'} <span className="discret">(modifiable dans « Ma société »)</span></dd></>}
          <dt>Nom affiché sur les SMS</dt><dd>{etat?.smsNom || '—'}</dd>
        </dl>
        <form className="formulaire" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); majSms({ sms_expediteur: smsNom.trim() || null }); }}>
          <Champ label="Nom de l’expéditeur SMS" aide="11 caractères maximum, lettres et chiffres sans espace (ex. MENUISOLEIL)"><input id="sms-nom" maxLength={11} value={smsNom} onChange={(e) => setSmsNom(e.target.value.replace(/[^A-Za-z0-9]/g, ''))} /></Champ>
          <div className="champ" style={{ justifyContent: 'flex-end' }}><Bouton type="submit" variante="secondaire">Enregistrer</Bouton></div>
          <label className="case champ-large"><input type="checkbox" checked={p?.sms_rappels !== false} onChange={(e) => majSms({ sms_rappels: e.target.checked })} /> Envoyer un SMS de rappel au client la veille d’un métrage, d’une pose ou d’une intervention SAV (vers 17 h)</label>
        </form>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>E-mails automatiques aux clients</h2></div>
        <div className="formulaire">
          <label className="case champ-large"><input type="checkbox" checked={p?.sav_accuse !== false} onChange={(e) => majSms({ sav_accuse: e.target.checked })} /> Dès qu’un SAV est déclaré, prévenir le client par e-mail que sa demande est prise en compte</label>
          <label className="case champ-large"><input type="checkbox" checked={p?.suivi_hebdo !== false} onChange={(e) => majSms({ suivi_hebdo: e.target.checked })} /> Chaque lundi matin, envoyer à chaque client dont le dossier est en cours un point sur l’avancement (étapes, prochains rendez-vous, lien vers son espace)</label>
          <div className="champ champ-large" style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Bouton type="button" variante="secondaire" disabled={!etat?.configure || !testEmail} onClick={async () => { try { const r = await appelerFonction('messages-sortants', { action: 'apercu_hebdo', a: testEmail, agence_id: cible }); toast(r.ok ? `Exemple du point du lundi envoyé à ${testEmail}` : `Échec : ${r.raison}`, r.ok ? 'ok' : 'erreur'); } catch (err) { toast(err.message, 'erreur'); } }}>Recevoir un exemple du point du lundi</Bouton>
            <span className="discret">envoyé à {testEmail || 'l’adresse d’essai ci-dessous'}, avec le dossier en cours le plus récent</span>
          </div>
        </div>
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Essayer</h2></div>
        <div className="formulaire">
          <Champ label="E-mail d’essai"><div style={{ display: 'flex', gap: 8 }}><input id="test-email" type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} /><Bouton type="button" variante="secondaire" disabled={!etat?.configure || !testEmail} onClick={() => essai('test_email', testEmail)}>Envoyer</Bouton></div></Champ>
          <Champ label="SMS d’essai"><div style={{ display: 'flex', gap: 8 }}><input id="test-sms" type="tel" value={testSms} onChange={(e) => setTestSms(e.target.value)} placeholder="06 12 34 56 78" /><Bouton type="button" variante="secondaire" disabled={!etat?.configure || !testSms} onClick={() => essai('test_sms', testSms)}>Envoyer</Bouton></div></Champ>
        </div>
      </div>
    </div>
  );
}

function SynchroRevelhome({ agenceId, nomAgence }) {
  const [jeton, setJeton] = useState(null);
  const [erreur, setErreur] = useState(null);
  const lien = useRef(null);
  // Chaque société a son propre code : ses projets Revel'Home arrivent dans sa société, et seulement là
  useEffect(() => { supabase.rpc('jeton_passerelle', agenceId ? { p_agence: agenceId } : {}).then(({ data, error }) => (error || !data ? setErreur(error?.message || 'Accès réservé à la direction') : setJeton(data))); }, [agenceId]);
  useEffect(() => {
    if (!jeton || !lien.current) return;
    const code = `(()=>{try{localStorage.setItem('${estProfusion ? 'profusion-passerelle' : 'lms-passerelle'}','${jeton}')}catch(e){}var s=document.createElement('script');s.src='${window.location.origin}/passerelle-revelhome.js?'+Date.now();document.body.appendChild(s)})()`;
    lien.current.setAttribute('href', `javascript:${encodeURIComponent(code)}`);
  }, [jeton]);
  return (
    <div className="pile">
      <div className="carte">
        <div className="carte-tete"><h2>Synchronisation Revel'Home{nomAgence ? ` — ${nomAgence}` : ''}</h2><span className="discret">Les clients signés deviennent des dossiers, les autres projets des contacts dans « Demandes ».</span></div>
        {agenceId && <p className="bandeau" style={{ marginTop: 0 }}>Ce favori est celui de <strong>{nomAgence || 'la société affichée'}</strong> : tout ce qu’il envoie arrive dans cette société. Pour une autre société, changez de société en bas du menu.</p>}
        {erreur && <p className="discret">{erreur}</p>}
        {jeton && <>
          <p><b>1. Une seule fois :</b> affichez la barre des favoris de votre navigateur (Ctrl + Maj + B, ou ⌘ + Maj + B sur Mac), puis <b>faites glisser ce bouton jaune dans la barre des favoris</b> :</p>
          <p style={{ margin: '14px 0' }}><a ref={lien} className="btn btn-primaire" onClick={(e) => e.preventDefault()} draggable>⟳ Envoyer vers LMS</a></p>
          <p><b>2. Ensuite, chaque jour :</b> ouvrez <a href="https://pro.revelhome.app/projects/all" target="_blank" rel="noreferrer">Revel'Home</a> (connecté avec votre compte habituel) et cliquez sur le favori « Envoyer vers LMS ». S'il ouvre d'abord la liste des projets, cliquez une deuxième fois.</p>
          <p><b>Contacts :</b> à chaque synchronisation Revel’Home, les projets non signés (nouveaux, clients invités, devis envoyés, perdus récents) arrivent dans « Demandes », sans doublon ; dès qu’un devis est signé, la demande passe en « Convertie » et pointe vers le dossier. Krafteo n’est plus synchronisé : le planning se gère dans LMS.</p>
          <p><b>3.</b> Un cadre noir apparaît en bas à droite et compte les projets. À la fin, il indique les dossiers créés et mis à jour. Les nouveaux signés apparaissent dans Dossiers, à l'étape « Devis signé ».</p>
          <p className="discret">Aucun mot de passe n'est lu ni transmis : le favori utilise la session Revel'Home déjà ouverte dans votre navigateur. Ne partagez pas ce favori en dehors de la direction. Chaque société a le sien : celui d’une société n’envoie jamais vers une autre.</p>
        </>}
      </div>
    </div>
  );
}
