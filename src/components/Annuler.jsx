// Flèche « retour en arrière » : annuler ses propres actions récentes (rendez-vous supprimé, dossier modifié, sortie de stock…)
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Undo2 } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { Modal, Bouton, useToast, useConfirm } from './ui.jsx';

const OBJETS = {
  evenements: ['Rendez-vous', 'm'], taches: ['Tâche', 'f'], chantiers: ['Dossier', 'm'], clients: ['Client', 'm'], commandes: ['Commande', 'f'],
  comptes_rendus: ['Rapport', 'm'], demandes: ['Contact', 'm'], devis_client: ['Devis', 'm'], encaissements: ['Encaissement', 'm'], factures: ['Facture', 'f'],
  fournisseurs: ['Fournisseur', 'm'], jalons_chantier: ['Étape du parcours', 'f'], sav: ['SAV', 'm'], non_conformites: ['Non-conformité', 'f'],
  stock_articles: ['Article de stock', 'm'], stock_mouvements: ['Mouvement de stock', 'm'], charges: ['Charge', 'f'], mouvements_tresorerie: ['Mouvement de trésorerie', 'm'],
  temps_chantier: ['Temps passé', 'm'], equipes_pose: ['Équipe de pose', 'f'], intervenants_externes: ['Intervenant', 'm'], modeles_planning: ['Tâche pré-remplie', 'f'],
};
const VERBE = { creation: ['créé', 'créée'], modification: ['modifié', 'modifiée'], suppression: ['supprimé', 'supprimée'] };
const CHAMPS = { etape: 'étape', statut: 'statut', debut: 'horaires', fin: 'horaires', titre: 'titre', quantite: 'quantité', responsable_id: 'responsable', equipe: 'équipe', prix_vente_ht: 'prix', adresse: 'adresse', archive_le: 'archivage' };

/** Phrase lisible pour une action (lot d'écritures) */
export function decrireAction(a) {
  const liste = a.actions || [];
  // L'écriture principale : une suppression ou création plutôt qu'une mise à jour automatique (quantité recalculée…)
  const p = liste.find((x) => x.action === 'suppression') || liste.find((x) => x.action === 'creation' && x.table !== 'stock_mouvements') || liste.find((x) => x.table === 'stock_mouvements') || liste[0];
  if (!p) return 'Action';
  if (p.table === 'stock_mouvements' && p.action === 'creation') { const art = liste.find((x) => x.table === 'stock_articles'); return `Mouvement de stock${art?.libelle ? ` sur « ${art.libelle} »` : ''}`; }
  const [obj, g] = OBJETS[p.table] || ['Élément', 'm'];
  const verbe = (VERBE[p.action] || ['modifié', 'modifiée'])[g === 'f' ? 1 : 0];
  const champs = p.action === 'modification' && p.champs?.length ? ` (${[...new Set(p.champs.map((c) => CHAMPS[c]).filter(Boolean))].join(', ') || 'détails'})` : '';
  const autres = liste.length - 1;
  return `${obj}${p.libelle ? ` « ${p.libelle} »` : ''} ${verbe}${champs}${autres > 0 ? ` + ${autres} changement${autres > 1 ? 's' : ''} lié${autres > 1 ? 's' : ''}` : ''}`;
}
const ilYa = (d) => { const s = Math.round((Date.now() - new Date(d)) / 1000); if (s < 60) return 'à l’instant'; if (s < 3600) return `il y a ${Math.round(s / 60)} min`; if (s < 86400) return `il y a ${Math.round(s / 3600)} h`; return new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };

export default function BoutonAnnuler() {
  const toast = useToast();
  const confirmer = useConfirm();
  const [ouvert, setOuvert] = useState(false);
  const [liste, setListe] = useState(null);
  const [envoi, setEnvoi] = useState(null);
  const charger = async (n = 20) => { const { data, error } = await supabase.rpc('mes_actions', { p_limite: n }); if (error) throw error; return data || []; };
  const annuler = async (a) => {
    setEnvoi(a.le);
    const { error } = await supabase.rpc('annuler_action', { p_le: a.le });
    setEnvoi(null);
    if (error) { toast(error.message, 'erreur'); return false; }
    toast(`Annulé : ${decrireAction(a)}`, 'info');
    window.dispatchEvent(new Event('lms:maj'));
    return true;
  };
  const ouvrir = async () => { setOuvert(true); setListe(null); try { setListe(await charger(20)); } catch (e) { toast(e.message, 'erreur'); setListe([]); } };
  // Annuler la dernière action (flèche d'un message de confirmation, ou Ctrl+Z)
  const annulerDerniere = async (depuis, demander) => {
    try {
      const [a] = await charger(1);
      if (!a || (depuis && new Date(a.le).getTime() < depuis)) { toast('Rien à annuler pour cette action.', 'info'); return; }
      if (demander && !(await confirmer(`Annuler : ${decrireAction(a)} (${ilYa(a.le)}) ?`, { titre: 'Retour en arrière', libelle: 'Annuler l’action' }))) return;
      await annuler(a);
    } catch (e) { toast(e.message, 'erreur'); }
  };
  useEffect(() => {
    const f = (e) => annulerDerniere(e.detail?.depuis, false);
    const clavier = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault(); annulerDerniere(null, true);
    };
    window.addEventListener('lms:annuler', f); window.addEventListener('keydown', clavier);
    return () => { window.removeEventListener('lms:annuler', f); window.removeEventListener('keydown', clavier); };
  }); // eslint-disable-line
  return (
    <>
      <button type="button" className="icone-btn" onClick={ouvrir} title="Annuler une action (Ctrl+Z)" aria-label="Annuler une action"><Undo2 size={20} /></button>
      {ouvert && createPortal(
        <Modal titre="Retour en arrière" onClose={() => setOuvert(false)}>
          <p className="discret" style={{ marginTop: 0 }}>Vos actions des 7 derniers jours. « Annuler » remet les choses comme avant : un rendez-vous supprimé revient, une modification est défaite, une création est retirée. Si quelqu’un a modifié l’élément depuis, l’appli vous le dit et ne touche à rien.</p>
          {!liste ? <p className="discret">Chargement…</p> : !liste.length ? <p className="discret">Aucune action récente à annuler.</p> : (
            <div className="annuler-liste">{liste.map((a, i) => (
              <div key={a.le} className="annuler-ligne">
                <div><div>{decrireAction(a)}</div><div className="discret">{ilYa(a.le)}{i === 0 ? ' · dernière action' : ''}</div></div>
                <Bouton taille="petit" variante={i === 0 ? 'primaire' : 'secondaire'} icone={Undo2} chargement={envoi === a.le} onClick={async () => { if (await annuler(a)) setListe(await charger(20)); }}>Annuler</Bouton>
              </div>
            ))}</div>
          )}
        </Modal>, document.body
      )}
    </>
  );
}
