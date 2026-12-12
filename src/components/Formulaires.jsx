import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { Bouton, Champ, SelectUtilisateur, Modal, useToast, BoutonsPhotos } from './ui.jsx';
import { ChoixModele } from './ModelesPlanning.jsx';
import { useIntervenants, FormIntervenant, nomIntervenant, useEquipesPose, champsEquipe, estEquipe, membresEquipe } from './Intervenants.jsx';
import { CATEGORIES_TACHE, PRIORITES, STATUTS_TACHE, TYPES_SAV, CATEGORIES_EVT, FAMILLES, ETAPES, ETAPE_LABEL, faitCommercial } from '../lib/constantes.js';
import { televerser } from './Partages.jsx';
import { isoJour, versLocalInput, nomComplet, heureFr, dateFr, nomClient } from '../lib/format.js';
import { estProfusion } from '../lib/marque.js';
import { useMeteo, meteoDu, vigilanceDu } from './Meteo.jsx';

export const signalerMaj = () => window.dispatchEvent(new Event('lms:maj'));

/** Liste courte des chantiers accessibles (pour les listes déroulantes) */
export async function chantiersCourts(estTerrain) {
  if (estTerrain) {
    const d = await q(supabase.from('chantiers_terrain').select('id, numero, intitule, client_id, client_nom, client_prenom, adresse, code_postal, ville').order('numero', { ascending: false }));
    return d.map((c) => ({ ...c, libelle: `${c.numero} — ${[c.client_nom, c.client_prenom].filter(Boolean).join(' ')} — ${c.intitule}` }));
  }
  const d = await q(supabase.from('chantiers').select('id, numero, intitule, client_id, adresse, code_postal, ville, etape, clients(nom, prenom, telephone)').neq('etape', 'perdu').order('numero', { ascending: false }).limit(2000));
  return d.map((c) => ({ ...c, client_nom: c.clients?.nom, libelle: `${c.numero} — ${[c.clients?.nom, c.clients?.prenom].filter(Boolean).join(' ')} — ${c.intitule}${c.ville ? ` (${c.ville})` : ''}` }));
}

export function useChantiers() {
  const { estTerrain } = useAuth();
  const [liste, setListe] = useState([]);
  useEffect(() => { chantiersCourts(estTerrain).then(setListe).catch(() => setListe([])); }, [estTerrain]);
  return liste;
}

const nul = (v) => (v === '' || v === undefined ? null : v);
const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(String(v).replace(',', '.')));

/* ================= TÂCHE ================= */
/** Choix d'un dossier : on tape le nom du client (ou le n° de dossier, la ville…) et/ou on choisit dans la liste */
/** Choix d'un dossier : barre de recherche (client, n°, ville, intitulé) avec la liste des résultats juste dessous */
export function ChoixChantier({ id, value, onChange, chantiers, vide = '— Aucun —' }) {
  const [recherche, setRecherche] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState(0);
  const sansAccent = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const mots = sansAccent(recherche).split(/\s+/).filter(Boolean);
  const liste = (mots.length ? chantiers.filter((c) => { const t = sansAccent(`${c.libelle} ${c.client_nom || ''} ${c.client_prenom || ''} ${c.numero || ''} ${c.ville || ''}`); return mots.every((m) => t.includes(m)); }) : chantiers).slice(0, 30);
  const choisi = chantiers.find((c) => c.id === value);
  const choisir = (c) => { onChange(c ? c.id : ''); setRecherche(''); setOuvert(false); };
  return (
    <div className="choix-dossier">
      {choisi && !ouvert ? (
        <div className="cd-choisi">
          <span>{choisi.libelle}</span>
          <button type="button" className="cd-changer" onClick={() => { setOuvert(true); setActif(0); }}>Changer</button>
          <button type="button" className="cd-vider" onClick={() => choisir(null)} aria-label="Retirer le dossier" title={vide}>×</button>
        </div>
      ) : (
        <input id={id} type="search" autoComplete="off" placeholder="Rechercher le dossier : nom du client, n° de dossier, ville…" value={recherche} aria-label="Rechercher un dossier"
          onFocus={() => setOuvert(true)} onBlur={() => setTimeout(() => setOuvert(false), 180)}
          onChange={(e) => { setRecherche(e.target.value); setOuvert(true); setActif(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActif((a) => Math.min(a + 1, liste.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActif((a) => Math.max(a - 1, 0)); }
            else if (e.key === 'Enter' && liste[actif]) { e.preventDefault(); choisir(liste[actif]); }
            else if (e.key === 'Escape') setOuvert(false);
          }} />
      )}
      {ouvert && (
        <div className="cd-liste" role="listbox">
          {!choisi && !mots.length && <div className="cd-aide">{vide} — tapez quelques lettres pour trouver un dossier</div>}
          {choisi && <button type="button" className="cd-option cd-aucun" onMouseDown={(e) => { e.preventDefault(); choisir(null); }}>{vide}</button>}
          {liste.length === 0 && mots.length > 0 && <div className="cd-aide">Aucun dossier ne correspond à « {recherche} »</div>}
          {(mots.length || choisi ? liste : liste.slice(0, 8)).map((c, i) => (
            <button type="button" key={c.id} role="option" aria-selected={c.id === value} className={`cd-option ${i === actif ? 'actif' : ''} ${c.id === value ? 'choisi' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); choisir(c); }} onMouseEnter={() => setActif(i)}>{c.libelle}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TacheForm({ tache, defauts = {}, onFini }) {
  const { profil, actifs } = useAuth();
  const toast = useToast();
  const chantiers = useChantiers();
  const [f, setF] = useState(() => ({
    titre: '', description: '', categorie: 'general', responsable_id: profil.id, concernes: [], chantier_id: null, sav_id: null, parent_id: null,
    echeance: isoJour(), priorite: 'normale', statut: 'a_faire', recurrence: 'aucune', ...defauts, ...(tache || {}),
  }));
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.titre.trim()) return toast('Le titre est obligatoire.', 'erreur');
    setEnvoi(true);
    const ch = chantiers.find((c) => c.id === f.chantier_id);
    const ligne = {
      titre: f.titre.trim(), description: nul(f.description), categorie: f.categorie, responsable_id: nul(f.responsable_id), concernes: f.concernes,
      chantier_id: nul(f.chantier_id), client_id: ch?.client_id || nul(f.client_id), sav_id: nul(f.sav_id), parent_id: nul(f.parent_id),
      echeance: nul(f.echeance), priorite: f.priorite, statut: f.statut, recurrence: f.recurrence,
    };
    try {
      if (tache?.id) await q(supabase.from('taches').update(ligne).eq('id', tache.id));
      else await q(supabase.from('taches').insert({ ...ligne, created_by: profil.id }));
      toast(tache?.id ? 'Tâche modifiée' : 'Tâche créée');
      signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const basculer = (id) => setF((x) => ({ ...x, concernes: x.concernes.includes(id) ? x.concernes.filter((i) => i !== id) : [...x.concernes, id] }));
  return (
    <form onSubmit={enregistrer} className="formulaire">
      <Champ label="Titre *" large><input id="t-titre" value={f.titre} onChange={set('titre')} placeholder="Ex. : Relancer le devis de Mme Martin" autoFocus required /></Champ>
      <Champ label="Description" large><textarea id="t-desc" rows={3} value={f.description || ''} onChange={set('description')} /></Champ>
      <Champ label="Catégorie"><select id="t-cat" value={f.categorie} onChange={set('categorie')}>{Object.entries({ ...CATEGORIES_TACHE, probleme_chantier: 'Problème chantier', amelioration: 'Amélioration continue' }).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Responsable"><SelectUtilisateur id="t-resp" equipe={actifs} value={f.responsable_id} onChange={set('responsable_id')} /></Champ>
      <Champ label="Échéance"><input id="t-ech" type="date" value={f.echeance || ''} onChange={set('echeance')} /></Champ>
      <Champ label="Priorité"><select id="t-prio" value={f.priorite} onChange={set('priorite')}>{Object.entries(PRIORITES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Champ>
      <Champ label="Statut"><select id="t-statut" value={f.statut} onChange={set('statut')}>{Object.entries(STATUTS_TACHE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Champ>
      <Champ label="Récurrence" aide="Une nouvelle tâche est créée automatiquement à la validation."><select id="t-rec" value={f.recurrence} onChange={set('recurrence')}><option value="aucune">Aucune</option><option value="quotidienne">Chaque jour</option><option value="hebdomadaire">Chaque semaine</option><option value="mensuelle">Chaque mois</option></select></Champ>
      <Champ label="Chantier associé" large><ChoixChantier id="t-ch" value={f.chantier_id} onChange={(v) => setF((x) => ({ ...x, chantier_id: v || null }))} chantiers={chantiers} /></Champ>
      <div className="champ champ-large">
        <span className="champ-label">Collaborateurs concernés</span>
        <div className="puces-choix">
          {actifs.filter((u) => u.id !== f.responsable_id).map((u) => (
            <button type="button" key={u.id} className={f.concernes.includes(u.id) ? 'choisi' : ''} onClick={() => basculer(u.id)}>{nomComplet(u)}</button>
          ))}
        </div>
      </div>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{tache?.id ? 'Enregistrer' : 'Créer la tâche'}</Bouton></div>
    </form>
  );
}

/* ================= SAV ================= */
export function SavForm({ sav, defauts = {}, onFini }) {
  const { profil, actifs, voitTout } = useAuth();
  const toast = useToast();
  const chantiers = useChantiers();
  const [photos, setPhotos] = useState([]);
  const [f, setF] = useState(() => ({
    client_nom: '', telephone: '', adresse: '', reference: '', chantier_id: null, client_id: null, produit: '', fournisseur: '', description: '',
    urgence: 'normale', type: 'a_determiner', assigne_a: null, ...defauts, ...(sav || {}),
  }));
  const [envoi, setEnvoi] = useState(false);
  // Fournisseurs connus, proposés à la saisie pour que les statistiques SAV regroupent bien
  const [fournisseursConnus, setFournisseursConnus] = useState([]);
  useEffect(() => { q(supabase.from('fournisseurs').select('nom').eq('actif', true).order('nom').limit(500)).then((l) => setFournisseursConnus(l.map((x) => x.nom))).catch(() => {}); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const choisirChantier = (id) => {
    const c = chantiers.find((x) => x.id === id);
    setF((x) => ({ ...x, chantier_id: id || null, client_id: c?.client_id || null, reference: c?.numero || x.reference,
      client_nom: c ? [c.clients?.prenom || c.client_prenom, c.client_nom].filter(Boolean).join(' ') : x.client_nom,
      telephone: c?.clients?.telephone || x.telephone, adresse: c ? [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ') : x.adresse }));
  };
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.client_nom.trim() || !f.produit.trim() || !f.description.trim()) return toast('Client, produit et description sont obligatoires.', 'erreur');
    setEnvoi(true);
    const ligne = {
      client_nom: f.client_nom.trim(), telephone: nul(f.telephone), adresse: nul(f.adresse), reference: nul(f.reference), chantier_id: nul(f.chantier_id),
      client_id: nul(f.client_id), produit: f.produit.trim(), fournisseur: nul(f.fournisseur), description: f.description.trim(),
      urgence: f.urgence, type: f.type, assigne_a: nul(f.assigne_a),
    };
    try {
      let id = sav?.id;
      if (id) await q(supabase.from('sav').update(ligne).eq('id', id));
      else {
        const r = await q(supabase.from('sav').insert({ ...ligne, declare_par: profil.id }).select('id, numero').single());
        id = r.id;
        for (const p of photos) await televerser(p, { entite: 'sav', id, dossier: 'sav', auteur: profil.id });
        toast(`SAV ${r.numero} déclaré${photos.length ? ` avec ${photos.length} photo(s)` : ''}`);
      }
      if (sav?.id) toast('SAV modifié');
      signalerMaj(); onFini?.(id);
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form onSubmit={enregistrer} className="formulaire">
      <Champ label="Chantier concerné (facultatif)" large><ChoixChantier id="s-ch" value={f.chantier_id} onChange={choisirChantier} chantiers={chantiers} vide="— Aucun / client hors chantier —" /></Champ>
      <Champ label="Nom du client *"><input id="s-client" value={f.client_nom} onChange={set('client_nom')} required /></Champ>
      <Champ label="Téléphone"><input id="s-tel" type="tel" value={f.telephone || ''} onChange={set('telephone')} /></Champ>
      <Champ label="Adresse" large><input id="s-adr" value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="N° chantier ou facture"><input id="s-ref" value={f.reference || ''} onChange={set('reference')} /></Champ>
      <Champ label="Produit concerné *"><input id="s-prod" value={f.produit} onChange={set('produit')} placeholder="Ex. : porte d'entrée alu" required /></Champ>
      <Champ label="Marque / fournisseur"><input id="s-four" list="s-four-liste" value={f.fournisseur || ''} onChange={set('fournisseur')} /><datalist id="s-four-liste">{fournisseursConnus.map((n) => <option key={n} value={n} />)}</datalist></Champ>
      <Champ label="Urgence">
        <div className="segments">
          {Object.entries(PRIORITES).map(([k, v]) => <button type="button" key={k} className={`seg seg-${v.ton} ${f.urgence === k ? 'choisi' : ''}`} onClick={() => set('urgence')(k)}>{v.label}</button>)}
        </div>
      </Champ>
      <Champ label="Description du problème *" large><textarea id="s-desc" rows={3} value={f.description} onChange={set('description')} required /></Champ>
      <Champ label="Type de SAV"><select id="s-type" value={f.type} onChange={set('type')}>{Object.entries(TYPES_SAV).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      {voitTout && <Champ label="Attribuer à"><SelectUtilisateur id="s-assigne" equipe={actifs} value={f.assigne_a} onChange={set('assigne_a')} /></Champ>}
      {!sav?.id && (
        <Champ label="Photos / vidéo" large aide={photos.length ? `${photos.length} fichier(s) prêt(s) à envoyer` : 'Ajoutez autant de photos que nécessaire.'}>
          <BoutonsPhotos video nombre={photos.length} onFichiers={(f) => setPhotos((p) => [...p, ...f])} />
        </Champ>
      )}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{sav?.id ? 'Enregistrer' : 'Déclarer le SAV'}</Bouton></div>
    </form>
  );
}

/* ================= CLIENT ================= */
export function ClientForm({ client, onFini }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [f, setF] = useState(() => ({ type: 'particulier', civilite: '', nom: '', prenom: '', societe: '', email: '', telephone: '', telephone2: '', adresse: '', code_postal: '', ville: '', origine: '', commentaires: '', ...(client || {}) }));
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.nom.trim()) return toast('Le nom est obligatoire.', 'erreur');
    setEnvoi(true);
    const champs = ['type', 'civilite', 'nom', 'prenom', 'societe', 'email', 'telephone', 'telephone2', 'adresse', 'code_postal', 'ville', 'origine', 'commentaires'];
    const ligne = Object.fromEntries(champs.map((k) => [k, k === 'nom' || k === 'type' ? f[k] : nul(f[k])]));
    try {
      let id = client?.id;
      if (id) await q(supabase.from('clients').update(ligne).eq('id', id));
      else id = (await q(supabase.from('clients').insert({ ...ligne, created_by: profil.id }).select('id').single())).id;
      toast(client?.id ? 'Client modifié' : 'Client ajouté');
      signalerMaj(); onFini?.(id);
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form onSubmit={enregistrer} className="formulaire">
      <Champ label="Type"><select id="c-type" value={f.type} onChange={set('type')}><option value="particulier">Particulier</option><option value="professionnel">Professionnel</option></select></Champ>
      <Champ label="Civilité"><select id="c-civ" value={f.civilite || ''} onChange={set('civilite')}><option value="">—</option><option>M.</option><option>Mme</option><option>M. et Mme</option></select></Champ>
      <Champ label="Nom *"><input id="c-nom" value={f.nom} onChange={set('nom')} required autoFocus /></Champ>
      <Champ label="Prénom"><input id="c-prenom" value={f.prenom || ''} onChange={set('prenom')} /></Champ>
      {f.type === 'professionnel' && <Champ label="Société" large><input id="c-soc" value={f.societe || ''} onChange={set('societe')} /></Champ>}
      <Champ label="Téléphone"><input id="c-tel" type="tel" value={f.telephone || ''} onChange={set('telephone')} /></Champ>
      <Champ label="Téléphone 2"><input id="c-tel2" type="tel" value={f.telephone2 || ''} onChange={set('telephone2')} /></Champ>
      <Champ label="E-mail" large><input id="c-mail" type="email" value={f.email || ''} onChange={set('email')} /></Champ>
      <Champ label="Adresse de facturation" large><input id="c-adr" value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="Code postal"><input id="c-cp" value={f.code_postal || ''} onChange={set('code_postal')} inputMode="numeric" /></Champ>
      <Champ label="Ville"><input id="c-ville" value={f.ville || ''} onChange={set('ville')} /></Champ>
      <Champ label="Origine du contact"><select id="c-orig" value={f.origine || ''} onChange={set('origine')}><option value="">—</option>{['Site internet', 'Bouche-à-oreille', 'Showroom', 'Salon', 'Réseaux sociaux', 'Prescripteur', 'Ancien client', 'Autre'].map((o) => <option key={o}>{o}</option>)}</select></Champ>
      <Champ label="Commentaires" large><textarea id="c-com" rows={2} value={f.commentaires || ''} onChange={set('commentaires')} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{client?.id ? 'Enregistrer' : 'Ajouter le client'}</Bouton></div>
    </form>
  );
}

/* ================= CHANTIER ================= */
export function ChantierForm({ chantier, clientId, onFini }) {
  const { profil, actifs, voitTout, voitChiffres } = useAuth();
  const toast = useToast();
  const [clients, setClients] = useState([]);
  const [f, setF] = useState(() => ({
    client_id: clientId || '', intitule: '', famille_produit: 'menuiserie_pvc', description: '', adresse: '', code_postal: '', ville: '',
    // Nouveau dossier : devis en cours par défaut (jamais « signé » sans action volontaire, sinon il compte dans le CA signé)
    etape: 'devis', commercial_id: profil.role === 'commercial' ? profil.id : null, responsable_id: null, date_devis: isoJour(), date_relance: '', date_signature: '',
    date_pose_prevue: '', prix_vente_ht: '', taux_tva: 10, achats_ht: '', sous_traitance_ht: '', livraison_ht: '', consommables_ht: '', autres_couts_ht: '',
    deplacements_ht: '', heures_prevues: '', instructions: '', materiel: '', ...(chantier || {}),
  }));
  const [envoi, setEnvoi] = useState(false);
  const [agences, setAgences] = useState([]);
  useEffect(() => {
    supabase.from('clients').select('id, nom, prenom, civilite, societe, adresse, code_postal, ville').order('nom').then(({ data }) => setClients(data || []));
    supabase.from('agences').select('id, nom').order('nom').then(({ data }) => setAgences(data || []));
  }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const choisirClient = (id) => {
    const c = clients.find((x) => x.id === id);
    setF((x) => ({ ...x, client_id: id, adresse: x.adresse || c?.adresse || '', code_postal: x.code_postal || c?.code_postal || '', ville: x.ville || c?.ville || '' }));
  };
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.client_id || !f.intitule.trim()) return toast('Client et intitulé obligatoires.', 'erreur');
    // Un dossier « signé » entre dans le CA signé : on vérifie que c'est voulu
    if (!['prospect', 'devis', 'perdu'].includes(f.etape) && !(Number(String(f.prix_vente_ht).replace(',', '.')) > 0)
      && !window.confirm('Ce dossier est enregistré comme SIGNÉ sans montant de vente.\nIl comptera dans les devis signés. Continuer ?\n\n(Annuler pour revenir et choisir l’étape « Devis en cours » ou saisir le prix.)')) return;
    setEnvoi(true);
    const ligne = {
      client_id: f.client_id, intitule: f.intitule.trim(), famille_produit: f.famille_produit, description: nul(f.description), adresse: nul(f.adresse),
      code_postal: nul(f.code_postal), ville: nul(f.ville), etape: f.etape, commercial_id: nul(f.commercial_id), responsable_id: nul(f.responsable_id),
      date_devis: nul(f.date_devis), date_relance: nul(f.date_relance), date_signature: nul(f.date_signature), date_pose_prevue: nul(f.date_pose_prevue),
      taux_tva: num(f.taux_tva),
      ...(voitChiffres ? { prix_vente_ht: num(f.prix_vente_ht), achats_ht: num(f.achats_ht), sous_traitance_ht: num(f.sous_traitance_ht),
        livraison_ht: num(f.livraison_ht), consommables_ht: num(f.consommables_ht), autres_couts_ht: num(f.autres_couts_ht), deplacements_ht: num(f.deplacements_ht) } : {}),
      heures_prevues: num(f.heures_prevues), instructions: nul(f.instructions), materiel: nul(f.materiel),
      ...(f.agence_id ? { agence_id: f.agence_id } : {}),
      heures_reelles_manuelles: f.heures_reelles_manuelles === '' || f.heures_reelles_manuelles === null || f.heures_reelles_manuelles === undefined ? null : num(f.heures_reelles_manuelles),
    };
    try {
      let id = chantier?.id;
      // Adresse modifiée : la position sur la carte sera recalculée
      const adresseChangee = chantier && ['adresse', 'code_postal', 'ville'].some((k) => (chantier[k] || null) !== ligne[k]);
      if (id) await q(supabase.from('chantiers').update(adresseChangee ? { ...ligne, lat: null, lng: null } : ligne).eq('id', id));
      else id = (await q(supabase.from('chantiers').insert({ ...ligne, created_by: profil.id }).select('id').single())).id;
      toast(chantier?.id ? 'Chantier modifié' : 'Chantier créé');
      signalerMaj(); onFini?.(id);
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const champNum = (k, l, aide) => <Champ label={l} aide={aide}><input id={`ch-${k}`} inputMode="decimal" value={f[k] ?? ''} onChange={set(k)} placeholder="0" /></Champ>;
  return (
    <form onSubmit={enregistrer} className="formulaire">
      <Champ label="Client *" large><select id="ch-client" value={f.client_id} onChange={(e) => choisirClient(e.target.value)} required><option value="">— Choisir —</option>{clients.map((c) => <option key={c.id} value={c.id}>{nomClient(c)}{c.ville ? ` (${c.ville})` : ''}</option>)}</select></Champ>
      <Champ label="Intitulé *" large><input id="ch-int" value={f.intitule} onChange={set('intitule')} placeholder="Ex. : Remplacement 6 fenêtres PVC" required /></Champ>
      <Champ label="Famille de produits"><select id="ch-fam" value={f.famille_produit} onChange={set('famille_produit')}>{Object.entries(FAMILLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Étape"><select id="ch-etape" value={f.etape} onChange={set('etape')}>{[...ETAPES, ['perdu', 'Devis perdu']].map(([k]) => <option key={k} value={k}>{ETAPE_LABEL[k]}</option>)}</select></Champ>
      <Champ label="Commercial"><SelectUtilisateur id="ch-com" equipe={actifs} value={f.commercial_id} onChange={set('commercial_id')} filtre={faitCommercial} /></Champ>
      <Champ label="Responsable du chantier"><SelectUtilisateur id="ch-resp" equipe={actifs} value={f.responsable_id} onChange={set('responsable_id')} /></Champ>
      {agences.length > 1 && <Champ label="Agence"><select id="ch-agence" value={f.agence_id || ''} onChange={set('agence_id')}><option value="">Agence du créateur</option>{agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}</select></Champ>}
      <Champ label="Adresse du chantier" large><input id="ch-adr" value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="Code postal"><input id="ch-cp" value={f.code_postal || ''} onChange={set('code_postal')} /></Champ>
      <Champ label="Ville"><input id="ch-ville" value={f.ville || ''} onChange={set('ville')} /></Champ>
      <Champ label="Date du devis"><input id="ch-ddevis" type="date" value={f.date_devis || ''} onChange={set('date_devis')} /></Champ>
      <Champ label="Date de relance"><input id="ch-drel" type="date" value={f.date_relance || ''} onChange={set('date_relance')} /></Champ>
      <Champ label="Date de signature" aide="Renseignée automatiquement au passage en « Devis signé »."><input id="ch-dsign" type="date" value={f.date_signature || ''} onChange={set('date_signature')} /></Champ>
      <Champ label="Date de pose prévue"><input id="ch-dpose" type="date" value={f.date_pose_prevue || ''} onChange={set('date_pose_prevue')} /></Champ>
      <div className="separateur champ-large">{voitChiffres ? 'Montants et coûts (HT)' : 'Pose'}</div>
      {voitChiffres && champNum('prix_vente_ht', 'Prix de vente HT *', 'Se met à jour tout seul avec les devis du dossier (somme des devis signés).')}
      {voitChiffres && <Champ label="TVA"><select id="ch-tva" value={f.taux_tva} onChange={set('taux_tva')}><option value={5.5}>5,5 %</option><option value={10}>10 %</option><option value={20}>20 %</option></select></Champ>}
      {voitChiffres && <>
      {champNum('achats_ht', 'Achats fournisseurs HT')}
      {champNum('sous_traitance_ht', 'Sous-traitance HT')}
      {champNum('livraison_ht', 'Frais de livraison HT')}
      {champNum('consommables_ht', 'Consommables HT')}
      {champNum('deplacements_ht', 'Déplacements HT')}
      {champNum('autres_couts_ht', 'Autres coûts directs HT')}
      </>}
      {champNum('heures_prevues', 'Heures de pose prévues', voitChiffres ? 'Main-d’œuvre prévisionnelle = heures × coût horaire chargé (Paramètres).' : undefined)}
      <Champ label="Heures réelles (facultatif)" aide="Laissez vide pour utiliser les heures chronométrées par les poseurs."><input id="ch-hreel" inputMode="decimal" value={f.heures_reelles_manuelles ?? ''} onChange={set('heures_reelles_manuelles')} /></Champ>
      <div className="separateur champ-large">Terrain</div>
      <Champ label="Instructions particulières" large><textarea id="ch-instr" rows={2} value={f.instructions || ''} onChange={set('instructions')} /></Champ>
      <Champ label="Matériel nécessaire" large><input id="ch-mat" value={f.materiel || ''} onChange={set('materiel')} placeholder="Nacelle, échafaudage…" /></Champ>
      {!voitTout && profil.role !== 'commercial' && <p className="discret">Seuls la direction, l'administration et les commerciaux modifient les chantiers.</p>}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{chantier?.id ? 'Enregistrer' : 'Créer le chantier'}</Bouton></div>
    </form>
  );
}

/* ================= ÉVÉNEMENT DE PLANNING ================= */
const DUREE_RDV = 3600000; // rendez-vous commercial : 1 h par défaut
export function EvenementForm({ evt, defauts = {}, onFini }) {
  const { profil, actifs, voitTout, parAgence } = useAuth();
  const toast = useToast();
  const chantiers = useChantiers();
  const debutDefaut = new Date(); debutDefaut.setHours(debutDefaut.getHours() + 1, 0, 0, 0);
  const [f, setF] = useState(() => [{
    titre: '', categorie: profil.role === 'commercial' ? 'rdv_commercial' : 'pose', debut: versLocalInput(debutDefaut), fin: versLocalInput(new Date(debutDefaut.getTime() + 2 * 3600000)),
    responsable_id: profil.id, equipe: [], adresse: '', chantier_id: null, vehicule: '', materiel: '', instructions: '', statut: 'prevu', prive: false, repetition: 'aucune', occurrences: 4,
    ...defauts, ...(evt ? { ...evt, debut: versLocalInput(evt.debut), fin: versLocalInput(evt.fin) } : {}),
  }].map((x) => (!evt && x.categorie === 'rdv_commercial' ? { ...x, fin: versLocalInput(new Date(new Date(x.debut).getTime() + DUREE_RDV)) } : x))[0]);
  const [conflits, setConflits] = useState(null);
  const [controles, setControles] = useState(null);
  const meteo = useMeteo(estProfusion && ['pose', 'livraison', 'finition'].includes(f.categorie));
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  // SAV ouverts (pour relier l'intervention à sa fiche)
  const [savsOuverts, setSavsOuverts] = useState([]);
  useEffect(() => {
    if (!['sav', 'depannage'].includes(f.categorie)) return;
    supabase.from('sav').select('id, numero, client_nom, produit, adresse, chantier_id, statut').not('statut', 'in', '(resolu,cloture)').order('created_at', { ascending: false }).limit(300).then(({ data }) => setSavsOuverts(data || []));
  }, [f.categorie]);
  const choisirChantier = (id) => {
    const c = chantiers.find((x) => x.id === id);
    setF((x) => ({ ...x, chantier_id: id || null, adresse: c ? [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ') : x.adresse, titre: (x.titre && x.titre !== x._titreModele ? x.titre : '') || (c ? `${c.client_nom} — ${c.intitule}` : x.titre) }));
  };
  // Client hors dossier (prospect, RDV commercial…) : nom et téléphone saisis ici, fiche client créée ou retrouvée à l'enregistrement
  const [cli, setCli] = useState({ nom: defauts._client || '', telephone: '', email: '' });
  useEffect(() => {
    if (!evt?.client_id || evt?.chantier_id) return;
    supabase.from('clients').select('nom, prenom, telephone, email').eq('id', evt.client_id).maybeSingle().then(({ data }) => { if (data) { const nom = [data.prenom, data.nom].filter(Boolean).join(' '); setCli({ nom, telephone: data.telephone || '', email: data.email || '', _choisi: nom }); } });
  }, [evt?.client_id, evt?.chantier_id]);
  // Recherche par nom dans les clients et les contacts (Demandes, Revel'Home) de la société : coordonnées remplies d'un clic
  const [sugg, setSugg] = useState([]);
  const [demandeLiee, setDemandeLiee] = useState(null);
  useEffect(() => {
    const t = cli.nom.trim();
    if (t.length < 2 || cli._choisi === t) { setSugg([]); return undefined; }
    const mots = t.replace(/[%,()*]/g, ' ').split(/\s+/).filter((m) => m.length >= 2).slice(0, 3);
    if (!mots.length) { setSugg([]); return undefined; }
    const filtre = (cols) => mots.map((m) => cols.map((c) => `${c}.ilike.%${m}%`).join(',')).join(',');
    const id = setTimeout(async () => {
      const [cl, de] = await Promise.all([
        supabase.from('clients').select('id, nom, prenom, telephone, email, adresse, code_postal, ville, agence_id').or(filtre(['nom', 'prenom', 'societe'])).limit(25),
        supabase.from('demandes').select('id, nom, prenom, telephone, email, adresse, code_postal, ville, agence_id, statut, projet').or(filtre(['nom', 'prenom'])).neq('statut', 'convertie').order('created_at', { ascending: false }).limit(25),
      ]);
      const norm = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const ok = (x) => { const txt = norm(`${x.prenom || ''} ${x.nom || ''}`); return mots.every((m) => txt.includes(norm(m))); };
      const tel9 = (x) => String(x || '').replace(/\D/g, '').replace(/^33/, '0').slice(-9);
      const clients = parAgence(cl.data || []).filter(ok).map((x) => ({ ...x, source: 'client' }));
      const vus = new Set(clients.map((x) => tel9(x.telephone)).filter(Boolean));
      const contacts = parAgence(de.data || []).filter(ok).filter((x) => !x.telephone || !vus.has(tel9(x.telephone))).map((x) => ({ ...x, source: 'contact' }));
      setSugg([...clients, ...contacts].slice(0, 8));
    }, 250);
    return () => clearTimeout(id);
  }, [cli.nom, cli._choisi, parAgence]);
  const choisirSugg = (x) => {
    const nom = [x.prenom, x.nom].filter(Boolean).join(' ');
    setCli({ nom, telephone: x.telephone || '', email: x.email || '', _choisi: nom });
    setSugg([]);
    const adr = [x.adresse, x.code_postal, x.ville].filter(Boolean).join(' ');
    setF((y) => ({ ...y, client_id: x.source === 'client' ? x.id : null, adresse: y.adresse || adr, titre: y.titre || `${nom} — ${CATEGORIES_EVT[y.categorie]?.label || 'Rendez-vous'}` }));
    setDemandeLiee(x.source === 'contact' ? x : null);
  };
  const clientHorsDossier = async () => {
    const nom = cli.nom.trim(), tel = cli.telephone.trim(), mail = cli.email.trim();
    if (!nom && !tel) return nul(f.client_id);
    const cle = tel.replace(/\D/g, '').replace(/^33/, '0').slice(-9);
    // Déjà rattaché : on complète la fiche
    if (f.client_id) {
      const maj = {}; if (tel) maj.telephone = tel; if (mail) maj.email = mail;
      if (Object.keys(maj).length) await supabase.from('clients').update(maj).eq('id', f.client_id);
      return f.client_id;
    }
    // Même téléphone qu'un client existant : on le reprend
    if (cle.length === 9) {
      const { data } = await supabase.from('clients').select('id, telephone').ilike('telephone', `%${cle.slice(-4)}%`).limit(50);
      const ex = (data || []).find((x) => String(x.telephone || '').replace(/\D/g, '').replace(/^33/, '0').slice(-9) === cle);
      if (ex) return ex.id;
    }
    const mots = nom.split(/\s+/);
    const majus = mots.filter((w) => w.length > 1 && w === w.toUpperCase());
    const n = majus.length && majus.length < mots.length ? majus.join(' ') : mots.length > 1 ? mots.slice(1).join(' ') : nom;
    const p = majus.length && majus.length < mots.length ? mots.filter((w) => !majus.includes(w)).join(' ') : mots.length > 1 ? mots[0] : null;
    const adr = String(f.adresse || '').match(/^(.*?),?\s*(\d{5})\s+(.+)$/);
    if (demandeLiee && [demandeLiee.prenom, demandeLiee.nom].filter(Boolean).join(' ') === nom) {
      const d = demandeLiee;
      const c = await q(supabase.from('clients').insert({ type: 'particulier', nom: d.nom || nom, prenom: d.prenom || null, telephone: nul(tel) || d.telephone || null, email: nul(mail) || d.email || null, adresse: d.adresse || null, code_postal: d.code_postal || null, ville: d.ville || null, origine: 'Contact', created_by: profil.id, ...(d.agence_id ? { agence_id: d.agence_id } : {}) }).select('id').single());
      return c.id;
    }
    const c = await q(supabase.from('clients').insert({ type: 'particulier', nom: n || nom || 'Client', prenom: p, telephone: nul(tel), email: nul(mail), adresse: adr ? adr[1] || null : nul(f.adresse), code_postal: adr?.[2] || null, ville: adr?.[3] || null, origine: f.categorie === 'showroom' ? 'Showroom' : null, created_by: profil.id }).select('id').single());
    return c.id;
  };
  const basculer = (id) => setF((x) => ({ ...x, equipe: x.equipe.includes(id) ? x.equipe.filter((i) => i !== id) : [...x.equipe, id] }));
  const [externesTous, rechExternes] = useIntervenants();
  const [equipesToutes] = useEquipesPose();
  const externes = parAgence(externesTous);
  const equipesPose = parAgence(equipesToutes);
  const [nouvelExterne, setNouvelExterne] = useState(false);
  const basculerExterne = (nom) => setF((x) => { const l = x.intervenants || []; return { ...x, intervenants: l.includes(nom) ? l.filter((n) => n !== nom) : [...l, nom] }; });

  const enregistrer = async (e, forcer = false, forcerControles = false) => {
    e?.preventDefault();
    const titre = f.titre.trim() || (cli.nom.trim() ? `${cli.nom.trim()} — ${CATEGORIES_EVT[f.categorie]?.label || 'Rendez-vous'}` : '');
    if (!titre) return toast('Le titre est obligatoire.', 'erreur');
    const debut = new Date(f.debut), fin = new Date(f.fin);
    if (!(fin > debut)) return toast("L'heure de fin doit être après l'heure de début.", 'erreur');
    setEnvoi(true);
    const personnes = [...new Set([f.responsable_id, ...f.equipe].filter(Boolean))];
    try {
      if (!forcer && (personnes.length || f.intervenants?.length)) {
        let req = supabase.from('evenements').select('id, titre, debut, fin, responsable_id, equipe, intervenants').neq('statut', 'annule').lt('debut', fin.toISOString()).gt('fin', debut.toISOString());
        if (evt?.id) req = req.neq('id', evt.id);
        const autres = await q(req);
        const c = autres.filter((a) => personnes.some((p) => a.responsable_id === p || a.equipe?.includes(p)) || (f.intervenants || []).some((n) => a.intervenants?.includes(n)));
        if (c.length) { setConflits(c); setEnvoi(false); return; }
      }
      // Avant de valider une pose / livraison / finition : ARC, livraison, techniciens (contrôle fait par la base, dans le périmètre de la société)
      if (estProfusion && !forcerControles && ['pose', 'livraison', 'finition'].includes(f.categorie)) {
        const affectes = personnes.length + (f.intervenants?.length || 0);
        const requis = Number(f.techniciens_requis) || null;
        let ctl = [];
        if (f.chantier_id) {
          const { data, error: errCtl } = await supabase.rpc('controles_intervention', { p_chantier: f.chantier_id, p_debut: debut.toISOString(), p_requis: requis, p_affectes: affectes });
          if (!errCtl) ctl = data || [];
        } else if (requis && affectes < requis) ctl.push({ niveau: 'alerte', message: `${requis} technicien(s) requis, ${affectes} affecté(s)` });
        // Météo à l'adresse de la société le jour de l'intervention (gel, pluie, vent)
        if (f.categorie !== 'livraison') for (const a of meteoDu(meteo, debut)?.alertes || []) ctl.push({ niveau: 'alerte', message: `Météo : ${a}` });
        const vg = vigilanceDu(meteo, debut);
        if (vg) ctl.push({ niveau: vg.niveau >= 3 ? 'bloquant' : 'alerte', message: `Vigilance ${vg.couleur} Météo-France${vg.phenomenes?.length ? ` : ${vg.phenomenes.join(', ')}` : ''}` });
        if (ctl.length) { setControles(ctl); setEnvoi(false); return; }
      }
      const c = chantiers.find((x) => x.id === f.chantier_id);
      const clientLibre = !f.chantier_id && !f.sav_id ? await clientHorsDossier() : null;
      const ligne = {
        titre, categorie: f.categorie, debut: debut.toISOString(), fin: fin.toISOString(), responsable_id: nul(f.responsable_id), equipe: f.equipe, intervenants: f.intervenants?.length ? f.intervenants : null,
        adresse: nul(f.adresse), chantier_id: nul(f.chantier_id), sav_id: nul(f.sav_id), client_id: c?.client_id || clientLibre || nul(f.client_id), vehicule: nul(f.vehicule), materiel: nul(f.materiel),
        instructions: nul(f.instructions), statut: f.statut, prive: !!f.prive, ...(estProfusion ? { techniciens_requis: Number(f.techniciens_requis) || null } : {}),
      };
      if (evt?.id) await q(supabase.from('evenements').update(ligne).eq('id', evt.id));
      else if (f.repetition !== 'aucune') {
        const serie = crypto.randomUUID();
        const n = Math.min(52, Math.max(2, Number(f.occurrences) || 2));
        const lignes = Array.from({ length: n }, (_, i) => {
          const d = new Date(debut), fi = new Date(fin);
          if (f.repetition === 'hebdomadaire') { d.setDate(d.getDate() + 7 * i); fi.setDate(fi.getDate() + 7 * i); }
          else if (f.repetition === 'quotidienne') { d.setDate(d.getDate() + i); fi.setDate(fi.getDate() + i); }
          else { d.setMonth(d.getMonth() + i); fi.setMonth(fi.getMonth() + i); }
          return { ...ligne, debut: d.toISOString(), fin: fi.toISOString(), serie_id: serie, created_by: profil.id };
        });
        await q(supabase.from('evenements').insert(lignes));
      } else await q(supabase.from('evenements').insert({ ...ligne, created_by: profil.id }));
      // Contact des Demandes choisi pour un rendez-vous commercial / métrage : il passe en « RDV pris »
      if (demandeLiee && ['nouvelle', 'contactee'].includes(demandeLiee.statut) && ['rdv_commercial', 'metrage', 'showroom'].includes(f.categorie)) await supabase.from('demandes').update({ statut: 'rdv_pris' }).eq('id', demandeLiee.id);
      toast(evt?.id ? 'Planning modifié' : 'Événement planifié');
      signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };

  const cats = voitTout ? Object.entries(CATEGORIES_EVT) : Object.entries(CATEGORIES_EVT).filter(([k]) => ['rdv_commercial', 'metrage', 'conge', 'absence', 'formation', 'reunion', 'sav', 'depannage', 'showroom'].includes(k));
  return (
    <form onSubmit={enregistrer} className="formulaire">
      {!evt?.id && <ChoixModele debut={f.debut} onChoisir={(m) => setF((x) => ({ ...x, ...m, titre: x.titre && x.titre !== x._titreModele ? x.titre : m.titre, _titreModele: m.titre, instructions: m.instructions || x.instructions }))} />}
      <Champ label="Catégorie"><select id="e-cat" value={f.categorie} onChange={(e) => { const cat = e.target.value; setF((x) => {
        // RDV commercial : créneau d'1 h par défaut (repasse à 2 h si on change de catégorie)
        const dur = new Date(x.fin) - new Date(x.debut);
        if (cat === 'rdv_commercial' && !evt) return { ...x, categorie: cat, fin: versLocalInput(new Date(new Date(x.debut).getTime() + DUREE_RDV)) };
        if (x.categorie === 'rdv_commercial' && dur === DUREE_RDV && !evt) return { ...x, categorie: cat, fin: versLocalInput(new Date(new Date(x.debut).getTime() + 7200000)) };
        return { ...x, categorie: cat };
      }); }}>{cats.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Champ>
      <Champ label="Chantier associé"><ChoixChantier id="e-ch" value={f.chantier_id} onChange={choisirChantier} chantiers={chantiers} vide="— Aucun (client sans dossier) —" /></Champ>
      {!f.chantier_id && !f.sav_id && !['conge', 'absence', 'formation', 'reunion', 'showroom'].includes(f.categorie) && <>
        <Champ label="Client (sans dossier)" aide="Tapez le nom : clients et contacts (Demandes, Revel'Home) sont proposés avec leurs coordonnées. Sinon une fiche client est créée.">
          <div className="autocomplete">
            <input id="e-cli-nom" autoComplete="off" value={cli.nom} onChange={(e) => { const v = e.target.value; setCli((x) => ({ ...x, nom: v, _choisi: undefined })); if (f.client_id && !evt?.client_id) setF((y) => ({ ...y, client_id: null })); setDemandeLiee(null); }} placeholder="Ex. : Jean DUPONT" />
            {sugg.length > 0 && (
              <ul className="autocomplete-liste" role="listbox">
                {sugg.map((x) => (
                  <li key={`${x.source}-${x.id}`} role="option" aria-selected="false" onMouseDown={(e) => { e.preventDefault(); choisirSugg(x); }}>
                    <strong>{[x.prenom, x.nom].filter(Boolean).join(' ')}</strong>
                    <span className="discret"> · {x.source === 'client' ? 'client' : 'contact'}{x.telephone ? ` · ${x.telephone}` : ''}{x.ville ? ` · ${x.ville}` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Champ>
        <Champ label="Téléphone du client"><input id="e-cli-tel" type="tel" inputMode="tel" value={cli.telephone} onChange={(e) => setCli({ ...cli, telephone: e.target.value })} placeholder="06 12 34 56 78" /></Champ>
        <Champ label="E-mail du client"><input id="e-cli-mail" type="email" value={cli.email} onChange={(e) => setCli({ ...cli, email: e.target.value })} /></Champ>
      </>}
      {['sav', 'depannage'].includes(f.categorie) && (() => {
        // Lien avec la fiche SAV : sans lui, le SAV reste « à programmer »
        const suggere = !f.sav_id && savsOuverts.find((x) => { const n = String(x.client_nom || '').trim().toLowerCase(); return n.length >= 3 && String(f.titre || '').toLowerCase().includes(n); });
        return (
          <Champ label="Fiche SAV" large aide={f.sav_id ? 'Le SAV passera en « Programmé » dès que le rendez-vous est confirmé' : 'Choisissez le SAV concerné pour qu’il sorte de « à programmer »'}>
            <select id="e-sav" value={f.sav_id || ''} onChange={(e) => { const x = savsOuverts.find((v) => v.id === e.target.value); setF((y) => ({ ...y, sav_id: e.target.value || null, ...(x && !y.chantier_id && x.chantier_id ? { chantier_id: x.chantier_id } : {}), ...(x && !y.adresse && x.adresse ? { adresse: x.adresse } : {}), ...(x && !y.titre ? { titre: `SAV ${x.numero} — ${x.client_nom || ''}` } : {}) })); }}>
              <option value="">— Aucun —</option>
              {savsOuverts.map((x) => <option key={x.id} value={x.id}>{x.numero} — {x.client_nom || 'Client'}{x.produit ? ` (${x.produit})` : ''}</option>)}
            </select>
            {suggere && <button type="button" className="lien" style={{ marginTop: 6 }} onClick={() => setF((y) => ({ ...y, sav_id: suggere.id, chantier_id: y.chantier_id || suggere.chantier_id || null, adresse: y.adresse || suggere.adresse || '' }))}>Lier au {suggere.numero} — {suggere.client_nom} ?</button>}
          </Champ>
        );
      })()}
      <Champ label="Titre *" large><input id="e-titre" value={f.titre} onChange={set('titre')} required={!cli.nom.trim()} placeholder={cli.nom.trim() ? `${cli.nom.trim()} — ${CATEGORIES_EVT[f.categorie]?.label || ''}` : ''} /></Champ>
      <Champ label="Début"><input id="e-debut" type="datetime-local" value={f.debut} onChange={(e) => { const d = new Date(e.target.value); const dur = new Date(f.fin) - new Date(f.debut); setF((x) => ({ ...x, debut: e.target.value, fin: versLocalInput(new Date(d.getTime() + (dur > 0 ? dur : x.categorie === 'rdv_commercial' ? DUREE_RDV : 7200000))) })); }} /></Champ>
      <Champ label="Fin"><input id="e-fin" type="datetime-local" value={f.fin} onChange={set('fin')} /></Champ>
      {['a_confirmer', 'prevu'].includes(f.statut) && (
        <div className="champ champ-large">
          <span className="champ-label">Créneau</span>
          <div className="puces-choix">
            <button type="button" id="e-confirme" className={f.statut === 'prevu' ? 'choisi' : ''} onClick={() => setF((x) => ({ ...x, statut: 'prevu' }))}>Confirmé</button>
            <button type="button" id="e-a-confirmer" className={f.statut === 'a_confirmer' ? 'choisi' : ''} onClick={() => setF((x) => ({ ...x, statut: 'a_confirmer' }))}>À confirmer avec le client</button>
          </div>
          <span className="champ-aide">{f.statut === 'a_confirmer' ? 'Affiché hachuré au planning ; un bouton « Confirmer » permet de le valider une fois le client d’accord.' : `Rendez-vous ferme${f.categorie === 'metrage' ? ' : le métreur et le client sont d’accord sur la date.' : '.'}`}</span>
        </div>
      )}
      {['pose', 'finition', 'metrage', 'sav', 'depannage'].includes(f.categorie) && (() => {
        // Pose sur plusieurs jours : nombre de jours → date de fin (même heure de fin), et inversement
        const jd = new Date(f.debut), jf = new Date(f.fin);
        const nb = Number.isNaN(jd) || Number.isNaN(jf) ? 1 : Math.max(1, Math.round((new Date(jf.getFullYear(), jf.getMonth(), jf.getDate()) - new Date(jd.getFullYear(), jd.getMonth(), jd.getDate())) / 86400000) + 1);
        const fixer = (n) => { const fin = new Date(jd); fin.setDate(fin.getDate() + n - 1); fin.setHours(jf.getHours() || 17, jf.getMinutes(), 0, 0); if (n > 1 && fin <= jd) fin.setHours(17, 0, 0, 0); setF((x) => ({ ...x, fin: versLocalInput(fin) })); };
        return (
          <Champ label="Durée" aide={nb > 1 ? `Du ${jd.toLocaleDateString('fr-FR')} au ${jf.toLocaleDateString('fr-FR')} : affiché chaque jour dans le planning` : 'Sur une seule journée'}>
            <select id="e-jours" value={nb} onChange={(e) => fixer(Number(e.target.value))}>
              {Array.from({ length: Math.max(15, nb) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? '1 jour' : `${n} jours`}</option>)}
            </select>
          </Champ>
        );
      })()}
      {equipesPose.length > 0 && ['pose', 'finition', 'sav', 'depannage', 'livraison'].includes(f.categorie) && (() => {
        const choisie = equipesPose.find((x) => estEquipe(f, x));
        const parIdF = Object.fromEntries(actifs.map((u) => [u.id, u]));
        return (
          <Champ label="Équipe de pose" large aide="Une seule intervention, visible dans l’espace de chaque membre">
            <div className="puces-choix">{equipesPose.map((x) => <button type="button" key={x.id} className={choisie?.id === x.id ? 'choisi' : ''} style={{ borderColor: x.couleur || undefined }} onClick={() => setF((y) => ({ ...y, ...champsEquipe(x) }))} title={membresEquipe(x, parIdF).join(' + ')}>{x.nom}</button>)}</div>
          </Champ>
        );
      })()}
      <Champ label="Responsable"><SelectUtilisateur id="e-resp" equipe={actifs} value={f.responsable_id} onChange={set('responsable_id')} /></Champ>
      <Champ label="Statut"><select id="e-statut" value={f.statut} onChange={set('statut')}><option value="a_confirmer">À confirmer (hachuré)</option><option value="prevu">Confirmé</option><option value="en_cours">En cours</option><option value="termine">Terminé</option><option value="annule">Annulé</option></select></Champ>
      <div className="champ champ-large">
        <span className="champ-label">Équipe</span>
        <div className="puces-choix">{actifs.filter((u) => u.id !== f.responsable_id).map((u) => <button type="button" key={u.id} className={f.equipe.includes(u.id) ? 'choisi' : ''} onClick={() => basculer(u.id)}>{nomComplet(u)}</button>)}</div>
      </div>
      {voitTout && (
        <div className="champ champ-large">
          <span className="champ-label">Intervenants sans compte (sous-traitants…)</span>
          <div className="puces-choix">
            {[...new Set([...externes.map(nomIntervenant), ...(f.intervenants || [])])].map((n) => { const x = externes.find((i) => nomIntervenant(i) === n); return <button type="button" key={n} className={(f.intervenants || []).includes(n) ? 'choisi' : ''} onClick={() => basculerExterne(n)} title={x ? [x.entreprise, x.metier, x.telephone ? 'rappel SMS' : 'pas de téléphone'].filter(Boolean).join(' · ') : ''}>{n}{x?.entreprise ? ` (${x.entreprise})` : ''}</button>; })}
            <button type="button" className="puce-ajout" onClick={() => setNouvelExterne(true)}>+ Nouvel intervenant</button>
          </div>
        </div>
      )}
      {nouvelExterne && <Modal titre="Nouvel intervenant sans compte" onClose={() => setNouvelExterne(false)}><FormIntervenant onFini={(r) => { setNouvelExterne(false); rechExternes(); if (r) basculerExterne(nomIntervenant(r)); }} /></Modal>}
      <Champ label="Adresse" large><input id="e-adr" value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="Véhicule"><input id="e-veh" value={f.vehicule || ''} onChange={set('vehicule')} /></Champ>
      <Champ label="Matériel"><input id="e-mat" value={f.materiel || ''} onChange={set('materiel')} /></Champ>
      <Champ label="Instructions particulières" large><textarea id="e-instr" rows={2} value={f.instructions || ''} onChange={set('instructions')} /></Champ>
      <label className="champ" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="e-prive" checked={!!f.prive} onChange={(e) => setF((x) => ({ ...x, prive: e.target.checked }))} /> Événement privé (visible seulement par les personnes concernées)</label>
      {!evt?.id && <Champ label="Répéter"><div style={{ display: 'flex', gap: 6 }}><select id="e-rep" value={f.repetition} onChange={set('repetition')}><option value="aucune">Non</option><option value="quotidienne">Chaque jour</option><option value="hebdomadaire">Chaque semaine</option><option value="mensuelle">Chaque mois</option></select>{f.repetition !== 'aucune' && <input id="e-occ" type="number" min={2} max={52} value={f.occurrences} onChange={set('occurrences')} style={{ width: 80 }} aria-label="Nombre de fois" />}</div></Champ>}
      {estProfusion && ['pose', 'livraison', 'finition'].includes(f.categorie) && <Champ label="Techniciens requis" aide="Le planning signale s’il en manque."><input id="e-treq" type="number" min={1} max={20} value={f.techniciens_requis || ''} onChange={set('techniciens_requis')} style={{ width: 90 }} /></Champ>}
      {controles && (
        <div className="bandeau bandeau-alerte champ-large">
          <AlertTriangle size={18} />
          <div>
            <strong>{controles.some((x) => x.niveau === 'bloquant') ? 'Intervention à risque' : 'À vérifier avant de planifier'}</strong>
            <ul>{controles.map((x, i) => <li key={i} style={x.niveau === 'bloquant' ? { fontWeight: 600 } : undefined}>{x.message}</li>)}</ul>
            <Bouton variante="secondaire" onClick={() => { setControles(null); enregistrer(null, true, true); }}>Planifier quand même</Bouton>
          </div>
        </div>
      )}
      {conflits && (
        <div className="bandeau bandeau-alerte champ-large">
          <AlertTriangle size={18} />
          <div>
            <strong>Conflit d'horaires</strong>
            <ul>{conflits.map((c) => <li key={c.id}>{c.titre} — {dateFr(c.debut)} {heureFr(c.debut)}–{heureFr(c.fin)}</li>)}</ul>
            <Bouton variante="secondaire" onClick={() => { setConflits(null); enregistrer(null, true); }}>Enregistrer quand même</Bouton>
          </div>
        </div>
      )}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{evt?.id ? 'Enregistrer' : 'Planifier'}</Bouton></div>
    </form>
  );
}

/* ================= FACTURE & ENCAISSEMENT ================= */
const arrondi = (n) => String(Math.round(Number(n) * 100) / 100).replace('.', ',');

export function FactureForm({ chantier, facture, onFini, fichierInitial }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [pdf, setPdf] = useState(null);
  const [lecture, setLecture] = useState('');
  const lirePdfFacture = async (fichier) => {
    if (!fichier) return;
    setPdf(fichier); setLecture('Lecture de la facture…');
    try {
      const { textePdf } = await import('../lib/lirePdf.js');
      const { analyserFactureClient } = await import('../lib/factureClient.js');
      const r = analyserFactureClient(await textePdf(fichier, () => {}, { toutesPages: true, parLignes: true }));
      setF((x) => ({ ...x, ...(r.numero ? { numero: r.numero } : {}), ...(r.type ? { type: r.type } : {}), ...(r.date ? { date_facture: r.date } : {}), ...(r.echeance ? { date_echeance: r.echeance } : {}), ...(r.ht ? { montant_ht: String(r.ht).replace('.', ',') } : {}), ...(r.tva ? { taux_tva: r.tva } : {}) }));
      setLecture(r.ht ? `Facture lue : ${r.numero || 'sans n°'}, ${r.ht.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} HT. Vérifiez puis enregistrez.` : 'Montant non trouvé dans le PDF : complétez à la main. Le PDF sera bien rangé dans le dossier.');
    } catch { setLecture('PDF illisible : complétez à la main. Le PDF sera bien rangé dans le dossier.'); }
  };
  useEffect(() => { if (fichierInitial) lirePdfFacture(fichierInitial); }, [fichierInitial]); // eslint-disable-line
  const [f, setF] = useState(() => ({ numero: '', type: 'solde', date_facture: isoJour(), date_echeance: isoJour(new Date(Date.now() + 30 * 86400000)), montant_ht: '', taux_tva: chantier.taux_tva, ...(facture || {}) }));
  const [envoi, setEnvoi] = useState(false);
  const [deja, setDeja] = useState(0);
  useEffect(() => {
    if (facture?.id) return;
    supabase.from('factures').select('montant_ht').eq('chantier_id', chantier.id).then(({ data }) => {
      const t = (data || []).reduce((s, x) => s + Number(x.montant_ht || 0), 0);
      setDeja(t);
      const reste = Math.max(0, Number(chantier.prix_vente_ht || 0) - t);
      // Pré-remplissage : acompte de 30 % s'il n'y a encore aucune facture, sinon le solde restant
      setF((x) => (x.montant_ht ? x : t === 0 && Number(chantier.prix_vente_ht) > 0 ? { ...x, type: 'acompte', montant_ht: arrondi(chantier.prix_vente_ht * 0.3) } : reste > 0 ? { ...x, type: 'solde', montant_ht: arrondi(reste) } : x));
    });
  }, [chantier.id, chantier.prix_vente_ht, facture?.id]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const prix = Number(chantier.prix_vente_ht || 0);
  const reste = Math.max(0, prix - deja);
  const preset = (type, montant) => setF((x) => ({ ...x, type, montant_ht: arrondi(montant) }));
  const ht = num(f.montant_ht) * (f.type === 'avoir' ? -1 : 1);
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!num(f.montant_ht)) return toast('Montant obligatoire.', 'erreur');
    setEnvoi(true);
    const ligne = { chantier_id: chantier.id, numero: nul(f.numero), type: f.type, date_facture: f.date_facture, date_echeance: nul(f.date_echeance), montant_ht: Math.abs(num(f.montant_ht)) * (f.type === 'avoir' ? -1 : 1), taux_tva: num(f.taux_tva) };
    try {
      if (facture?.id) await q(supabase.from('factures').update(ligne).eq('id', facture.id));
      else await q(supabase.from('factures').insert({ ...ligne, created_by: profil.id }));
      if (pdf) {
        const { televerser } = await import('./Partages.jsx');
        const ext = (pdf.name || '').split('.').pop() || 'pdf';
        const nom = `Facture ${ligne.numero || ''} ${chantier.numero || ''}`.replace(/\s+/g, ' ').trim() + '.' + ext;
        await televerser(new File([pdf], nom, { type: pdf.type || 'application/pdf' }), { entite: 'chantier', id: chantier.id, dossier: 'factures', auteur: profil.id });
      }
      toast(pdf ? 'Facture enregistrée et PDF rangé dans le dossier' : 'Facture enregistrée'); signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form onSubmit={enregistrer} className="formulaire">
      {!facture?.id && (
        <label className="depot-facture champ-large">
          <input type="file" accept="application/pdf,.pdf" onChange={(e) => lirePdfFacture(e.target.files?.[0])} />
          <strong>{pdf ? pdf.name : 'Importer la facture ProDevis (PDF)'}</strong>
          <span>{lecture || 'Glissez le PDF ici ou cliquez : n°, date, montant et TVA sont repris automatiquement.'}</span>
        </label>
      )}
      {!facture?.id && prix > 0 && (
        <div className="champ-large" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="discret">Devis signé {prix.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} HT{deja ? `, déjà facturé ${deja.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}` : ''} :</span>
          {[30, 40, 50].map((p) => <Bouton key={p} type="button" taille="petit" variante="secondaire" onClick={() => preset('acompte', (prix * p) / 100)}>Acompte {p} %</Bouton>)}
          {reste > 0 && <Bouton type="button" taille="petit" variante="secondaire" onClick={() => preset('solde', reste)}>Solde restant</Bouton>}
        </div>
      )}
      <Champ label="N° de facture"><input id="f-num" value={f.numero || ''} onChange={set('numero')} /></Champ>
      <Champ label="Type"><select id="f-type" value={f.type} onChange={set('type')}><option value="acompte">Acompte</option><option value="situation">Situation</option><option value="solde">Solde</option><option value="avoir">Avoir</option></select></Champ>
      <Champ label="Date de facture"><input id="f-date" type="date" value={f.date_facture} onChange={set('date_facture')} /></Champ>
      <Champ label="Échéance"><input id="f-ech" type="date" value={f.date_echeance || ''} onChange={set('date_echeance')} /></Champ>
      <Champ label="Montant HT" aide={`TTC : ${(ht * (1 + num(f.taux_tva) / 100)).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`}><input id="f-ht" inputMode="decimal" value={f.montant_ht} onChange={set('montant_ht')} /></Champ>
      <Champ label="TVA"><select id="f-tva" value={f.taux_tva} onChange={set('taux_tva')}><option value={5.5}>5,5 %</option><option value={10}>10 %</option><option value={20}>20 %</option></select></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Enregistrer la facture</Bouton></div>
    </form>
  );
}

export function EncaissementForm({ facture, reste, onFini }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [f, setF] = useState({ date_encaissement: isoJour(), montant_ttc: reste ? String(reste) : '', mode: 'virement' });
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!num(f.montant_ttc)) return toast('Montant obligatoire.', 'erreur');
    setEnvoi(true);
    try {
      await q(supabase.from('encaissements').insert({ facture_id: facture.id, date_encaissement: f.date_encaissement, montant_ttc: num(f.montant_ttc), mode: f.mode, created_by: profil.id }));
      toast('Règlement enregistré'); signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form onSubmit={enregistrer} className="formulaire">
      <Champ label="Date"><input id="enc-date" type="date" value={f.date_encaissement} onChange={set('date_encaissement')} /></Champ>
      <Champ label="Montant TTC"><input id="enc-mt" inputMode="decimal" value={f.montant_ttc} onChange={set('montant_ttc')} /></Champ>
      <Champ label="Mode"><select id="enc-mode" value={f.mode} onChange={set('mode')}><option value="virement">Virement</option><option value="cheque">Chèque</option><option value="carte">Carte</option><option value="especes">Espèces</option><option value="financement">Organisme de financement</option></select></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Enregistrer le règlement</Bouton></div>
    </form>
  );
}
