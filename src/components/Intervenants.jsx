// Intervenants sans compte : sous-traitants, artisans, intérimaires… planifiables et prévenus par SMS, sans accès à l'appli
import { useEffect, useState } from 'react';
import { Plus, Phone, HardHat } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { Bouton, Champ, Modal, Badge, useToast, useConfirm } from './ui.jsx';

export const METIERS = ['Sous-traitant poseur', 'Électricien', 'Maçon', 'Plaquiste', 'Peintre', 'Intérimaire', 'Livreur', 'Autre'];
/** Nom affiché dans le planning (et enregistré sur l'intervention) */
export const nomIntervenant = (i) => [i.prenom, i.nom].filter(Boolean).join(' ').trim();

export function useIntervenants() {
  const [liste, setListe] = useState([]);
  const charger = () => supabase.from('intervenants_externes').select('*').eq('actif', true).order('nom').then(({ data }) => setListe(data || []));
  useEffect(() => { charger(); }, []);
  return [liste, charger];
}

export function FormIntervenant({ i = {}, onFini }) {
  const toast = useToast();
  const [f, setF] = useState({ prenom: '', nom: '', entreprise: '', metier: METIERS[0], telephone: '', email: '', notes: '', ...i });
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async (e) => {
    e.preventDefault();
    if (!f.nom.trim()) return toast('Le nom est obligatoire.', 'erreur');
    setEnvoi(true);
    try {
      const ligne = { prenom: f.prenom.trim() || null, nom: f.nom.trim(), entreprise: f.entreprise.trim() || null, metier: f.metier || null, telephone: f.telephone.trim() || null, email: f.email.trim() || null, notes: f.notes.trim() || null };
      const r = i.id ? await q(supabase.from('intervenants_externes').update(ligne).eq('id', i.id).select('*').single()) : await q(supabase.from('intervenants_externes').insert(ligne).select('*').single());
      toast(i.id ? 'Intervenant modifié' : 'Intervenant ajouté'); onFini?.(r);
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={enregistrer}>
      <Champ label="Prénom"><input id="iv-prenom" value={f.prenom || ''} onChange={set('prenom')} /></Champ>
      <Champ label="Nom *"><input id="iv-nom" value={f.nom || ''} onChange={set('nom')} required /></Champ>
      <Champ label="Entreprise"><input id="iv-ent" value={f.entreprise || ''} onChange={set('entreprise')} placeholder="Ex. : SARL Pose 83" /></Champ>
      <Champ label="Métier"><select id="iv-metier" value={f.metier || ''} onChange={set('metier')}>{METIERS.map((m) => <option key={m}>{m}</option>)}</select></Champ>
      <Champ label="Téléphone portable" aide="Pour recevoir le rappel par SMS 1 h avant chaque intervention"><input id="iv-tel" type="tel" value={f.telephone || ''} onChange={set('telephone')} /></Champ>
      <Champ label="E-mail"><input id="iv-mail" type="email" value={f.email || ''} onChange={set('email')} /></Champ>
      <Champ label="Notes (tarif, assurance décennale, qualifications…)" large><textarea id="iv-notes" rows={2} value={f.notes || ''} onChange={set('notes')} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{i.id ? 'Enregistrer' : 'Ajouter'}</Bouton></div>
    </form>
  );
}

/** Liste dans Paramètres > Équipe */
export function IntervenantsExternes() {
  const confirmer = useConfirm();
  const toast = useToast();
  const [liste, charger] = useIntervenants();
  const [edit, setEdit] = useState(null);
  const retirer = async (i) => {
    if (!(await confirmer(`Retirer ${nomIntervenant(i)} de vos intervenants ? Ses interventions passées restent dans le planning.`, { libelle: 'Retirer' }))) return;
    try { await q(supabase.from('intervenants_externes').update({ actif: false }).eq('id', i.id)); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div className="carte">
      <div className="carte-tete"><h2><HardHat size={17} /> Intervenants sans compte</h2><Bouton taille="petit" icone={Plus} onClick={() => setEdit({})}>Ajouter un intervenant</Bouton></div>
      <p className="discret" style={{ marginTop: 0 }}>Sous-traitants, artisans, intérimaires : ils n’ont pas d’accès à l’appli, mais vous pouvez les mettre au planning. Ils reçoivent un SMS de rappel 1 h avant chaque intervention.</p>
      {liste.length === 0 ? <p className="discret">Aucun intervenant pour l’instant.</p> : (
        <div className="table-zone"><table>
          <thead><tr><th>Intervenant</th><th>Métier</th><th>Téléphone</th><th /></tr></thead>
          <tbody>{liste.map((i) => (
            <tr key={i.id}>
              <td><strong>{nomIntervenant(i)}</strong>{i.entreprise && <div className="discret">{i.entreprise}</div>}</td>
              <td><Badge>{i.metier || '—'}</Badge></td>
              <td>{i.telephone ? <a href={`tel:${i.telephone.replace(/\s/g, '')}`}><Phone size={13} /> {i.telephone}</a> : <span className="discret">pas de SMS</span>}</td>
              <td style={{ whiteSpace: 'nowrap' }}><Bouton taille="petit" variante="secondaire" onClick={() => setEdit(i)}>Modifier</Bouton> <Bouton taille="petit" variante="fantome" onClick={() => retirer(i)}>Retirer</Bouton></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {edit && <Modal titre={edit.id ? `Modifier ${nomIntervenant(edit)}` : 'Nouvel intervenant'} onClose={() => setEdit(null)}><FormIntervenant i={edit} onFini={() => { setEdit(null); charger(); }} /></Modal>}
    </div>
  );
}

/* ================= ÉQUIPES DE POSE ================= */
// Un binôme (ou plus) planifié d'un bloc : une seule intervention au planning, qui s'affiche dans l'espace de chaque membre.
export function useEquipesPose() {
  const [liste, setListe] = useState([]);
  const charger = () => supabase.from('equipes_pose').select('*').eq('actif', true).order('nom').then(({ data }) => setListe(data || []));
  useEffect(() => { charger(); }, []);
  return [liste, charger];
}
/** Noms affichés des membres (comptes + sans compte) */
export const membresEquipe = (eq, parId = {}) => [...(eq.membres || []).map((id) => parId[id] ? `${parId[id].prenom || ''} ${parId[id].nom || ''}`.trim() : null).filter(Boolean), ...(eq.externes || [])];
/** Champs d'une intervention pour cette équipe : 1er compte = responsable, autres comptes = équipe, sans compte = intervenants */
export const champsEquipe = (eq) => ({ responsable_id: eq.membres?.[0] || null, equipe: (eq.membres || []).slice(1), intervenants: eq.externes?.length ? [...eq.externes] : [] });
/** L'intervention est-elle faite par cette équipe ? */
export const estEquipe = (e, eq) => {
  const ids = new Set([e.responsable_id, ...(e.equipe || [])].filter(Boolean));
  const noms = new Set(e.intervenants || []);
  return (eq.membres || []).length + (eq.externes || []).length > 0 && (eq.membres || []).every((m) => ids.has(m)) && (eq.externes || []).every((n) => noms.has(n));
};

export function EquipesPose({ actifs = [] }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [liste, charger] = useEquipesPose();
  const [externes] = useIntervenants();
  const [edit, setEdit] = useState(null);
  const parId = Object.fromEntries(actifs.map((u) => [u.id, u]));
  // Un poseur n'appartient qu'à une équipe : pas de doublon
  const prisAilleurs = (cle, eqId) => liste.find((x) => x.id !== eqId && ((x.membres || []).includes(cle) || (x.externes || []).includes(cle)));
  const enregistrer = async () => {
    const f = edit;
    if (!f.nom?.trim()) return toast('Donnez un nom à l’équipe.', 'erreur');
    if ((f.membres || []).length + (f.externes || []).length < 2) return toast('Une équipe compte au moins deux personnes.', 'erreur');
    const ligne = { nom: f.nom.trim(), couleur: f.couleur || null, membres: f.membres || [], externes: f.externes || [] };
    try {
      if (f.id) await q(supabase.from('equipes_pose').update(ligne).eq('id', f.id)); else await q(supabase.from('equipes_pose').insert(ligne));
      toast(f.id ? 'Équipe modifiée' : 'Équipe créée'); setEdit(null); charger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const retirer = async (eq) => {
    if (!(await confirmer(`Dissoudre ${eq.nom} ? Les interventions déjà planifiées ne changent pas.`, { libelle: 'Dissoudre' }))) return;
    try { await q(supabase.from('equipes_pose').update({ actif: false }).eq('id', eq.id)); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const bascule = (champ, cle) => setEdit((f) => { const l = f[champ] || []; return { ...f, [champ]: l.includes(cle) ? l.filter((x) => x !== cle) : [...l, cle] }; });
  const poseurs = actifs.filter((u) => ['poseur', 'sous_traitant', 'metreur', 'responsable'].includes(u.role));
  return (
    <div className="carte">
      <div className="carte-tete"><h2><HardHat size={17} /> Équipes de pose</h2><Bouton taille="petit" icone={Plus} onClick={() => setEdit({ nom: '', membres: [], externes: [], couleur: '#109CF1' })}>Créer une équipe</Bouton></div>
      <p className="discret" style={{ marginTop: 0 }}>Planifiez une équipe d’un seul clic : l’intervention est créée une seule fois et apparaît dans l’espace de chaque membre (son planning, ses rappels). Un poseur ne fait partie que d’une équipe.</p>
      {liste.length === 0 ? <p className="discret">Aucune équipe pour l’instant.</p> : (
        <div className="eq-liste">{liste.map((eq) => (
          <div key={eq.id} className="eq-ligne" style={{ '--c': eq.couleur || '#109CF1' }}>
            <span className="eq-pastille" />
            <div><strong>{eq.nom}</strong><div className="discret">{membresEquipe(eq, parId).join(' + ') || '—'}</div></div>
            <div style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}><Bouton taille="petit" variante="secondaire" onClick={() => setEdit({ ...eq })}>Modifier</Bouton> <Bouton taille="petit" variante="fantome" onClick={() => retirer(eq)}>Dissoudre</Bouton></div>
          </div>
        ))}</div>
      )}
      {edit && (
        <Modal titre={edit.id ? `Modifier ${edit.nom}` : 'Nouvelle équipe de pose'} onClose={() => setEdit(null)}>
          <div className="formulaire">
            <Champ label="Nom de l’équipe *" large><input id="eq-nom" value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} placeholder="Ex. : Équipe Jérémy & Romain" /></Champ>
            <Champ label="Couleur"><input id="eq-coul" type="color" value={edit.couleur || '#109CF1'} onChange={(e) => setEdit({ ...edit, couleur: e.target.value })} /></Champ>
            <div className="champ champ-large"><span className="champ-label">Membres avec un compte</span>
              <div className="puces-choix">{poseurs.map((u) => { const pris = prisAilleurs(u.id, edit.id); return <button type="button" key={u.id} disabled={!!pris} title={pris ? `Déjà dans ${pris.nom}` : ''} className={(edit.membres || []).includes(u.id) ? 'choisi' : ''} onClick={() => bascule('membres', u.id)}>{`${u.prenom || ''} ${u.nom || ''}`.trim()}{pris ? ` (${pris.nom})` : ''}</button>; })}</div>
            </div>
            <div className="champ champ-large"><span className="champ-label">Membres sans compte (sous-traitants…)</span>
              <div className="puces-choix">{externes.map((x) => { const n = nomIntervenant(x); const pris = prisAilleurs(n, edit.id); return <button type="button" key={x.id} disabled={!!pris} title={pris ? `Déjà dans ${pris.nom}` : ''} className={(edit.externes || []).includes(n) ? 'choisi' : ''} onClick={() => bascule('externes', n)}>{n}{pris ? ` (${pris.nom})` : ''}</button>; })}</div>
            </div>
            <div className="actions-bas"><Bouton onClick={enregistrer}>{edit.id ? 'Enregistrer' : 'Créer l’équipe'}</Bouton></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
