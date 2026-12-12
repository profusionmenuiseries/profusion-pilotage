import { useEffect, useState } from 'react';
import { CalendarPlus, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { supabase, q, URL_BASE } from '../lib/supabase.js';
import { Bouton, Modal, useToast, useConfirm } from './ui.jsx';
import { dateHeureFr } from '../lib/format.js';

/** Adresse du flux iCalendar personnel */
export const urlAgenda = (jeton) => `${URL_BASE}/functions/v1/agenda?t=${jeton}`;

/**
 * « Mon agenda sur le téléphone » : abonnement Google Agenda / iPhone / Outlook à ses propres interventions.
 * Le lien complet n'est montré qu'au moment de sa création (la base n'en garde qu'une empreinte).
 */
export function LienAgenda({ className = 'kf-btn', libelle = 'Mon agenda' }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOuvert(true)} title="Voir mes interventions dans Google Agenda, sur iPhone ou dans Outlook"><CalendarPlus size={15} /> {libelle}</button>
      {ouvert && <FenetreAgenda onClose={() => setOuvert(false)} />}
    </>
  );
}

function FenetreAgenda({ onClose }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [etat, setEtat] = useState(undefined);
  const [jeton, setJeton] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const charger = () => q(supabase.rpc('lien_agenda_etat')).then((l) => setEtat(l?.[0] || null)).catch(() => setEtat(null));
  useEffect(() => { charger(); }, []);

  const creer = async () => {
    if (etat && !(await confirmer('Créer un nouveau lien ? L’ancien cessera de fonctionner : il faudra réabonner vos agendas.'))) return;
    setEnvoi(true);
    try { setJeton(await q(supabase.rpc('creer_lien_agenda'))); await charger(); } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const revoquer = async () => {
    if (!(await confirmer('Désactiver le lien ? Vos agendas abonnés ne recevront plus vos interventions.'))) return;
    try { await q(supabase.rpc('revoquer_lien_agenda')); setJeton(null); await charger(); toast('Lien désactivé'); } catch (e) { toast(e.message, 'erreur'); }
  };
  const lien = jeton ? urlAgenda(jeton) : null;
  const webcal = lien?.replace(/^https:/, 'webcal:');
  const copier = async () => { try { await navigator.clipboard.writeText(lien); toast('Lien copié'); } catch { toast('Copie impossible : sélectionnez le lien et copiez-le', 'erreur'); } };

  return (
    <Modal titre="Mon agenda sur le téléphone" onClose={onClose}>
      <p>Vos interventions (poses, métrés, SAV…) s’affichent dans votre agenda habituel et se mettent à jour toutes seules, environ toutes les heures (Google Agenda peut mettre jusqu’à quelques heures).</p>
      <p className="discret">Seules les interventions où vous êtes affecté apparaissent, sans aucun montant. L’agenda est en lecture seule : les modifications se font dans l’application.</p>

      {lien ? (
        <div className="pile" style={{ gap: 10 }}>
          <div className="bandeau bandeau-alerte"><span><b>Ce lien est personnel</b> : ne le partagez pas. Il ne sera plus affiché après fermeture de cette fenêtre (vous pourrez en créer un nouveau).</span></div>
          <input readOnly value={lien} onFocus={(e) => e.target.select()} aria-label="Lien de l’agenda" style={{ width: '100%', fontSize: 12 }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Bouton icone={Copy} onClick={copier}>Copier le lien</Bouton>
            <a className="btn btn-secondaire" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noreferrer">Ajouter à Google Agenda</a>
            <a className="btn btn-secondaire" href={webcal}>iPhone / Mac / Outlook</a>
          </div>
          <details><summary>Comment faire sur Android ou dans Outlook ?</summary>
            <p className="discret">Google Agenda (Android) : ouvrez calendar.google.com sur un ordinateur → « Autres agendas » → « + » → « À partir de l’URL » → collez le lien. L’agenda apparaît ensuite sur le téléphone.<br />
            Outlook : Calendrier → « Ajouter un calendrier » → « S’abonner à partir du web » → collez le lien.</p>
          </details>
        </div>
      ) : etat === undefined ? <p className="discret">Chargement…</p> : (
        <div className="pile" style={{ gap: 10 }}>
          {etat ? <p>Un lien est actif depuis le {dateHeureFr(etat.cree_le)}{etat.dernier_acces ? `, dernière mise à jour de votre agenda le ${dateHeureFr(etat.dernier_acces)}` : ', pas encore utilisé'}.</p> : <p>Aucun lien actif.</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Bouton icone={etat ? RefreshCw : CalendarPlus} onClick={creer} disabled={envoi}>{etat ? 'Créer un nouveau lien' : 'Créer mon lien d’agenda'}</Bouton>
            {etat && <Bouton variante="secondaire" icone={Trash2} onClick={revoquer}>Désactiver le lien</Bouton>}
          </div>
        </div>
      )}
    </Modal>
  );
}
