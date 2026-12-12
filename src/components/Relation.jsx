// Blocs « Krafteo / Revel'Home » de la fiche chantier : parcours (jalons), espace client, messages, avis
import { useEffect, useState } from 'react';
import { Check, Copy, Send, Star, ShieldCheck, Share2, Eye, MessageSquare, BellRing } from 'lucide-react';
import { supabase, q, appelerFonction } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { nomEntreprise } from '../lib/marque.js';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, dateHeureFr, nomComplet } from '../lib/format.js';
import { ETAPES, ETAPE_LABEL, ROLES } from '../lib/constantes.js';
import { Bouton, Badge, useToast } from './ui.jsx';
import { signalerMaj } from './Formulaires.jsx';

const ORDRE = Object.fromEntries(['prospect', 'devis', 'devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse', 'cloture'].map((k, i) => [k, i]));

/** Jalons applicables à un chantier (selon son étape et sa famille de produits) */
export function jalonsApplicables(modeles, chantier) {
  const idx = ORDRE[chantier.etape] ?? -1;
  return modeles.filter((m) => m.actif && (!m.familles?.length || m.familles.includes(chantier.famille_produit)) && (m.etape_declencheur ? ORDRE[m.etape_declencheur] <= idx : true));
}
export function jalonEnRetard(m, chantier, fait) {
  if (fait) return false;
  if (ORDRE[chantier.etape] > ORDRE[m.etape_declencheur]) return true; // étape dépassée sans le jalon
  if (chantier.etape === m.etape_declencheur && chantier.etape_depuis) return (Date.now() - new Date(chantier.etape_depuis)) / 86400000 > m.delai_jours;
  return false;
}

export function BlocJalons({ chantier }) {
  const toast = useToast();
  const { profil, parId } = useAuth();
  const { data, recharger } = useDonnees(async () => ({
    modeles: await q(supabase.from('jalons_modele').select('*').order('ordre')),
    faits: await q(supabase.from('jalons_chantier').select('*').eq('chantier_id', chantier.id)),
  }), [chantier.id]);
  if (!data || ['prospect', 'devis', 'perdu'].includes(chantier.etape)) return null;
  const liste = jalonsApplicables(data.modeles, chantier);
  if (!liste.length) return null;
  const parJalon = Object.fromEntries(data.faits.map((f) => [f.jalon_id, f]));
  const basculer = async (m) => {
    const f = parJalon[m.id];
    try {
      if (f?.fait_le) await q(supabase.from('jalons_chantier').update({ fait_le: null, fait_par: null }).eq('id', f.id));
      else if (f) await q(supabase.from('jalons_chantier').update({ fait_le: new Date().toISOString(), fait_par: profil.id }).eq('id', f.id));
      else await q(supabase.from('jalons_chantier').insert({ chantier_id: chantier.id, jalon_id: m.id, fait_le: new Date().toISOString(), fait_par: profil.id }));
      recharger(); signalerMaj();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const faits = liste.filter((m) => parJalon[m.id]?.fait_le).length;
  return (
    <div className="carte">
      <div className="carte-tete"><h2>Parcours du dossier</h2><span className="discret">{faits}/{liste.length}</span></div>
      <div className="check-liste">
        {liste.map((m) => {
          const f = parJalon[m.id];
          const retard = jalonEnRetard(m, chantier, f?.fait_le);
          return (
            <label key={m.id} style={retard ? { color: 'var(--rouge)' } : null}>
              <input type="checkbox" checked={!!f?.fait_le} onChange={() => basculer(m)} id={`jalon-${m.id}`} />
              <span style={{ flex: 1 }}>{m.nom}{retard && <> <Badge ton="rouge">en retard</Badge></>}<span className="discret" style={{ display: 'block', fontSize: '.78rem' }}>{f?.fait_le ? `Fait le ${dateFr(f.fait_le)} par ${nomComplet(parId[f.fait_par])}` : `${m.role_responsable ? ROLES[m.role_responsable] + ' · ' : ''}dès « ${ETAPE_LABEL[m.etape_declencheur]} », sous ${m.delai_jours} j`}</span></span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** Pastille de suivi : le client a-t-il ouvert son devis ? */
export function SuiviDevis({ c, compact }) {
  if (c.devis_accepte_le) return <Badge ton="vert" title={`Signé en ligne le ${dateHeureFr(c.devis_accepte_le)}`}>Signé en ligne</Badge>;
  if (!c.devis_envoye_le && !c.espace_vues) return compact ? <span className="discret">—</span> : null;
  if (['prospect', 'devis'].includes(c.etape)) {
    if (!c.devis_vues) return <Badge ton="orange" title={`Envoyé le ${dateFr(c.devis_envoye_le)}`}>{compact ? 'Pas encore ouvert' : 'Devis envoyé, pas encore ouvert'}</Badge>;
    return <Badge ton={c.devis_vues >= 3 ? 'vert' : 'info'} title={`Dernière ouverture : ${dateHeureFr(c.devis_vu_le)}`}><Eye size={12} /> Vu {c.devis_vues} fois</Badge>;
  }
  return c.espace_vues ? <Badge ton="info"><Eye size={12} /> Espace vu {c.espace_vues} fois</Badge> : null;
}

const LIB_RELANCE = { envoi_devis: 'Devis envoyé', devis: 'Relance devis', paiement: 'Relance paiement', message: 'Message' };

/** Carte « Client en ligne » : envoi du devis, suivi de lecture, relances, messagerie */
export function BlocEspaceClient({ chantier, recharger }) {
  const toast = useToast();
  const { profil, identite } = useAuth();
  const [texte, setTexte] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null);
  const { data, recharger: rech } = useDonnees(async () => ({
    messages: await q(supabase.from('messages_client').select('*').eq('chantier_id', chantier.id).order('created_at')),
    avis: await q(supabase.from('avis_clients').select('*').eq('chantier_id', chantier.id).maybeSingle()),
    vues: await q(supabase.from('consultations_client').select('*').eq('chantier_id', chantier.id).order('created_at', { ascending: false }).limit(30)),
    relances: await q(supabase.from('relances').select('*').eq('chantier_id', chantier.id).order('created_at', { ascending: false }).limit(10)),
  }), [chantier.id]);
  useEffect(() => {
    const nonLus = (data?.messages || []).filter((m) => m.de_client && !m.lu).map((m) => m.id);
    if (nonLus.length) supabase.from('messages_client').update({ lu: true }).in('id', nonLus).then(() => signalerMaj());
  }, [data]);
  const lien = chantier.jeton_client ? `${window.location.origin}/espace/${chantier.jeton_client}` : null;
  const envoyerDevis = async (action = 'envoi') => {
    setEnvoi(true);
    try {
      const r = await appelerFonction('relances', { action, chantier_id: chantier.id });
      setResultat(r);
      toast(r.ok ? (action === 'envoi' ? `Devis envoyé par e-mail à ${r.email || 'au client'}` : 'Relance envoyée par e-mail') : 'Espace client prêt : envoyez le lien par SMS ou e-mail', r.ok ? 'ok' : 'erreur');
      recharger(); rech();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const desactiver = async () => { try { await q(supabase.from('chantiers').update({ espace_client_actif: false }).eq('id', chantier.id)); toast('Lien désactivé'); recharger(); } catch (e) { toast(e.message, 'erreur'); } };
  const copier = async () => { try { await navigator.clipboard.writeText(lien); toast('Lien copié'); } catch { toast(lien); } };
  const envoyerMsg = async (e) => {
    e.preventDefault();
    if (!texte.trim()) return;
    try { await q(supabase.from('messages_client').insert({ chantier_id: chantier.id, de_client: false, auteur_id: profil.id, texte: texte.trim() })); setTexte(''); rech(); } catch (err) { toast(err.message, 'erreur'); }
  };
  const client = chantier.clients || {};
  const smsTexte = encodeURIComponent(`Bonjour, voici votre espace ${nomEntreprise(identite)} pour suivre et signer votre devis : ${lien}`);
  const enDevis = ['prospect', 'devis'].includes(chantier.etape) && !chantier.devis_accepte_le;
  const docsVus = (data?.vues || []).filter((v) => v.type === 'document');
  return (
    <div className="carte">
      <div className="carte-tete"><h2>Client en ligne</h2><SuiviDevis c={chantier} /></div>
      {!chantier.espace_client_actif ? (
        <>
          <p className="discret" style={{ margin: 0 }}>Le client reçoit un lien personnel (sans mot de passe) : il consulte et <strong>signe son devis en ligne</strong>, échange avec vous, voit ses rendez-vous, ses documents et règle ses factures par virement.</p>
          <Bouton variante="soleil" icone={Send} chargement={envoi} onClick={() => envoyerDevis('envoi')}>{enDevis ? 'Envoyer le devis au client' : 'Ouvrir l’espace client'}</Bouton>
          {!client.email && <p className="discret" style={{ margin: 0 }}>Pas d’e-mail sur la fiche client : vous pourrez envoyer le lien par SMS.</p>}
        </>
      ) : (
        <>
          {resultat && !resultat.ok && <div className="bandeau bandeau-alerte" style={{ margin: 0 }}>E-mail non envoyé ({resultat.raison}). Envoyez le lien par SMS ou copiez-le.</div>}
          <div className="filtres" style={{ marginBottom: 0 }}>
            <Bouton variante="secondaire" icone={Copy} onClick={copier}>Copier le lien</Bouton>
            {client.telephone && <a className="btn btn-secondaire" href={`sms:${client.telephone.replace(/\s/g, '')}?&body=${smsTexte}`}><MessageSquare size={16} /> <span>SMS</span></a>}
            <a className="btn btn-secondaire" href={`${lien}?apercu=1`} target="_blank" rel="noreferrer"><Eye size={16} /> <span>Aperçu</span></a>
            {enDevis && <Bouton variante="secondaire" icone={BellRing} chargement={envoi} onClick={() => envoyerDevis('relancer')}>Relancer</Bouton>}
          </div>
          <dl className="infos">
            {chantier.devis_envoye_le && <><dt>Devis envoyé</dt><dd>{dateHeureFr(chantier.devis_envoye_le)}</dd></>}
            <dt>Ouvertures</dt><dd>{chantier.espace_vues ? `${chantier.espace_vues} fois · dernière le ${dateHeureFr(chantier.espace_vu_le)}` : 'pas encore ouvert'}</dd>
            {docsVus.length > 0 && <><dt>Documents lus</dt><dd>{[...new Set(docsVus.map((v) => v.document_nom))].map((n) => `${n} (${docsVus.filter((v) => v.document_nom === n).length}×)`).join(', ')}</dd></>}
            {enDevis && <><dt>Relances auto.</dt><dd>{chantier.relances_devis ? `${Math.min(chantier.relances_devis, 2)} envoyée(s)${chantier.relances_devis >= 3 ? ' · tâche d’appel créée' : ''}` : 'aucune pour l’instant'} <span className="discret">(automatiques, puis tâche d’appel)</span></dd></>}
          </dl>
          <p className="discret" style={{ margin: 0 }}><Share2 size={13} /> Pour qu’un document apparaisse au client (devis PDF, plan, facture), cochez « client » dans Documents et photos.</p>
          <button className="lien" onClick={desactiver} style={{ alignSelf: 'flex-start' }}>Désactiver le lien</button>
        </>
      )}
      {chantier.devis_accepte_le && (
        <div className="bandeau bandeau-info" style={{ marginBottom: 0 }}>
          <ShieldCheck size={18} />
          <div>Devis signé en ligne le {dateHeureFr(chantier.devis_accepte_le)} par <strong>{chantier.devis_accepte_nom}</strong>.
            {chantier.devis_accepte_trace && <div className="discret" style={{ fontSize: '.75rem' }}>Preuve : adresse {chantier.devis_accepte_trace.ip || '—'} · empreinte {chantier.devis_accepte_trace.empreinte?.slice(0, 16)}…</div>}</div>
        </div>
      )}
      {chantier.espace_client_actif && (
        <>
          <h3 style={{ fontSize: '.9rem' }}>Messages avec le client</h3>
          <div className="public-messages">
            {(data?.messages || []).length === 0 && <p className="discret">Aucun message.</p>}
            {(data?.messages || []).map((m) => <div key={m.id} className={`bulle ${m.de_client ? '' : 'moi'}`}><p>{m.texte}</p><span>{m.de_client ? 'Client' : 'Nous'} · {dateHeureFr(m.created_at)}</span></div>)}
          </div>
          <form onSubmit={envoyerMsg} className="commentaire-form"><input id="msg-client" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Répondre au client (il est prévenu par e-mail)…" /><Bouton type="submit" icone={Send} aria-label="Envoyer" /></form>
        </>
      )}
      {(data?.relances || []).length > 0 && (
        <details><summary className="discret" style={{ cursor: 'pointer' }}>Historique des envois ({data.relances.length})</summary>
          <ul className="discret" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{data.relances.map((r) => <li key={r.id}>{dateHeureFr(r.created_at)} — {LIB_RELANCE[r.type]} · {r.canal === 'email' ? (r.envoye ? `e-mail à ${r.destinataire}` : 'e-mail non envoyé') : r.canal === 'tache' ? 'tâche d’appel' : 'notification'}{r.detail ? ` (${r.detail})` : ''}{r.auteur_id ? '' : ' · automatique'}</li>)}</ul>
        </details>
      )}
      {data?.avis && <div className="bandeau bandeau-info" style={{ marginBottom: 0 }}><Star size={18} /> Avis client : {'★'.repeat(data.avis.note)}{'☆'.repeat(5 - data.avis.note)} {data.avis.commentaire && `« ${data.avis.commentaire} »`}</div>}
    </div>
  );
}

/** Interrupteur « Visible client » pour une pièce jointe d'un chantier */
export function PartageClient({ pj, onChange }) {
  const toast = useToast();
  return (
    <label className="pj-partage" title="Visible dans l’espace client">
      <input type="checkbox" checked={!!pj.partage_client} onChange={async (e) => {
        try { await q(supabase.from('pieces_jointes').update({ partage_client: e.target.checked }).eq('id', pj.id)); onChange?.(); toast(e.target.checked ? 'Visible par le client' : 'Masqué au client'); }
        catch (err) { toast(err.message, 'erreur'); }
      }} /> <Check size={11} /> client
    </label>
  );
}
