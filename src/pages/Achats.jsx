import { useEffect, useMemo, useRef, useState } from 'react';
import { fichierDepuisLien, lienMail } from '../lib/glisserDeposer.js';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Download, Truck, PackageCheck, AlertTriangle, Phone, Mail, Factory, FileDown, Trash2, FileText } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, euro, isoJour, nombre } from '../lib/format.js';
import { FAMILLES } from '../lib/constantes.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Vide, Champ, useToast, useConfirm } from '../components/ui.jsx';
import { chantiersCourts, signalerMaj } from '../components/Formulaires.jsx';
import { PiecesJointes, televerser } from '../components/Partages.jsx';
import { typeDocumentFournisseur, analyserArc, lundiSemaine, numeroSemaine } from '../lib/arc.js';
import { textePdf, texteEntetePdf } from '../lib/lirePdf.js';
import { LignesCommande } from '../components/LignesCommande.jsx';
import { useDepots } from '../components/Depots.jsx';
import { estProfusion } from '../lib/marque.js';

export const STATUTS_COMMANDE = [
  ['a_passer', 'À passer', 'neutre'], ['commandee', 'Commandée', 'info'], ['ar_recu', 'AR reçu', 'info'], ['en_fabrication', 'En fabrication', 'info'],
  ['expediee', 'Expédiée', 'soleil'], ['livree', 'Livrée', 'vert'], ['litige', 'Litige fournisseur', 'rouge'],
];
export const STATUT_CMD = Object.fromEntries(STATUTS_COMMANDE.map(([k, l, t]) => [k, { label: l, ton: t }]));
const nul = (v) => (v === '' || v === undefined ? null : v);
const num = (v) => (v === '' || v === null || v === undefined ? 0 : Number(String(v).replace(',', '.')));

export function enRetard(c, today = isoJour()) {
  return !['livree', 'a_passer', 'litige'].includes(c.statut) && c.date_livraison_prevue && c.date_livraison_prevue < today;
}

/* ================= FORMULAIRES ================= */
export function FournisseurForm({ fournisseur, onFini }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({ nom: '', familles: [], contact: '', telephone: '', email: '', adresse: '', conditions_reglement: '', delai_paiement_jours: 30, remises: '', delai_livraison_jours: '', notes: '', ...(fournisseur || {}) }));
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const basculer = (k) => setF({ ...f, familles: f.familles.includes(k) ? f.familles.filter((x) => x !== k) : [...f.familles, k] });
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    const ligne = { nom: f.nom.trim(), familles: f.familles, contact: nul(f.contact), telephone: nul(f.telephone), email: nul(f.email), adresse: nul(f.adresse), conditions_reglement: nul(f.conditions_reglement), delai_paiement_jours: num(f.delai_paiement_jours) || 30, remises: nul(f.remises), delai_livraison_jours: f.delai_livraison_jours === '' || f.delai_livraison_jours === null ? null : num(f.delai_livraison_jours), notes: nul(f.notes) };
    try {
      if (fournisseur?.id) await q(supabase.from('fournisseurs').update(ligne).eq('id', fournisseur.id));
      else await q(supabase.from('fournisseurs').insert(ligne));
      toast(fournisseur?.id ? 'Fournisseur modifié' : 'Fournisseur ajouté'); signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Nom *" large><input id="fo-nom" value={f.nom} onChange={set('nom')} required autoFocus /></Champ>
      <Champ label="Contact commercial"><input id="fo-contact" value={f.contact || ''} onChange={set('contact')} /></Champ>
      <Champ label="Téléphone"><input id="fo-tel" type="tel" value={f.telephone || ''} onChange={set('telephone')} /></Champ>
      <Champ label="E-mail"><input id="fo-mail" type="email" value={f.email || ''} onChange={set('email')} /></Champ>
      <Champ label="Adresse"><input id="fo-adr" value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="Délai de livraison habituel (jours)" aide="Sert à calculer la date de livraison prévue."><input id="fo-dl" inputMode="numeric" value={f.delai_livraison_jours ?? ''} onChange={set('delai_livraison_jours')} /></Champ>
      <Champ label="Délai de paiement (jours)" aide="Sert au prévisionnel de trésorerie."><input id="fo-dp" inputMode="numeric" value={f.delai_paiement_jours} onChange={set('delai_paiement_jours')} /></Champ>
      <Champ label="Conditions de règlement"><input id="fo-cond" value={f.conditions_reglement || ''} onChange={set('conditions_reglement')} placeholder="Ex. : 30 jours fin de mois" /></Champ>
      <Champ label="Remises négociées"><input id="fo-rem" value={f.remises || ''} onChange={set('remises')} /></Champ>
      <div className="champ champ-large"><span className="champ-label">Familles de produits</span><div className="puces-choix">{Object.entries(FAMILLES).map(([k, l]) => <button type="button" key={k} className={f.familles.includes(k) ? 'choisi' : ''} onClick={() => basculer(k)}>{l}</button>)}</div></div>
      <Champ label="Notes" large><textarea id="fo-notes" rows={2} value={f.notes || ''} onChange={set('notes')} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{fournisseur?.id ? 'Enregistrer' : 'Ajouter le fournisseur'}</Bouton></div>
    </form>
  );
}

export function CommandeForm({ commande, defauts = {}, onFini }) {
  const toast = useToast();
  const [fournisseurs, setFournisseurs] = useState([]);
  const [chantiers, setChantiers] = useState([]);
  const [f, setF] = useState(() => ({ fournisseur_id: '', chantier_id: '', objet: '', reference_fournisseur: '', montant_ht: '', taux_tva: 20, statut: 'commandee', date_commande: isoJour(), date_ar: '', date_livraison_prevue: '', date_livraison_reelle: '', complete: true, manquant: '', date_echeance_paiement: '', payee: false, notes: '', ...defauts, ...(commande || {}) }));
  const [envoi, setEnvoi] = useState(false);
  // Lieu de livraison : proposé seulement si la société a déclaré des dépôts
  const { depots } = useDepots();
  useEffect(() => { if (!commande?.id && !f.depot_id && depots.length) { const p = depots.find((d) => d.principal); if (p) setF((x) => ({ ...x, depot_id: x.depot_id || p.id })); } }, [depots.length]); // eslint-disable-line
  useEffect(() => {
    supabase.from('fournisseurs').select('id, nom, delai_livraison_jours').eq('actif', true).order('nom').then(({ data }) => setFournisseurs(data || []));
    chantiersCourts(false).then(setChantiers).catch(() => {});
  }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const valider = async (e) => {
    e.preventDefault();
    if (!f.fournisseur_id || !f.objet.trim()) return toast('Fournisseur et objet obligatoires.', 'erreur');
    setEnvoi(true);
    const ligne = {
      fournisseur_id: f.fournisseur_id, chantier_id: nul(f.chantier_id), objet: f.objet.trim(), reference_fournisseur: nul(f.reference_fournisseur), montant_ht: num(f.montant_ht), taux_tva: num(f.taux_tva),
      statut: f.statut, date_commande: nul(f.date_commande), date_ar: nul(f.date_ar), date_livraison_prevue: nul(f.date_livraison_prevue), date_livraison_reelle: nul(f.date_livraison_reelle),
      complete: !!f.complete, manquant: f.complete ? null : nul(f.manquant), date_echeance_paiement: nul(f.date_echeance_paiement), payee: !!f.payee, notes: nul(f.notes),
      ...(depots.length ? { depot_id: nul(f.depot_id) } : {}),
    };
    try {
      if (commande?.id) await q(supabase.from('commandes').update(ligne).eq('id', commande.id));
      else await q(supabase.from('commandes').insert(ligne));
      toast(commande?.id ? 'Commande modifiée' : 'Commande enregistrée'); signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Fournisseur *"><select id="cm-four" value={f.fournisseur_id} onChange={set('fournisseur_id')} required><option value="">— Choisir —</option>{fournisseurs.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></Champ>
      <Champ label="Chantier"><select id="cm-ch" value={f.chantier_id || ''} onChange={set('chantier_id')}><option value="">— Stock / sans chantier —</option>{chantiers.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}</select></Champ>
      <Champ label="Objet *" large><input id="cm-objet" value={f.objet} onChange={set('objet')} placeholder="Ex. : 6 fenêtres PVC + 2 volets roulants" required /></Champ>
      <Champ label="Montant HT" aide="Remplace les achats prévus dans la rentabilité réelle du chantier."><input id="cm-ht" inputMode="decimal" value={f.montant_ht} onChange={set('montant_ht')} /></Champ>
      <Champ label="TVA"><select id="cm-tva" value={f.taux_tva} onChange={set('taux_tva')}><option value={20}>20 %</option><option value={10}>10 %</option><option value={5.5}>5,5 %</option></select></Champ>
      <Champ label="Référence fournisseur / n° AR"><input id="cm-ref" value={f.reference_fournisseur || ''} onChange={set('reference_fournisseur')} /></Champ>
      <Champ label="Statut"><select id="cm-statut" value={f.statut} onChange={set('statut')}>{STATUTS_COMMANDE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Date de commande"><input id="cm-dc" type="date" value={f.date_commande || ''} onChange={set('date_commande')} /></Champ>
      <Champ label="Accusé de réception reçu le"><input id="cm-dar" type="date" value={f.date_ar || ''} onChange={set('date_ar')} /></Champ>
      <Champ label="Livraison prévue" aide="Calculée selon le délai du fournisseur si vide."><input id="cm-dlp" type="date" value={f.date_livraison_prevue || ''} onChange={set('date_livraison_prevue')} /></Champ>
      {depots.length > 0 && <Champ label="Livrée au dépôt"><select id="cm-depot" value={f.depot_id || ''} onChange={set('depot_id')}><option value="">— Sur chantier / non précisé —</option>{depots.map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}</select></Champ>}
      <Champ label="Livraison réelle"><input id="cm-dlr" type="date" value={f.date_livraison_reelle || ''} onChange={set('date_livraison_reelle')} /></Champ>
      <Champ label="Échéance de paiement" aide="Calculée selon le délai de paiement si vide."><input id="cm-dep" type="date" value={f.date_echeance_paiement || ''} onChange={set('date_echeance_paiement')} /></Champ>
      <label className="champ" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="cm-payee" checked={!!f.payee} onChange={set('payee')} /> Facture fournisseur payée</label>
      <label className="champ" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" id="cm-complete" checked={!!f.complete} onChange={set('complete')} /> Livraison complète</label>
      {!f.complete && <Champ label="Éléments manquants" large><input id="cm-manq" value={f.manquant || ''} onChange={set('manquant')} /></Champ>}
      <Champ label="Notes" large><textarea id="cm-notes" rows={2} value={f.notes || ''} onChange={set('notes')} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{commande?.id ? 'Enregistrer' : 'Enregistrer la commande'}</Bouton></div>
    </form>
  );
}

/* ================= COMMANDES ================= */
function LigneStatut({ c, onChange }) {
  const idx = STATUTS_COMMANDE.findIndex(([k]) => k === c.statut);
  const suivant = c.statut === 'litige' || c.statut === 'livree' ? null : STATUTS_COMMANDE[Math.min(idx + 1, 5)];
  return suivant ? <Bouton taille="petit" variante="secondaire" onClick={(e) => { e.stopPropagation(); onChange(c, suivant[0]); }}>→ {suivant[1]}</Bouton> : null;
}

/** ARC déposé par erreur (mauvais dossier) : la commande, son prix d'achat et le PDF de l'ARC sont retirés */
function useSupprimerCommande(recharger) {
  const toast = useToast();
  const confirmer = useConfirm();
  return async (c) => {
    if (!(await confirmer(`Supprimer la commande ${c.numero || ''} (${c.fournisseurs?.nom || 'fournisseur'}, ${euro(c.montant_ht)} HT) et son ARC ? Le prix d’achat ne comptera plus dans la marge de ce dossier.`, { danger: true, libelle: 'Supprimer' }))) return;
    try {
      const { data: pjs } = await supabase.from('pieces_jointes').select('id, chemin').eq('entite', 'commande').eq('entite_id', c.id);
      if (pjs?.length) { await supabase.storage.from('documents').remove(pjs.map((x) => x.chemin)); await q(supabase.from('pieces_jointes').delete().in('id', pjs.map((x) => x.id))); }
      await q(supabase.from('commandes').delete().eq('id', c.id));
      toast('Commande et ARC supprimés'); signalerMaj(); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
}

export function CommandesPage() {
  const toast = useToast();
  const { voitTout, parAgence } = useAuth();
  const [vue, setVue] = useState('en_cours');
  const [recherche, setRecherche] = useState('');
  const [edition, setEdition] = useState(null);
  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.from('commandes').select('*, fournisseurs(nom, telephone), chantiers(id, numero, intitule)').order('created_at', { ascending: false }).limit(3000)), []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const today = isoJour();
  const liste = parAgence(data || []).filter((c) => !recherche || `${c.numero} ${c.objet} ${c.fournisseurs?.nom} ${c.chantiers?.numero || ''} ${c.reference_fournisseur || ''}`.toLowerCase().includes(recherche.toLowerCase()));
  const groupes = {
    en_cours: liste.filter((c) => !['livree', 'a_passer'].includes(c.statut)),
    a_passer: liste.filter((c) => c.statut === 'a_passer'),
    retard: liste.filter((c) => enRetard(c, today)),
    incompletes: liste.filter((c) => (c.statut === 'livree' && !c.complete) || c.statut === 'litige'),
    livrees: liste.filter((c) => c.statut === 'livree'),
    a_payer: liste.filter((c) => !c.payee && c.statut !== 'a_passer'),
    toutes: liste,
  };
  const supprimerCommande = useSupprimerCommande(recharger);
  const changer = async (c, statut) => {
    try { await q(supabase.from('commandes').update({ statut }).eq('id', c.id)); toast(`${c.numero} : ${STATUT_CMD[statut].label}`); signalerMaj(); recharger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const encours = groupes.en_cours.reduce((s, c) => s + Number(c.montant_ht), 0);
  const aPayer = groupes.a_payer.reduce((s, c) => s + Number(c.montant_ht) * (1 + Number(c.taux_tva) / 100), 0);
  return (
    <div>
      <EnTete titre="Commandes fournisseurs" sousTitre="À passer → Commandée → AR reçu → En fabrication → Expédiée → Livrée">
        <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('commandes.csv', [['N°', 'numero'], ['Fournisseur', (c) => c.fournisseurs?.nom], ['Chantier', (c) => c.chantiers?.numero], ['Objet', 'objet'], ['Montant HT', (c) => Number(c.montant_ht)], ['Statut', (c) => STATUT_CMD[c.statut].label], ['Commandée le', (c) => dateFr(c.date_commande)], ['AR', (c) => dateFr(c.date_ar)], ['Livraison prévue', (c) => dateFr(c.date_livraison_prevue)], ['Livraison réelle', (c) => dateFr(c.date_livraison_reelle)], ['Complète', (c) => (c.complete ? 'oui' : 'non')], ['Payée', (c) => (c.payee ? 'oui' : 'non')]], liste)}>Export</Bouton>
        <Link to="/fournisseurs" className="btn btn-secondaire"><Factory size={16} /> <span>Fournisseurs</span></Link>
        {voitTout && <Bouton icone={Plus} onClick={() => setEdition({})}>Nouvelle commande</Bouton>}
      </EnTete>
      <div className="kpis">
        <div className="kpi"><span className="kpi-label">En cours (non livrées)</span><span className="kpi-valeur">{euro(encours)}</span><span className="kpi-detail">{groupes.en_cours.length} commande(s) HT</span></div>
        <div className={`kpi ${groupes.retard.length ? 'kpi-rouge' : ''}`}><span className="kpi-label">En retard</span><span className="kpi-valeur">{groupes.retard.length}</span><span className="kpi-detail">date de livraison dépassée</span></div>
        <div className={`kpi ${groupes.incompletes.length ? 'kpi-orange' : ''}`}><span className="kpi-label">Incomplètes / litiges</span><span className="kpi-valeur">{groupes.incompletes.length}</span></div>
        <div className="kpi"><span className="kpi-label">Fournisseurs à payer</span><span className="kpi-valeur">{euro(aPayer)}</span><span className="kpi-detail">TTC, voir Trésorerie</span></div>
      </div>
      <div className="filtres"><input className="recherche" id="cm-recherche" placeholder="Rechercher : n°, fournisseur, chantier, référence…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></div>
      <Onglets valeur={vue} onChange={setVue} options={[['en_cours', 'En cours', groupes.en_cours.length], ['a_passer', 'À passer', groupes.a_passer.length], ['retard', 'En retard', groupes.retard.length], ['incompletes', 'Incomplètes / litiges', groupes.incompletes.length], ['a_payer', 'À payer', groupes.a_payer.length], ['livrees', 'Livrées', groupes.livrees.length], ['toutes', 'Toutes', groupes.toutes.length]]} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : groupes[vue].length === 0 ? <div className="carte"><Vide icone={Truck} titre="Aucune commande dans cette liste" texte={(data || []).length === 0 ? 'Ajoutez d’abord vos fournisseurs, puis enregistrez vos commandes depuis ici ou depuis la fiche d’un chantier.' : undefined} /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>N°</th><th>Fournisseur</th><th>Objet</th><th>Chantier</th><th className="num">HT</th><th>Statut</th><th>Livraison prévue</th><th>Livrée le</th><th /></tr></thead>
            <tbody>{groupes[vue].map((c) => (
              <tr key={c.id} className="cliquable" onClick={() => voitTout && setEdition(c)}>
                <td><strong>{c.numero}</strong>{c.reference_fournisseur && <div className="discret">{c.reference_fournisseur}</div>}</td>
                <td>{c.fournisseurs?.nom}</td><td>{c.objet}{!c.complete && <div><Badge ton="orange">Incomplète{c.manquant ? ` : ${c.manquant}` : ''}</Badge></div>}</td>
                <td>{c.chantiers ? <Link to={`/chantiers/${c.chantiers.id}`} onClick={(e) => e.stopPropagation()}>{c.chantiers.numero}</Link> : '—'}</td>
                <td className="num">{euro(c.montant_ht)}</td>
                <td><Badge ton={STATUT_CMD[c.statut].ton}>{STATUT_CMD[c.statut].label}</Badge></td>
                <td>{enRetard(c, today) ? <Badge ton="rouge"><AlertTriangle size={12} /> {dateFr(c.date_livraison_prevue)}</Badge> : dateFr(c.date_livraison_prevue)}</td>
                <td>{dateFr(c.date_livraison_reelle)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{voitTout && <LigneStatut c={c} onChange={changer} />}{voitTout && <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={(e) => { e.stopPropagation(); supprimerCommande(c); }} aria-label="Supprimer la commande et son ARC" />}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {edition && <Modal titre={edition.id ? `Commande ${edition.numero}` : 'Nouvelle commande'} onClose={() => setEdition(null)} large>
        <CommandeForm commande={edition.id ? edition : null} onFini={() => { setEdition(null); recharger(); }} />
        {edition.id && estProfusion && <div style={{ marginTop: 16 }}><h3 style={{ marginBottom: 8 }}>Lignes de la commande</h3><LignesCommande commande={edition} onMaj={recharger} /></div>}
        {edition.id && <div style={{ marginTop: 16 }}><h3 style={{ marginBottom: 8 }}>Bon de commande, AR, bons de livraison</h3><PiecesJointes entite="commande" id={edition.id} dossiers={['bons_commande', 'accuses_reception', 'factures', 'autre']} dossierDefaut="accuses_reception" /></div>}
      </Modal>}
    </div>
  );
}

/** Dépôt d'un ARC fournisseur (PDF) : prix d'achat HT, référence, livraison → commande à jour, marge recalculée */
function DepotArc({ chantier, commandes, commandeInitiale = null, fichiersInitiaux = null, onFini }) {
  const toast = useToast();
  const { profil } = useAuth();
  // Un ARC par fournisseur : plusieurs PDF possibles, chacun relié à sa propre commande
  const [arcs, setArcs] = useState([]);
  const [fournisseurs, setFournisseurs] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [charges, setCharges] = useState(false);
  useEffect(() => { supabase.from('fournisseurs').select('id, nom, email, siren').eq('actif', true).order('nom').then(({ data }) => { setFournisseurs(data || []); setCharges(true); }); }, []);
  // PDF glissés sur la carte « Commandes » : lus dès que la liste des fournisseurs est chargée
  const dejaLus = useRef(false);
  useEffect(() => { if (fichiersInitiaux?.length && charges && !dejaLus.current) { dejaLus.current = true; lire(fichiersInitiaux); } }, [charges]); // eslint-disable-line react-hooks/exhaustive-deps
  const maj = (k, v) => setArcs((l) => l.map((x) => (x.k === k ? { ...x, ...v } : x)));
  const majF = (k, v) => setArcs((l) => l.map((x) => (x.k === k ? { ...x, f: { ...x.f, ...v } } : x)));
  const lire = async (fichiers) => {
    const nouveaux = [...fichiers].map((fichier, i) => ({ k: `${Date.now()}-${i}`, fichier, f: null, message: 'Lecture de l’ARC…' }));
    setArcs((l) => [...l, ...nouveaux]);
    for (const a of nouveaux) {
      try {
        const texte = await textePdf(a.fichier, (m) => maj(a.k, { message: m }), { parLignes: true });
        let r = analyserArc(texte, fournisseurs);
        // Nom du fournisseur seulement dans son logo : lecture de l'en-tête (image)
        // Fournisseur non reconnu : son papier à en-tête (logo, site, e-mail en haut de page) fait foi, avant le reste du texte
        if (!r.fournisseur) {
          try {
            const entete = await texteEntetePdf(a.fichier, (m) => maj(a.k, { message: m }));
            const h = analyserArc(entete, fournisseurs);
            if (h.fournisseur || h.nomFournisseur) r = { ...r, fournisseur: h.fournisseur, nomFournisseur: h.nomFournisseur, sourceNom: h.fournisseur ? h.sourceNom : 'logo' };
          } catch { /* en-tête illisible */ }
        }
        const parFournisseur = r.fournisseur ? commandes.find((c) => c.fournisseur_id === r.fournisseur.id && c.statut !== 'livree') : null;
        const existante = (commandeInitiale && commandes.find((c) => c.id === commandeInitiale)) || parFournisseur || null;
        maj(a.k, { message: '', f: {
          commande_id: existante?.id || '', fournisseur_id: r.fournisseur?.id || existante?.fournisseur_id || (r.nomFournisseur ? '__nouveau' : ''), nouveau_fournisseur: r.nomFournisseur || '',
          montant_ht: r.ht ?? '', reference_fournisseur: r.reference || existante?.reference_fournisseur || '',
          date_livraison_prevue: r.livraison || r.semaine?.lundi || existante?.date_livraison_prevue || '', semaine_lue: r.semaine?.s || null,
          objet: existante?.objet || chantier.intitule || 'Commande', lu: r, type: typeDocumentFournisseur(texte),
        } });
      } catch (e) { maj(a.k, { message: `Lecture impossible : ${e.message}` }); }
    }
  };
  const prets = arcs.filter((a) => a.f);
  const enregistrer = async () => {
    for (const a of prets) {
      if (!a.f.fournisseur_id || (a.f.fournisseur_id === '__nouveau' && !a.f.nouveau_fournisseur.trim())) return toast(`${a.fichier.name} : choisissez le fournisseur.`, 'erreur');
      if (!Number(String(a.f.montant_ht).replace(',', '.'))) return toast(`${a.fichier.name} : indiquez le montant d’achat HT.`, 'erreur');
    }
    const cibles = prets.map((a) => a.f.commande_id).filter(Boolean);
    if (new Set(cibles).size !== cibles.length) return toast('Deux ARC sont reliés à la même commande : choisissez « Nouvelle commande » pour l’un d’eux.', 'erreur');
    setEnvoi(true);
    try {
      const crees = {};
      for (const a of prets) {
        const f = { ...a.f };
        if (f.fournisseur_id === '__nouveau') {
          const nom = f.nouveau_fournisseur.trim();
          const cle = nom.toLowerCase();
          if (!crees[cle]) crees[cle] = (await q(supabase.from('fournisseurs').insert({ nom, actif: true, agence_id: chantier.agence_id || null }).select('id').single())).id;
          f.fournisseur_id = crees[cle];
        }
        // ARC = commande confirmée par le fournisseur ; bon de commande / devis fournisseur = commande passée, PAS encore confirmée
        const estArc = f.type === 'arc';
        const commun = { fournisseur_id: f.fournisseur_id, montant_ht: num(f.montant_ht), reference_fournisseur: nul(f.reference_fournisseur), date_livraison_prevue: nul(f.date_livraison_prevue), ...(estArc ? { date_ar: isoJour() } : {}) };
        let id = f.commande_id;
        if (id) {
          const c = commandes.find((x) => x.id === id);
          const statut = estArc ? (['a_passer', 'commandee'].includes(c?.statut) ? 'ar_recu' : null) : (c?.statut === 'a_passer' ? 'commandee' : null);
          await q(supabase.from('commandes').update({ ...commun, ...(statut ? { statut } : {}) }).eq('id', id));
        } else {
          id = (await q(supabase.from('commandes').insert({ ...commun, chantier_id: chantier.id, objet: f.objet.trim() || 'Commande', statut: estArc ? 'ar_recu' : 'commandee', date_commande: isoJour(), taux_tva: 20 }).select('id').single())).id;
        }
        await televerser(a.fichier, { entite: 'commande', id, dossier: estArc ? 'accuses_reception' : 'bons_commande', auteur: profil.id });
        // SIREN lu sur l'ARC : fournisseur reconnu automatiquement la prochaine fois
        if (a.f.lu?.sirens?.length === 1 && !fournisseurs.find((x) => x.id === f.fournisseur_id)?.siren) await supabase.from('fournisseurs').update({ siren: a.f.lu.sirens[0] }).eq('id', f.fournisseur_id);
      }
      toast(prets.length > 1 ? `${prets.length} ARC enregistrés : prix d’achat repris pour la marge du dossier` : 'ARC enregistré : prix d’achat repris pour la marge du dossier'); signalerMaj(); onFini();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  // Fournisseurs proposés : ceux de l'agence + ceux des commandes déjà passées sur ce dossier
  const options = [...fournisseurs, ...commandes.filter((c) => c.fournisseur_id && c.fournisseurs?.nom && !fournisseurs.some((x) => x.id === c.fournisseur_id)).map((c) => ({ id: c.fournisseur_id, nom: c.fournisseurs.nom }))].filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i);
  const nomF = (id, a) => (id === '__nouveau' ? a?.f?.nouveau_fournisseur : options.find((x) => x.id === id)?.nom);
  const choisir = (libelle, variante) => (
    <label className={`btn ${variante}`} style={{ alignSelf: 'flex-start' }}><FileDown size={16} /> {libelle}
      <input type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { const x = [...e.target.files]; e.target.value = ''; if (x.length) lire(x); }} />
    </label>
  );
  const pdfs = (liste) => [...(liste || [])].filter((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
  return (
    <div className="pile" onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)} onDrop={async (e) => { e.preventDefault(); setSurvol(false); let x = pdfs(e.dataTransfer.files); if (!x.length && lienMail(e)) { const f = await fichierDepuisLien(e.dataTransfer); if (f) x = [f]; } if (x.length) lire(x); }}>
      <div className={`zone-depot${survol ? ' survol' : ''}`} style={{ border: '2px dashed var(--bordure, #c9ccd1)', borderRadius: 12, padding: arcs.length ? 10 : 24, textAlign: 'center', background: survol ? 'var(--soleil-pale, #fff6dc)' : 'transparent' }}>
        <b>Glissez-déposez ici le ou les PDF d’ARC</b><div className="discret" style={{ marginTop: 2 }}>un par fournisseur, tout est lu automatiquement</div>
      </div>
      {!arcs.length && <>
        <p className="discret">Un ARC par fournisseur : sélectionnez un ou plusieurs PDF (ex. menuiseries chez un fournisseur, volets chez un autre). Chaque ARC met à jour sa propre commande.</p>
        {choisir('ou choisir les fichiers', 'btn-secondaire')}
      </>}
      {arcs.map((a, i) => (
        <div key={a.k} className="carte" style={{ padding: 12 }}>
          <div className="carte-tete"><h3 style={{ margin: 0 }}>ARC {i + 1}{a.f?.fournisseur_id ? ` · ${nomF(a.f.fournisseur_id, a) || ''}` : ''}</h3><Bouton taille="petit" variante="secondaire" onClick={() => setArcs((l) => l.filter((x) => x.k !== a.k))}>Retirer</Bouton></div>
          <p className="discret" style={{ margin: '4px 0' }}>{a.fichier.name}{a.message ? ` — ${a.message}` : ''}</p>
          {a.f && (() => {
            const src = a.f.fournisseur_id === '__nouveau' ? a.f.lu?.sourceNom : a.f.lu?.fournisseur && a.f.fournisseur_id === a.f.lu.fournisseur.id ? a.f.lu.sourceNom : 'manuel';
            const ok = ['connu', 'proche', 'manuel'].includes(src) && a.f.fournisseur_id && a.f.fournisseur_id !== '__nouveau';
            const texte = !a.f.fournisseur_id ? 'Fournisseur non trouvé dans l’ARC : choisissez-le.'
              : src === 'connu' ? `✓ Fournisseur reconnu : ${nomF(a.f.fournisseur_id, a)}` : src === 'proche' ? `✓ Rapproché de votre fournisseur ${nomF(a.f.fournisseur_id, a)} — vérifiez`
              : src === 'manuel' ? `Fournisseur choisi : ${nomF(a.f.fournisseur_id, a)}`
              : `À vérifier : « ${a.f.nouveau_fournisseur} » lu ${src === 'site' ? 'd’après son site / e-mail' : src === 'logo' ? 'sur le papier à en-tête' : 'dans le texte'} — nouveau fournisseur`;
            return <p style={{ margin: '4px 0 8px', padding: '6px 10px', borderRadius: 8, fontWeight: 600, background: ok ? '#e8f6ec' : '#fff3dc', color: ok ? '#1e7a3c' : '#8a5a00' }}>{texte}</p>;
          })()}
          {a.f && (
            <div className="formulaire">
              <div className="champ champ-large">
                <span className="champ-label">Ce document est…</span>
                <div className="puces-choix">
                  <button type="button" className={a.f.type === 'bon_commande' ? 'choisi' : ''} onClick={() => majF(a.k, { type: 'bon_commande' })}>Un bon de commande / devis fournisseur</button>
                  <button type="button" className={a.f.type === 'arc' ? 'choisi' : ''} onClick={() => majF(a.k, { type: 'arc' })}>Un ARC (commande confirmée par le fournisseur)</button>
                </div>
                <span className="champ-aide">{a.f.type === 'arc' ? 'Le dossier passe à « ARC contrôlé » et la date de livraison est reprise.' : 'La commande est enregistrée comme passée, en attente de l’ARC : le dossier ne passe pas à l’étape ARC.'}</span>
              </div>
              <Champ label="Fournisseur *" aide={a.f.fournisseur_id === '__nouveau' ? 'Lu dans le PDF : il sera ajouté à vos fournisseurs à l’enregistrement.' : undefined}><select value={a.f.fournisseur_id} onChange={(e) => majF(a.k, { fournisseur_id: e.target.value })}><option value="">— Choisir —</option><option value="__nouveau">+ Nouveau fournisseur{a.f.nouveau_fournisseur ? ` : ${a.f.nouveau_fournisseur}` : ''}</option>{options.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></Champ>
              {a.f.fournisseur_id === '__nouveau' && <Champ label="Nom du nouveau fournisseur"><input value={a.f.nouveau_fournisseur} onChange={(e) => majF(a.k, { nouveau_fournisseur: e.target.value })} /></Champ>}
              <Champ label="Commande"><select value={a.f.commande_id} onChange={(e) => majF(a.k, { commande_id: e.target.value })}><option value="">Nouvelle commande</option>{commandes.map((c) => <option key={c.id} value={c.id}>{c.numero} · {c.fournisseurs?.nom} · {c.objet}</option>)}</select></Champ>
              <Champ label="Prix d’achat HT (€) *" aide={a.f.lu?.ttc ? `TTC lu : ${euro(a.f.lu.ttc, true)}` : undefined}><input inputMode="decimal" value={a.f.montant_ht} onChange={(e) => majF(a.k, { montant_ht: e.target.value })} /></Champ>
              <Champ label="Référence de l’ARC"><input value={a.f.reference_fournisseur} onChange={(e) => majF(a.k, { reference_fournisseur: e.target.value })} /></Champ>
              <Champ label="Semaine de livraison" aide={a.f.date_livraison_prevue ? `Lundi ${dateFr(a.f.date_livraison_prevue)}${a.f.lu?.semaine ? ' · semaine lue dans l’ARC' : a.f.lu?.livraison ? ' · date lue dans l’ARC' : ''}` : 'Non trouvée dans l’ARC : indiquez la semaine'}>
                <div style={{ display: 'flex', gap: 8 }} data-sans-semaine>
                  <input inputMode="numeric" placeholder="n°" style={{ width: 70 }} value={numeroSemaine(a.f.date_livraison_prevue) || ''} onChange={(e) => { const s = Number(e.target.value); if (s >= 1 && s <= 53) { const an = Number(String(a.f.date_livraison_prevue || '').slice(0, 4)) || new Date().getFullYear(); majF(a.k, { date_livraison_prevue: lundiSemaine(s, an) }); } else if (!e.target.value) majF(a.k, { date_livraison_prevue: '' }); }} aria-label="N° de semaine" />
                  <input type="date" value={a.f.date_livraison_prevue || ''} onChange={(e) => majF(a.k, { date_livraison_prevue: e.target.value })} aria-label="Date de livraison" />
                </div>
              </Champ>
              {!a.f.commande_id && <Champ label="Objet de la commande"><input value={a.f.objet} onChange={(e) => majF(a.k, { objet: e.target.value })} /></Champ>}
            </div>
          )}
        </div>
      ))}
      {arcs.length > 0 && Number(chantier.prix_vente_ht) > 0 && prets.some((a) => num(a.f.montant_ht) > 0) && (() => {
        const remplacees = new Set(prets.map((a) => a.f.commande_id).filter(Boolean));
        const autres = commandes.filter((c) => !remplacees.has(c.id) && c.statut !== 'a_passer').reduce((x, c) => x + Number(c.montant_ht), 0);
        const achat = autres + prets.reduce((x, a) => x + num(a.f.montant_ht), 0);
        const marge = Number(chantier.prix_vente_ht) - achat;
        return <p className="ecart-devis">Prix de vente HT {euro(chantier.prix_vente_ht, true)} − achats {euro(achat, true)} = marge sur achats <b>{euro(marge, true)}</b> ({Math.round((marge / Number(chantier.prix_vente_ht)) * 100)} %)</p>;
      })()}
      {arcs.length > 0 && <div className="actions-bas">{choisir('Ajouter l’ARC d’un autre fournisseur', 'btn-secondaire')}<Bouton onClick={enregistrer} chargement={envoi} disabled={!prets.length}>{prets.length > 1 ? `Enregistrer les ${prets.length} ARC` : 'Enregistrer l’ARC'}</Bouton></div>}
    </div>
  );
}

/** Bloc « Commandes » dans la fiche d'un chantier */
export function CommandesChantier({ chantier, fichiersArc = null, onArcPris }) {
  const toast = useToast();
  const { voitTout } = useAuth();
  const [edition, setEdition] = useState(null);
  const [arc, setArc] = useState(false); // false, true (tous fournisseurs) ou id de commande
  // ARC déposé depuis un autre onglet du dossier
  useEffect(() => { if (fichiersArc?.length) { setArc({ fichiers: fichiersArc }); onArcPris?.(); } }, [fichiersArc]); // eslint-disable-line
  const { data, recharger } = useDonnees(async () => {
    const cs = await q(supabase.from('commandes').select('*, fournisseurs(nom)').eq('chantier_id', chantier.id).order('created_at'));
    // PDF des ARC conservés avec chaque commande, consultables depuis le dossier
    const { data: pjs } = cs.length ? await supabase.from('pieces_jointes').select('id, entite_id, nom, chemin, dossier').eq('entite', 'commande').in('entite_id', cs.map((c) => c.id)).order('created_at') : { data: [] };
    // Bons de commande / ARC déposés dans les documents du dossier et pas encore lus en commande
    const { data: docs } = await supabase.from('pieces_jointes').select('id, nom, chemin, dossier, mime, created_at').eq('entite', 'chantier').eq('entite_id', chantier.id).in('dossier', ['bons_commande', 'commandes', 'accuses_reception', 'arc']).order('created_at', { ascending: false });
    const dejaLus = new Set((pjs || []).map((p) => p.nom));
    const aLire = (docs || []).filter((d) => /pdf/i.test(d.mime || d.nom) && !dejaLus.has(d.nom));
    return Object.assign(cs.map((c) => ({ ...c, arcs: (pjs || []).filter((p) => p.entite_id === c.id && p.dossier !== 'factures'), facturesPdf: (pjs || []).filter((p) => p.entite_id === c.id && p.dossier === 'factures') })), { aLire });
  }, [chantier.id]);
  // Lit un document du dossier comme une commande (bon de commande ou ARC)
  const lireDocument = async (d) => {
    const { data: blob, error } = await supabase.storage.from('documents').download(d.chemin);
    if (error) return toast(error.message, 'erreur');
    setArc({ fichiers: [new File([blob], d.nom, { type: 'application/pdf' })] });
  };
  const ouvrirPdf = async (p) => {
    const { data: u, error } = await supabase.storage.from('documents').createSignedUrl(p.chemin, 600);
    if (error) return toast(error.message, 'erreur');
    window.open(u.signedUrl, '_blank', 'noopener');
  };
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const total = (data || []).filter((c) => c.statut !== 'a_passer').reduce((s, c) => s + Number(c.montant_ht), 0);
  const supprimerCommande = useSupprimerCommande(recharger);
  const changer = async (c, statut) => { try { await q(supabase.from('commandes').update({ statut }).eq('id', c.id)); signalerMaj(); recharger(); } catch (e) { toast(e.message, 'erreur'); } };
  const [survolCarte, setSurvolCarte] = useState(false);
  const deposer = async (e) => {
    e.preventDefault(); setSurvolCarte(false);
    if (!voitTout) return;
    let x = [...(e.dataTransfer.files || [])].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (!x.length && lienMail(e)) { const f = await fichierDepuisLien(e.dataTransfer); if (f) x = [f]; }
    if (x.length) setArc({ fichiers: x });
  };
  return (
    <div className="carte" onDragOver={(e) => { if (voitTout && !arc) { e.preventDefault(); setSurvolCarte(true); } }} onDragLeave={() => setSurvolCarte(false)} onDrop={(e) => { if (!arc) deposer(e); }} style={survolCarte ? { outline: '3px dashed var(--soleil, #F2B832)', outlineOffset: -6 } : undefined}>
      {survolCarte && <p style={{ margin: 0, fontWeight: 600 }}>Lâchez les PDF d’ARC ici : ils seront lus et rattachés à chaque fournisseur.</p>}
      <div className="carte-tete"><h2>Commandes fournisseurs et ARC</h2>{voitTout && <div className="page-actions"><Bouton taille="petit" icone={Plus} variante="secondaire" onClick={() => setEdition({})}>Commander</Bouton></div>}</div>
      {voitTout && (
        <label className="depot-facture" style={{ marginBottom: 12 }}>
          <input type="file" multiple accept="application/pdf,.pdf" onChange={(e) => { const x = [...(e.target.files || [])]; e.target.value = ''; if (x.length) setArc({ fichiers: x }); }} />
          <strong>Déposez ici le bon de commande ou l’ARC du fournisseur en PDF</strong>
          <span>Fournisseur, prix d’achat HT et semaine de livraison sont lus : la rentabilité du dossier est recalculée avec le vrai prix d’achat.</span>
        </label>
      )}
      {voitTout && (data?.aLire || []).map((d) => (
        <div key={d.id} className="bandeau bandeau-info" style={{ marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <FileText size={16} /> <span style={{ flex: 1 }}>Bon de commande déposé dans les documents : <strong>{d.nom}</strong> ({dateFr(d.created_at)})</span>
          <Bouton taille="petit" icone={FileDown} onClick={() => lireDocument(d)}>Lire et créer la commande</Bouton>
        </div>
      ))}
      {(data || []).length === 0 ? <p className="discret">Aucune commande. Les achats prévus au devis ({euro(chantier.achats_ht)}) sont utilisés pour la rentabilité.</p> : (
        <>
          {data.map((c) => (
            <div key={c.id} className="ligne">
              <PackageCheck size={18} />
              <button className="ligne-corps" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => voitTout && setEdition(c)}>
                <div className="ligne-titre">{c.fournisseurs?.nom} — {c.objet}</div>
                <div className="ligne-meta"><span>{c.numero}</span><span>{euro(c.montant_ht)} HT</span>{c.reference_fournisseur && <span>ARC {c.reference_fournisseur}</span>}<span className={enRetard(c) ? 'retard' : ''}>{c.date_livraison_reelle ? `Livrée le ${dateFr(c.date_livraison_reelle)}` : c.date_livraison_prevue ? `Livraison sem. ${numeroSemaine(c.date_livraison_prevue)} (${dateFr(c.date_livraison_prevue)})` : 'Livraison —'}</span>{!c.complete && <span className="retard">Incomplète</span>}</div>
              </button>
              <Badge ton={STATUT_CMD[c.statut].ton}>{STATUT_CMD[c.statut].label}</Badge>
              {(c.arcs || []).map((p) => <Bouton key={p.id} taille="petit" variante="secondaire" icone={FileText} onClick={() => ouvrirPdf(p)} title={p.nom}>PDF ARC</Bouton>)}
              {voitTout && !c.date_ar && <Bouton taille="petit" variante="secondaire" icone={FileDown} onClick={() => setArc(c.id)} title={`Déposer l’ARC ${c.fournisseurs?.nom || ''}`}>ARC</Bouton>}
              {voitTout && <FactureFournisseur c={c} onOuvrir={ouvrirPdf} onFini={recharger} />}
              {voitTout && <LigneStatut c={c} onChange={changer} />}
              {voitTout && <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimerCommande(c)} aria-label="Supprimer la commande et son ARC" title="Supprimer (ARC déposé sur le mauvais dossier)" />}
            </div>
          ))}
          <p className="discret">Total commandé : {euro(total, true)} HT, contre {euro(chantier.achats_ht, true)} prévus au devis ({total - Number(chantier.achats_ht) > 0 ? '+' : ''}{euro(total - Number(chantier.achats_ht), true)}).</p>
        </>
      )}
      {arc && <Modal titre="Déposer les ARC fournisseurs" onClose={() => setArc(false)}><DepotArc chantier={chantier} commandes={data || []} commandeInitiale={typeof arc === 'string' ? arc : null} fichiersInitiaux={arc?.fichiers || null} onFini={() => { setArc(false); recharger(); }} /></Modal>}
      {edition && <Modal titre={edition.id ? `Commande ${edition.numero}` : 'Nouvelle commande'} onClose={() => setEdition(null)} large><CommandeForm commande={edition.id ? edition : null} defauts={{ chantier_id: chantier.id, montant_ht: edition.id ? undefined : String(chantier.achats_ht || '') }} onFini={() => { setEdition(null); recharger(); }} />{edition.id && estProfusion && <div style={{ marginTop: 16 }}><h3 style={{ marginBottom: 8 }}>Lignes de la commande</h3><LignesCommande commande={edition} onMaj={recharger} /></div>}</Modal>}
    </div>
  );
}

/** Facture du fournisseur sur une commande : lecture du montant, comparaison avec l'ARC */
function FactureFournisseur({ c, onOuvrir, onFini }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const { profil } = useAuth();
  const [lecture, setLecture] = useState(false);
  const ref = useRef();
  const arc = Number(c.montant_arc_ht ?? c.montant_ht ?? 0);
  const ecart = c.facture_ht !== null && c.facture_ht !== undefined ? Number(c.facture_ht) - arc : null;
  const significatif = ecart !== null && Math.abs(ecart) > Math.max(20, arc * 0.01);
  const lire = async (fichier) => {
    if (!fichier) return;
    setLecture(true);
    try {
      const texte = await textePdf(fichier, () => {}, { toutesPages: true, parLignes: true });
      const { analyserFactureClient } = await import('../lib/factureClient.js');
      const r = analyserFactureClient(texte);
      const ht = r.ht ?? analyserArc(texte, []).ht ?? null;
      await televerser(new File([fichier], `Facture ${c.fournisseurs?.nom || 'fournisseur'} ${r.numero || ''}.pdf`.replace(/\s+/g, ' '), { type: fichier.type || 'application/pdf' }), { entite: 'commande', id: c.id, dossier: 'factures', auteur: profil.id });
      await q(supabase.from('commandes').update({ facture_ht: ht, facture_numero: r.numero, facture_date: r.date || isoJour() }).eq('id', c.id));
      if (ht === null) toast('Facture rangée, mais le montant HT n’a pas été trouvé : saisissez-le dans la commande.', 'erreur');
      else {
        const d = ht - arc;
        toast(Math.abs(d) > Math.max(20, arc * 0.01) ? `Écart avec l’ARC : ${d > 0 ? '+' : ''}${euro(d, true)} HT` : 'Facture conforme à l’ARC');
      }
      onFini();
    } catch (e) { toast(e.message, 'erreur'); }
    setLecture(false);
  };
  const retenir = async () => {
    if (!(await confirmer(`Retenir le montant facturé (${euro(c.facture_ht, true)} HT) comme prix d’achat de cette commande ? La rentabilité du chantier sera recalculée.`, { libelle: 'Retenir le montant facturé' }))) return;
    try { await q(supabase.from('commandes').update({ montant_arc_ht: c.montant_arc_ht ?? c.montant_ht, montant_ht: c.facture_ht }).eq('id', c.id)); signalerMaj(); onFini(); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <>
      {(c.facturesPdf || []).map((p) => <Bouton key={p.id} taille="petit" variante="secondaire" icone={FileText} onClick={() => onOuvrir(p)} title={p.nom}>PDF facture</Bouton>)}
      {ecart !== null && <Badge ton={significatif ? (ecart > 0 ? 'rouge' : 'vert') : 'vert'}>{significatif ? `Facturé ${euro(c.facture_ht, true)} (${ecart > 0 ? '+' : ''}${euro(ecart, true)})` : 'Facture conforme'}</Badge>}
      {significatif && Number(c.montant_ht) !== Number(c.facture_ht) && <Bouton taille="petit" variante="fantome" onClick={retenir} title="Utiliser le montant facturé pour la rentabilité">Retenir ce prix</Bouton>}
      {c.facture_ht === null || c.facture_ht === undefined ? <>
        <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; lire(f); }} />
        <Bouton taille="petit" variante="secondaire" icone={FileDown} chargement={lecture} onClick={() => ref.current?.click()} title="Déposer la facture du fournisseur pour la comparer à l’ARC">Facture</Bouton>
      </> : null}
    </>
  );
}

/* ================= FOURNISSEURS ================= */
export function FournisseursPage() {
  const { voitTout } = useAuth();
  const [recherche, setRecherche] = useState('');
  const [edition, setEdition] = useState(null);
  const [fiche, setFiche] = useState(null);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [f, c, s] = await Promise.all([
      q(supabase.from('fournisseurs').select('*').order('nom')),
      voitTout ? q(supabase.from('commandes').select('id, fournisseur_id, montant_ht, statut, date_livraison_prevue, date_livraison_reelle, date_commande, numero, objet, complete')) : Promise.resolve([]),
      q(supabase.from('sav').select('id, numero, fournisseur, statut, produit')),
    ]);
    return { f, c, s };
  }, [voitTout]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const stats = useMemo(() => {
    if (!data) return {};
    const annee = String(new Date().getFullYear());
    return Object.fromEntries(data.f.map((f) => {
      const cs = data.c.filter((c) => c.fournisseur_id === f.id);
      const livrees = cs.filter((c) => c.date_livraison_reelle && c.date_livraison_prevue);
      const aLheure = livrees.filter((c) => c.date_livraison_reelle <= c.date_livraison_prevue).length;
      const delais = cs.filter((c) => c.date_livraison_reelle && c.date_commande).map((c) => (new Date(c.date_livraison_reelle) - new Date(c.date_commande)) / 86400000);
      return [f.id, {
        commandes: cs, achatsAn: cs.filter((c) => (c.date_commande || '').startsWith(annee)).reduce((s, c) => s + Number(c.montant_ht), 0),
        ponctualite: livrees.length ? (aLheure / livrees.length) * 100 : null, delaiMoyen: delais.length ? delais.reduce((a, b) => a + b, 0) / delais.length : null,
        sav: data.s.filter((s) => s.fournisseur && s.fournisseur.toLowerCase().includes(f.nom.toLowerCase())),
      }];
    }));
  }, [data]);
  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const liste = data.f.filter((f) => !recherche || `${f.nom} ${f.contact || ''} ${(f.familles || []).map((x) => FAMILLES[x]).join(' ')}`.toLowerCase().includes(recherche.toLowerCase()));
  const sel = fiche && data.f.find((f) => f.id === fiche);
  return (
    <div>
      <EnTete titre="Fournisseurs" sousTitre={`${data.f.length} fournisseur(s)`}>{voitTout && <Bouton icone={Plus} onClick={() => setEdition({})}>Nouveau fournisseur</Bouton>}</EnTete>
      <div className="filtres"><input className="recherche" id="fo-recherche" placeholder="Rechercher un fournisseur ou une famille de produits…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></div>
      {liste.length === 0 ? <div className="carte"><Vide icone={Truck} titre="Aucun fournisseur" texte="Ajoutez vos fournisseurs (menuiseries, volets, stores, motorisations…) pour suivre vos commandes et leurs délais." /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Fournisseur</th><th>Familles</th><th>Contact</th>{voitTout && <><th className="num">Achats {new Date().getFullYear()}</th><th className="num">Ponctualité</th><th className="num">Délai moyen</th></>}<th className="num">SAV liés</th></tr></thead>
            <tbody>{liste.map((f) => {
              const s = stats[f.id] || {};
              return (
                <tr key={f.id} className="cliquable" onClick={() => setFiche(f.id)}>
                  <td><strong>{f.nom}</strong>{f.conditions_reglement && <div className="discret">{f.conditions_reglement}</div>}</td>
                  <td>{(f.familles || []).map((x) => FAMILLES[x]).join(', ') || '—'}</td>
                  <td>{f.contact || '—'}{f.telephone && <div className="discret">{f.telephone}</div>}</td>
                  {voitTout && <><td className="num">{euro(s.achatsAn)}</td><td className="num">{s.ponctualite === null ? '—' : <Badge ton={s.ponctualite >= 90 ? 'vert' : s.ponctualite >= 70 ? 'orange' : 'rouge'}>{nombre(s.ponctualite)} %</Badge>}</td><td className="num">{s.delaiMoyen === null ? '—' : `${nombre(s.delaiMoyen)} j`}</td></>}
                  <td className="num">{s.sav?.length || 0}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {sel && (
        <Modal titre={sel.nom} onClose={() => setFiche(null)} large>
          <div className="pile">
            <div className="page-actions">{voitTout && <Bouton variante="secondaire" icone={Pencil} onClick={() => { setEdition(sel); setFiche(null); }}>Modifier</Bouton>}</div>
            <dl className="infos">
              <dt>Contact</dt><dd>{sel.contact || '—'}</dd>
              {sel.telephone && <><dt>Téléphone</dt><dd><Phone size={13} /> {sel.telephone}</dd></>}
              {sel.email && <><dt>E-mail</dt><dd><Mail size={13} /> {sel.email}</dd></>}
              <dt>Règlement</dt><dd>{sel.conditions_reglement || '—'} · paiement à {sel.delai_paiement_jours} j</dd>
              <dt>Délai habituel</dt><dd>{sel.delai_livraison_jours ? `${sel.delai_livraison_jours} jours` : '—'}</dd>
              {voitTout && <><dt>Remises</dt><dd>{sel.remises || '—'}</dd></>}
              {sel.notes && <><dt>Notes</dt><dd>{sel.notes}</dd></>}
            </dl>
            {voitTout && <div><h3 style={{ marginBottom: 8 }}>Historique des commandes</h3>{(stats[sel.id]?.commandes || []).length === 0 ? <p className="discret">Aucune commande.</p> : stats[sel.id].commandes.map((c) => <div key={c.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{c.numero} — {c.objet}</div><div className="ligne-meta"><span>{dateFr(c.date_commande)}</span><span>{euro(c.montant_ht)} HT</span></div></div><Badge ton={STATUT_CMD[c.statut].ton}>{STATUT_CMD[c.statut].label}</Badge></div>)}</div>}
            <div><h3 style={{ marginBottom: 8 }}>SAV liés</h3>{(stats[sel.id]?.sav || []).length === 0 ? <p className="discret">Aucun SAV mentionnant ce fournisseur.</p> : stats[sel.id].sav.map((s) => <Link key={s.id} to={`/sav/${s.id}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{s.numero} · {s.produit}</div></div></Link>)}</div>
            <div><h3 style={{ marginBottom: 8 }}>Documents et catalogues</h3><PiecesJointes entite="fournisseur" id={sel.id} dossiers={['autre', 'plans']} dossierDefaut="autre" compact /></div>
          </div>
        </Modal>
      )}
      {edition && <Modal titre={edition.id ? `Modifier ${edition.nom}` : 'Nouveau fournisseur'} onClose={() => setEdition(null)}><FournisseurForm fournisseur={edition.id ? edition : null} onFini={() => { setEdition(null); recharger(); }} /></Modal>}
    </div>
  );
}
