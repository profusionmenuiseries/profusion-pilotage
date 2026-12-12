// Tâches pré-remplies du planning : un clic remplit le titre, le type, les horaires (et le bon jour) et les consignes
import { useEffect, useState } from 'react';
import { Plus, ListChecks } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { CATEGORIES_EVT } from '../lib/constantes.js';
import { Bouton, Champ, Modal, useToast, useConfirm } from './ui.jsx';

export const JOURS_COURTS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const JOURS_LONGS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function useModelesPlanning() {
  const [liste, setListe] = useState([]);
  const charger = () => supabase.from('modeles_planning').select('*').eq('actif', true).order('ordre').order('nom').then(({ data }) => setListe(data || []));
  useEffect(() => { charger(); }, []);
  return [liste, charger];
}

const versLocal = (d) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
/** Champs du rendez-vous pour ce modèle, à partir de la date déjà choisie (décalée au prochain jour prévu par le modèle) */
export function appliquerModele(m, debutActuel) {
  const base = debutActuel ? new Date(debutActuel) : new Date();
  const jour = new Date(base); jour.setHours(0, 0, 0, 0);
  if (m.jours?.length) { for (let i = 0; i < 7 && !m.jours.includes(jour.getDay()); i++) jour.setDate(jour.getDate() + 1); }
  const [hd, md] = String(m.heure_debut || '09:00').split(':').map(Number);
  const [hf, mf] = String(m.heure_fin || '17:00').split(':').map(Number);
  const debut = new Date(jour); debut.setHours(hd, md || 0, 0, 0);
  const fin = new Date(jour); fin.setHours(hf, mf || 0, 0, 0);
  if (fin <= debut) fin.setTime(debut.getTime() + 3600000);
  return { titre: m.titre || m.nom, categorie: m.categorie, debut: versLocal(debut), fin: versLocal(fin), ...(m.instructions ? { instructions: m.instructions } : {}) };
}
export const resumeModele = (m) => `${m.jours?.length ? m.jours.map((j) => JOURS_LONGS[j]).join(', ') + ' · ' : ''}${m.heure_debut} – ${m.heure_fin}`;

/** Puces au-dessus du formulaire de rendez-vous */
export function ChoixModele({ debut, onChoisir }) {
  const [liste] = useModelesPlanning();
  if (!liste.length) return null;
  return (
    <div className="champ champ-large"><span className="champ-label"><ListChecks size={14} /> Tâches pré-remplies</span>
      <div className="puces-choix">{liste.map((m) => (
        <button type="button" key={m.id} title={resumeModele(m)} style={{ borderColor: CATEGORIES_EVT[m.categorie]?.couleur }} onClick={() => onChoisir(appliquerModele(m, debut))}>{m.nom}</button>
      ))}</div>
    </div>
  );
}

/** Paramètres > Planning : gérer les tâches pré-remplies */
export function ModelesPlanning() {
  const toast = useToast();
  const confirmer = useConfirm();
  const [liste, charger] = useModelesPlanning();
  const [edit, setEdit] = useState(null);
  const enregistrer = async () => {
    const f = edit;
    if (!f.nom?.trim()) return toast('Donnez un nom à la tâche.', 'erreur');
    if (!/^\d{1,2}:\d{2}$/.test(f.heure_debut) || !/^\d{1,2}:\d{2}$/.test(f.heure_fin)) return toast('Horaires au format 09:00.', 'erreur');
    const ligne = { nom: f.nom.trim(), titre: f.titre?.trim() || f.nom.trim(), categorie: f.categorie, heure_debut: f.heure_debut, heure_fin: f.heure_fin, jours: f.jours || [], instructions: f.instructions?.trim() || null };
    try {
      if (f.id) await q(supabase.from('modeles_planning').update(ligne).eq('id', f.id)); else await q(supabase.from('modeles_planning').insert({ ...ligne, ordre: liste.length + 1 }));
      toast('Tâche pré-remplie enregistrée'); setEdit(null); charger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const retirer = async (m) => {
    if (!(await confirmer(`Retirer la tâche « ${m.nom} » ? Les rendez-vous déjà au planning ne changent pas.`, { libelle: 'Retirer' }))) return;
    try { await q(supabase.from('modeles_planning').update({ actif: false }).eq('id', m.id)); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const basculerJour = (j) => setEdit((f) => ({ ...f, jours: (f.jours || []).includes(j) ? f.jours.filter((x) => x !== j) : [...(f.jours || []), j].sort() }));
  return (
    <div className="carte">
      <div className="carte-tete"><h2><ListChecks size={17} /> Tâches pré-remplies du planning</h2><Bouton taille="petit" icone={Plus} onClick={() => setEdit({ nom: '', titre: '', categorie: 'reunion', heure_debut: '09:00', heure_fin: '17:00', jours: [], instructions: '' })}>Ajouter</Bouton></div>
      <p className="discret" style={{ marginTop: 0 }}>Dans le formulaire de rendez-vous, un clic sur une tâche remplit le titre, le type, les horaires, le bon jour et les consignes.</p>
      {liste.length === 0 ? <p className="discret">Aucune tâche pré-remplie.</p> : (
        <div className="eq-liste">{liste.map((m) => (
          <div key={m.id} className="eq-ligne" style={{ '--c': CATEGORIES_EVT[m.categorie]?.couleur || '#A0A0A0' }}>
            <span className="eq-pastille" />
            <div><strong>{m.nom}</strong><div className="discret">{CATEGORIES_EVT[m.categorie]?.label} · {resumeModele(m)}</div></div>
            <div style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}><Bouton taille="petit" variante="secondaire" onClick={() => setEdit({ ...m })}>Modifier</Bouton> <Bouton taille="petit" variante="fantome" onClick={() => retirer(m)}>Retirer</Bouton></div>
          </div>
        ))}</div>
      )}
      {edit && (
        <Modal titre={edit.id ? `Modifier « ${edit.nom} »` : 'Nouvelle tâche pré-remplie'} onClose={() => setEdit(null)}>
          <div className="formulaire">
            <Champ label="Nom (affiché sur le bouton) *"><input id="mp-nom" value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} placeholder="Ex. : Présence showroom (samedi)" /></Champ>
            <Champ label="Titre du rendez-vous"><input id="mp-titre" value={edit.titre || ''} onChange={(e) => setEdit({ ...edit, titre: e.target.value })} placeholder="Par défaut : le nom" /></Champ>
            <Champ label="Type"><select id="mp-cat" value={edit.categorie} onChange={(e) => setEdit({ ...edit, categorie: e.target.value })}>{Object.entries(CATEGORIES_EVT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Champ>
            <Champ label="De"><input id="mp-hd" type="time" value={edit.heure_debut} onChange={(e) => setEdit({ ...edit, heure_debut: e.target.value })} /></Champ>
            <Champ label="À"><input id="mp-hf" type="time" value={edit.heure_fin} onChange={(e) => setEdit({ ...edit, heure_fin: e.target.value })} /></Champ>
            <div className="champ champ-large"><span className="champ-label">Jour(s) prévu(s) — aucun = le jour choisi</span>
              <div className="puces-choix">{[1, 2, 3, 4, 5, 6, 0].map((j) => <button type="button" key={j} className={(edit.jours || []).includes(j) ? 'choisi' : ''} onClick={() => basculerJour(j)}>{JOURS_COURTS[j]}</button>)}</div>
            </div>
            <Champ label="Consignes pré-remplies" large><textarea id="mp-instr" rows={2} value={edit.instructions || ''} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} /></Champ>
            <div className="actions-bas"><Bouton onClick={enregistrer}>Enregistrer</Bouton></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
