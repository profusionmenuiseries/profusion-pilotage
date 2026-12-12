// Non-conformités de chantier : pièce défectueuse, problème fournisseur… déclarées AVANT la fin de chantier.
// Tant qu'une non-conformité bloquante est ouverte, le dossier est « non conforme » et le chantier ne peut pas être terminé.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Plus, Camera } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { dateFr, euro, nomComplet } from '../lib/format.js';
import { Bouton, Badge, Modal, Champ, useToast, BoutonsPhotos } from './ui.jsx';
import { PiecesJointes, televerser } from './Partages.jsx';

export const TYPES_NC = {
  piece_defectueuse: 'Pièce défectueuse', probleme_fournisseur: 'Problème fournisseur', piece_manquante: 'Pièce manquante',
  casse_transport: 'Casse au transport', erreur_dimension: 'Erreur de dimension', erreur_coloris: 'Erreur de coloris', autre: 'Autre',
};
export const STATUTS_NC = {
  ouverte: ['Ouverte', 'rouge'], reclamation_fournisseur: ['Réclamation fournisseur', 'orange'], piece_commandee: ['Pièce recommandée', 'soleil'],
  piece_recue: ['Pièce reçue', 'info'], resolue: ['Résolue', 'vert'],
};
export const ncOuverte = (n) => n.statut !== 'resolue';

/** Non-conformités d'un dossier (rechargées à chaque mise à jour de l'appli) */
export function useNonConformites(chantierId) {
  const [liste, setListe] = useState([]);
  const charger = () => (chantierId ? supabase.from('non_conformites').select('*, fournisseurs(nom)').eq('chantier_id', chantierId).order('created_at', { ascending: false }).then(({ data }) => setListe(data || [])) : null);
  useEffect(() => {
    charger();
    const f = () => charger();
    window.addEventListener('lms:maj', f);
    return () => window.removeEventListener('lms:maj', f);
  }, [chantierId]); // eslint-disable-line
  return [liste, charger];
}
const signaler = () => { try { window.dispatchEvent(new Event('lms:maj')); } catch { /* */ } };

/** Formulaire de déclaration (poseur, métreur, bureau) */
export function NonConformiteForm({ chantier, onFini }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [cmds, setCmds] = useState([]);
  const [f, setF] = useState({ type: 'piece_defectueuse', produit: '', commande_id: '', fournisseur_id: '', description: '', bloquant: true });
  const [photos, setPhotos] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    supabase.from('commandes').select('id, numero, objet, fournisseur_id, fournisseurs(nom)').eq('chantier_id', chantier.id).then(({ data }) => {
      setCmds(data || []);
      if ((data || []).length === 1) setF((x) => ({ ...x, commande_id: data[0].id, fournisseur_id: data[0].fournisseur_id || '' }));
    });
  }, [chantier.id]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.description.trim()) return toast('Décrivez le problème en quelques mots.', 'erreur');
    setEnvoi(true);
    try {
      const nc = await q(supabase.from('non_conformites').insert({
        chantier_id: chantier.id, type: f.type, produit: f.produit.trim() || null, description: f.description.trim(), bloquant: f.bloquant,
        commande_id: f.commande_id || null, fournisseur_id: f.fournisseur_id || null, declare_par: profil.id,
      }).select('id, numero').single());
      for (const p of photos) await televerser(p, { entite: 'non_conformite', id: nc.id, dossier: 'photos', auteur: profil.id });
      toast(`Non-conformité ${nc.numero} déclarée : le bureau est prévenu${f.commande_id ? ', la commande passe en litige fournisseur' : ''}`);
      signaler(); onFini?.(nc);
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={enregistrer}>
      <div className="champ champ-large"><span className="champ-label">Type de problème</span>
        <div className="puces-choix">{Object.entries(TYPES_NC).map(([k, l]) => <button type="button" key={k} className={f.type === k ? 'choisi' : ''} onClick={() => setF({ ...f, type: k })}>{l}</button>)}</div>
      </div>
      <Champ label="Produit concerné"><input id="nc-produit" value={f.produit} onChange={set('produit')} placeholder="Ex. : fenêtre cuisine, volet chambre 2" /></Champ>
      <Champ label="Commande fournisseur">
        <select id="nc-cde" value={f.commande_id} onChange={(e) => { const c = cmds.find((x) => x.id === e.target.value); setF({ ...f, commande_id: e.target.value, fournisseur_id: c?.fournisseur_id || '' }); }}>
          <option value="">— Aucune / je ne sais pas —</option>
          {cmds.map((c) => <option key={c.id} value={c.id}>{[c.fournisseurs?.nom, c.numero, c.objet].filter(Boolean).join(' · ')}</option>)}
        </select>
      </Champ>
      <Champ label="Ce qui ne va pas *" large><textarea id="nc-desc" rows={3} value={f.description} onChange={set('description')} placeholder="Ex. : vitrage rayé à la livraison, poignée manquante, cote de largeur fausse de 2 cm…" required /></Champ>
      <div className="champ champ-large">
        <span className="champ-label">Photos du défaut</span>
        <BoutonsPhotos video grand nombre={photos.length} onFichiers={(f) => setPhotos((p) => [...p, ...f])} />
      </div>
      <label className="champ champ-large champ-case"><input type="checkbox" id="nc-bloquant" checked={f.bloquant} onChange={set('bloquant')} /> <span><strong>Le chantier ne peut pas être terminé</strong> tant que ce n’est pas réglé (le client est classé « non conforme »)</span></label>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi} icone={AlertOctagon} variante="danger">Déclarer la non-conformité</Bouton></div>
    </form>
  );
}

/** Suivi par le bureau : statut, solution, coûts */
function SuiviNc({ nc, onFini }) {
  const toast = useToast();
  const { estGestion } = useAuth();
  const [f, setF] = useState({ statut: nc.statut, solution: nc.solution || '', cout_ht: nc.cout_ht ?? '', prise_en_charge_fournisseur: nc.prise_en_charge_fournisseur ?? '' });
  const n = (x) => (x === '' || x == null ? null : Number(String(x).replace(',', '.')));
  const enregistrer = async () => {
    try {
      await q(supabase.from('non_conformites').update({ statut: f.statut, solution: f.solution.trim() || null, cout_ht: n(f.cout_ht), prise_en_charge_fournisseur: n(f.prise_en_charge_fournisseur) }).eq('id', nc.id));
      toast(f.statut === 'resolue' ? 'Non-conformité résolue : le chantier peut être terminé' : 'Non-conformité mise à jour'); signaler(); onFini?.();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="formulaire">
      <dl className="infos champ-large">
        <dt>Type</dt><dd>{TYPES_NC[nc.type]}</dd>
        {nc.produit && <><dt>Produit</dt><dd>{nc.produit}</dd></>}
        {nc.fournisseurs?.nom && <><dt>Fournisseur</dt><dd>{nc.fournisseurs.nom}</dd></>}
        <dt>Problème</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{nc.description}</dd>
        <dt>Déclarée</dt><dd>le {dateFr(nc.created_at)}</dd>
      </dl>
      <div className="champ champ-large"><PiecesJointes entite="non_conformite" id={nc.id} dossiers={['photos']} dossierDefaut="photos" compact /></div>
      {estGestion ? <>
        <div className="champ champ-large"><span className="champ-label">Suivi</span>
          <div className="puces-choix">{Object.entries(STATUTS_NC).map(([k, [l]]) => <button type="button" key={k} className={f.statut === k ? 'choisi' : ''} onClick={() => setF({ ...f, statut: k })}>{l}</button>)}</div>
        </div>
        <Champ label="Solution / suite donnée" large><textarea id="nc-sol" rows={2} value={f.solution} onChange={(e) => setF({ ...f, solution: e.target.value })} placeholder="Ex. : vantail remplacé sous garantie, repose le 24/11" /></Champ>
        <Champ label="Coût pour nous (€ HT)"><input id="nc-cout" inputMode="decimal" value={f.cout_ht} onChange={(e) => setF({ ...f, cout_ht: e.target.value })} /></Champ>
        <Champ label="Pris en charge par le fournisseur (€ HT)"><input id="nc-pec" inputMode="decimal" value={f.prise_en_charge_fournisseur} onChange={(e) => setF({ ...f, prise_en_charge_fournisseur: e.target.value })} /></Champ>
        <div className="actions-bas"><Bouton onClick={enregistrer}>Enregistrer</Bouton></div>
      </> : <p className="discret champ-large">Le bureau suit la réclamation et vous prévient quand c’est réglé.</p>}
    </div>
  );
}

/** Carte « Non-conformités » d'un dossier */
export function BlocNonConformites({ c, toujours = false }) {
  const [liste, charger] = useNonConformites(c.id);
  const [nouvelle, setNouvelle] = useState(false);
  const [ouverte, setOuverte] = useState(null);
  const enCours = liste.filter(ncOuverte);
  if (!liste.length && !toujours) return null;
  return (
    <div className={`carte ${enCours.length ? 'carte-nc' : ''}`}>
      <div className="carte-tete"><h2><AlertOctagon size={17} /> Non-conformités</h2><Bouton taille="petit" variante="secondaire" icone={Plus} onClick={() => setNouvelle(true)}>Déclarer</Bouton></div>
      {enCours.length > 0 && <div className="bandeau bandeau-alerte" style={{ marginBottom: 10 }}>Client classé <strong>non conforme</strong> : {enCours.length} problème{enCours.length > 1 ? 's' : ''} en cours. {enCours.some((n) => n.bloquant) ? 'La fin de chantier attend la résolution.' : ''}</div>}
      {!liste.length && <p className="discret">Aucune. Pièce défectueuse ou problème fournisseur avant la fin du chantier ? Déclarez-le ici, avec photos.</p>}
      {liste.map((n) => (
        <button key={n.id} type="button" className="ligne ligne-bouton" onClick={() => setOuverte(n)}>
          <div className="ligne-corps">
            <div className="ligne-titre">{n.numero} · {TYPES_NC[n.type]}{n.produit ? ` — ${n.produit}` : ''}</div>
            <div className="ligne-meta"><span>{n.fournisseurs?.nom || ''}</span><span>{dateFr(n.created_at)}</span>{n.cout_ht ? <span>coût {euro(n.cout_ht)}</span> : null}</div>
          </div>
          <Badge ton={STATUTS_NC[n.statut][1]}>{STATUTS_NC[n.statut][0]}</Badge>
        </button>
      ))}
      {nouvelle && <Modal titre={`Non-conformité — ${c.numero}`} onClose={() => setNouvelle(false)}><NonConformiteForm chantier={c} onFini={() => { setNouvelle(false); charger(); }} /></Modal>}
      {ouverte && <Modal titre={`${ouverte.numero} — ${TYPES_NC[ouverte.type]}`} onClose={() => setOuverte(null)}><SuiviNc nc={ouverte} onFini={() => { setOuverte(null); charger(); }} /></Modal>}
    </div>
  );
}

/** Liste de toutes les non-conformités (page SAV et non-conformités) */
export function ListeNonConformites() {
  const { parAgence, parId } = useAuth();
  const [liste, setListe] = useState(null);
  const [vue, setVue] = useState('ouvertes');
  const [ouverte, setOuverte] = useState(null);
  const charger = () => supabase.from('non_conformites').select('*, fournisseurs(nom), chantiers(numero, intitule, clients(nom, prenom))').order('created_at', { ascending: false }).limit(500).then(({ data }) => setListe(parAgence(data || [])));
  useEffect(() => { charger(); }, []); // eslint-disable-line
  if (!liste) return <p className="discret">Chargement…</p>;
  const l = liste.filter((n) => (vue === 'ouvertes' ? ncOuverte(n) : vue === 'resolues' ? !ncOuverte(n) : true));
  const cout = liste.reduce((t, n) => t + (Number(n.cout_ht) || 0) - (Number(n.prise_en_charge_fournisseur) || 0), 0);
  return (
    <div className="carte">
      <div className="carte-tete"><h2><AlertOctagon size={17} /> Non-conformités de chantier</h2><span className="discret">{liste.filter(ncOuverte).length} en cours{cout ? ` · reste à notre charge ${euro(cout)}` : ''}</span></div>
      <div className="puces-choix" style={{ marginBottom: 10 }}>{[['ouvertes', 'En cours'], ['resolues', 'Résolues'], ['toutes', 'Toutes']].map(([k, t]) => <button key={k} type="button" className={vue === k ? 'choisi' : ''} onClick={() => setVue(k)}>{t}</button>)}</div>
      {!l.length ? <p className="discret">Aucune non-conformité {vue === 'ouvertes' ? 'en cours' : ''}.</p> : (
        <div className="table-zone"><table>
          <thead><tr><th>N°</th><th>Client / dossier</th><th>Problème</th><th>Fournisseur</th><th>Déclarée</th><th>Statut</th></tr></thead>
          <tbody>{l.map((n) => (
            <tr key={n.id} className="cliquable" onClick={() => setOuverte(n)}>
              <td><strong>{n.numero}</strong></td>
              <td><Link to={`/chantiers/${n.chantier_id}`} onClick={(e) => e.stopPropagation()}>{[n.chantiers?.clients?.prenom, n.chantiers?.clients?.nom].filter(Boolean).join(' ') || n.chantiers?.intitule}</Link><div className="discret">{n.chantiers?.numero}</div></td>
              <td>{TYPES_NC[n.type]}{n.produit ? ` — ${n.produit}` : ''}<div className="discret">{String(n.description).slice(0, 80)}</div></td>
              <td>{n.fournisseurs?.nom || '—'}</td>
              <td>{dateFr(n.created_at)}<div className="discret">{nomComplet(parId[n.declare_par])}</div></td>
              <td><Badge ton={STATUTS_NC[n.statut][1]}>{STATUTS_NC[n.statut][0]}</Badge></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {ouverte && <Modal titre={`${ouverte.numero} — ${TYPES_NC[ouverte.type]}`} onClose={() => setOuverte(null)}><SuiviNc nc={ouverte} onFini={() => { setOuverte(null); charger(); }} /></Modal>}
    </div>
  );
}
