// Messages de l'équipe : canal de l'agence, groupes et messages directs entre collègues.
// Deux présentations : la page « Messages » et la messagerie flottante façon Messenger (Layout).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Send, MessagesSquare, Users, Hash, FolderOpen, X, Trash2, UserPlus, LogOut, ArrowLeft, Search, SquarePen, Minus, ChevronDown } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { dateFr, heureFr, nomComplet, isoJour } from '../lib/format.js';
import { EnTete, Bouton, Chargement, Erreur, Modal, Champ, Avatar, useToast, useConfirm } from '../components/ui.jsx';
import { ChoixChantier, useChantiers } from '../components/Formulaires.jsx';
import { ROLES } from '../lib/constantes.js';
import Dictee from '../components/Dictee.jsx';

const nomDe = (p) => (p ? nomComplet(p) : 'Collègue');
const prenomDe = (p) => p?.prenom?.trim() || (p ? nomComplet(p) : 'Collègue');
const sansAccent = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const quand = (d) => (isoJour(new Date(d)) === isoJour() ? heureFr(d) : dateFr(d));
export const signalerChat = () => window.dispatchEvent(new Event('lms:chat'));

/** Conversations de l'utilisateur, tenues à jour en temps réel */
export function useConversations(cle) {
  const { profil, parId } = useAuth();
  const toast = useToast();
  const [convs, setConvs] = useState(null);
  const [erreur, setErreur] = useState(null);
  const charger = useCallback(async () => {
    try { setConvs(await q(supabase.rpc('chat_mes_conversations'))); setErreur(null); } catch (e) { setErreur(e.message); }
  }, []);
  useEffect(() => {
    charger();
    const ch = supabase.channel(`chat-convs-${cle}-${profil.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, () => charger())
      .subscribe();
    const t = setInterval(charger, 30000);
    window.addEventListener('lms:chat', charger);
    return () => { supabase.removeChannel(ch); clearInterval(t); window.removeEventListener('lms:chat', charger); };
  }, [charger, cle, profil.id]);
  const nomConv = (c) => {
    if (!c) return '';
    if (c.titre) return c.titre;
    return (c.membres || []).filter((x) => x !== profil.id).map((x) => prenomDe(parId[x])).join(', ') || 'Conversation';
  };
  const autreDe = (c) => (c?.type === 'direct' ? parId[(c.membres || []).find((x) => x !== profil.id)] : null);
  const direct = (id) => (convs || []).find((c) => c.type === 'direct' && (c.membres || []).includes(id));
  /** Renvoie l'id de la conversation directe avec ce collègue (créée si besoin) */
  const ecrireA = async (p) => {
    const d = direct(p.id);
    if (d) return d.id;
    try { const id = await q(supabase.rpc('chat_creer', { p_type: 'direct', p_titre: null, p_membres: [p.id] })); await charger(); return id; }
    catch (err) { toast(err.message, 'erreur'); return null; }
  };
  return { convs, erreur, charger, nomConv, autreDe, direct, ecrireA, totalNonLus: (convs || []).reduce((s, c) => s + (c.non_lus || 0), 0) };
}

/** Avatar d'une conversation : la photo du collègue, ou un pictogramme pour l'équipe et les groupes */
export function PastilleConv({ c, autre, taille = 40 }) {
  if (c?.type === 'direct' && autre) return <Avatar p={autre} taille={taille} />;
  const I = c?.type === 'equipe' ? Hash : Users;
  return <span className={`chat-pastille ${c?.type || ''}`} style={{ width: taille, height: taille }}><I size={Math.round(taille * 0.45)} /></span>;
}

/** Liste des conversations + toute l'équipe pour écrire à quelqu'un */
export function ListeConversations({ chat, actif, onOuvrir }) {
  const { profil, parId, equipe, agences } = useAuth();
  const [filtre, setFiltre] = useState('');
  const { convs, erreur, charger, nomConv, autreDe, direct, ecrireA } = chat;
  const liste = (convs || []).filter((c) => !filtre || sansAccent(nomConv(c)).includes(sansAccent(filtre)));
  const nomAgence = (id) => (agences || []).find((a) => a.id === id)?.nom;
  const collegues = (equipe || []).filter((p) => p.actif && p.id !== profil.id)
    .filter((p) => !filtre || sansAccent(nomComplet(p)).includes(sansAccent(filtre)))
    .sort((a, b) => (a.agence_id === profil.agence_id ? 0 : 1) - (b.agence_id === profil.agence_id ? 0 : 1) || nomComplet(a).localeCompare(nomComplet(b)));
  return (
    <div className="chat-liste">
      <div className="chat-recherche">
        <Search size={16} aria-hidden="true" />
        <input placeholder="Rechercher un nom" value={filtre} onChange={(e) => setFiltre(e.target.value)} aria-label="Rechercher une conversation ou un collègue" />
      </div>
      {erreur && <Erreur message={erreur} onReessayer={charger} />}
      {!convs && !erreur && <Chargement />}
      {convs && liste.length === 0 && !collegues.length && <p className="discret chat-vide">Aucune conversation.</p>}
      {liste.map((c) => (
        <button key={c.id} className={`chat-conv ${c.id === actif ? 'actif' : ''} ${c.non_lus > 0 ? 'non-lu' : ''}`} onClick={() => onOuvrir(c.id)}>
          <PastilleConv c={c} autre={autreDe(c)} />
          <span className="chat-conv-corps">
            <span className="chat-conv-ligne"><strong>{nomConv(c)}</strong>{c.dernier_texte && <time>{quand(c.dernier_le)}</time>}</span>
            <span className="chat-conv-ligne"><span className="chat-conv-apercu">{c.dernier_texte ? `${c.dernier_auteur === profil.id ? 'Vous' : prenomDe(parId[c.dernier_auteur])} : ${c.dernier_texte}` : 'Pas encore de message'}</span>{c.non_lus > 0 && <span className="chat-compteur">{c.non_lus}</span>}</span>
          </span>
        </button>
      ))}
      {collegues.length > 0 && <>
        <h3 className="chat-titre-equipe">Écrire à un collègue</h3>
        {collegues.map((p) => {
          const d = direct(p.id);
          return (
            <button key={p.id} className={`chat-conv chat-collegue ${d && d.id === actif ? 'actif' : ''}`} onClick={async () => { const id = await ecrireA(p); if (id) onOuvrir(id); }}>
              <Avatar p={p} taille={34} />
              <span className="chat-conv-corps">
                <span className="chat-conv-ligne"><strong>{nomComplet(p)}</strong>{d?.non_lus > 0 && <span className="chat-compteur">{d.non_lus}</span>}</span>
                <span className="chat-conv-apercu">{[ROLES[p.role], p.agence_id !== profil.agence_id && nomAgence(p.agence_id)].filter(Boolean).join(', ')}</span>
              </span>
            </button>
          );
        })}
      </>}
    </div>
  );
}

/** Une conversation : fil des messages + saisie. `entete` est rendu au-dessus du fil. */
export function FilConversation({ conv, chat, entete, autoFocus, onLienDossier }) {
  const { profil, parId } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const [messages, setMessages] = useState(null);
  const [dossiers, setDossiers] = useState({});
  const [texte, setTexte] = useState('');
  const [lien, setLien] = useState(null);
  const [choixDossier, setChoixDossier] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const saisie = useRef();
  const filRef = useRef();
  const id = conv.id;

  const charger = useCallback(async () => {
    const l = await q(supabase.from('chat_messages').select('id, conversation_id, auteur_id, texte, chantier_id, created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(500)).catch(() => null);
    if (!l) return;
    setMessages(l);
    const manquants = [...new Set(l.map((m) => m.chantier_id).filter(Boolean))];
    if (manquants.length) {
      const d = await q(supabase.from('chantiers').select('id, numero, intitule, clients(nom, prenom)').in('id', manquants)).catch(() => []);
      setDossiers((o) => ({ ...o, ...Object.fromEntries(d.map((x) => [x.id, x])) }));
    }
    await supabase.rpc('chat_marquer_lu', { p_conv: id });
    signalerChat();
  }, [id]);

  useEffect(() => {
    setMessages(null); setLien(null);
    charger();
    if (autoFocus) setTimeout(() => saisie.current?.focus(), 80);
    const ch = supabase.channel(`chat-fil-${id}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `conversation_id=eq.${id}` }, () => charger())
      .subscribe();
    const t = setInterval(charger, 20000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [id]); // eslint-disable-line
  useLayoutEffect(() => { const el = filRef.current; if (el) el.scrollTop = el.scrollHeight; }, [messages?.length, dossiers]);

  const envoyer = async (e) => {
    e?.preventDefault();
    const t = texte.trim();
    if (!t || envoi) return;
    setEnvoi(true);
    try {
      await q(supabase.from('chat_messages').insert({ conversation_id: id, auteur_id: profil.id, texte: t, chantier_id: lien?.id || null }));
      if (lien) setDossiers((o) => ({ ...o, [lien.id]: lien.d }));
      setTexte(''); setLien(null);
      await charger(); chat?.charger();
    } catch (err) { toast(err.message, 'erreur'); }
    finally { setEnvoi(false); saisie.current?.focus(); }
  };
  const supprimer = async (m) => {
    if (!(await confirmer('Supprimer ce message ?'))) return;
    try { await q(supabase.from('chat_messages').delete().eq('id', m.id)); charger(); chat?.charger(); } catch (err) { toast(err.message, 'erreur'); }
  };

  const jours = useMemo(() => {
    const r = [];
    for (const m of messages || []) {
      const j = isoJour(new Date(m.created_at));
      if (!r.length || r.at(-1).j !== j) r.push({ j, l: [] });
      r.at(-1).l.push(m);
    }
    return r;
  }, [messages]);
  const libJour = (j) => (j === isoJour() ? "Aujourd'hui" : j === isoJour(new Date(Date.now() - 86400000)) ? 'Hier' : dateFr(j));
  const nom = chat?.nomConv(conv) || '';
  const autre = chat?.autreDe(conv);

  return (
    <section className="chat-fil-zone">
      {entete}
      <div className="chat-fil" ref={filRef} aria-live="polite">
        {messages === null && <Chargement />}
        {messages?.length === 0 && <div className="chat-debut"><PastilleConv c={conv} autre={autre} taille={56} /><strong>{nom}</strong><span>Écrivez le premier message.</span></div>}
        {jours.map(({ j, l }) => (
          <div key={j} className="chat-jour">
            <div className="chat-sep"><span>{libJour(j)}</span></div>
            {l.map((m, i) => {
              const moi = m.auteur_id === profil.id;
              const suite = i > 0 && l[i - 1].auteur_id === m.auteur_id && new Date(m.created_at) - new Date(l[i - 1].created_at) < 300000;
              const fin = !(i < l.length - 1 && l[i + 1].auteur_id === m.auteur_id && new Date(l[i + 1].created_at) - new Date(m.created_at) < 300000);
              const d = m.chantier_id && dossiers[m.chantier_id];
              return (
                <div key={m.id} className={`chat-ligne ${moi ? 'moi' : ''} ${suite ? 'suite' : ''} ${fin ? 'fin' : ''}`}>
                  {!moi && <span className="chat-avatar">{fin && <Avatar p={parId[m.auteur_id]} taille={28} />}</span>}
                  <div className="chat-bulle-zone">
                    {!moi && !suite && conv.type !== 'direct' && <span className="chat-auteur">{nomDe(parId[m.auteur_id])}</span>}
                    <div className="chat-bulle" title={heureFr(m.created_at)}>
                      <p>{m.texte}</p>
                      {m.chantier_id && <Link to={`/chantiers/${m.chantier_id}`} className="chat-dossier" onClick={() => onLienDossier?.()}><FolderOpen size={13} /> {d ? `${[d.clients?.prenom, d.clients?.nom].filter(Boolean).join(' ') || d.intitule}${d.numero ? `, ${d.numero}` : ''}` : 'Voir le dossier'}</Link>}
                    </div>
                    {fin && <span className="chat-heure">{heureFr(m.created_at)}{moi && <button className="chat-suppr" onClick={() => supprimer(m)} title="Supprimer" aria-label="Supprimer le message"><Trash2 size={12} /></button>}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {lien && <div className="chat-lien"><FolderOpen size={14} /> <span>Dossier joint : <strong>{lien.libelle}</strong></span> <button className="icone-btn" onClick={() => setLien(null)} aria-label="Retirer le dossier"><X size={14} /></button></div>}
      <form onSubmit={envoyer} className="chat-saisie">
        <button type="button" className="icone-btn" title="Joindre un dossier client" aria-label="Joindre un dossier client" onClick={() => setChoixDossier(true)}><FolderOpen size={19} /></button>
        <textarea ref={saisie} data-sans-dictee rows={1} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Aa" aria-label="Message" autoComplete="off"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); envoyer(); } }} />
        <Dictee valeur={texte} onChange={setTexte} />
        <button type="submit" className="chat-envoyer" disabled={!texte.trim() || envoi} aria-label="Envoyer"><Send size={17} /></button>
      </form>
      {choixDossier && <Modal titre="Joindre un dossier client" onClose={() => setChoixDossier(false)} petit>
        <ChoixDossier onChoisi={(x) => { setLien(x); setChoixDossier(false); saisie.current?.focus(); }} />
      </Modal>}
    </section>
  );
}

/** Titre d'une conversation (nom + qui en fait partie) */
function TitreConv({ conv, chat }) {
  const { profil, parId } = useAuth();
  const autre = chat.autreDe(conv);
  const sous = conv.type === 'equipe' ? 'Toute l’équipe de l’agence' : conv.type === 'groupe' ? (conv.membres || []).map((x) => (x === profil.id ? 'vous' : prenomDe(parId[x]))).join(', ') : ROLES[autre?.role] || '';
  return <div className="chat-fil-titre"><strong>{chat.nomConv(conv)}</strong>{sous && <span>{sous}</span>}</div>;
}

/** Actions d'un groupe : ajouter des personnes, quitter */
export function useActionsGroupe(chat) {
  const toast = useToast();
  const confirmer = useConfirm();
  const [ajout, setAjout] = useState(null);
  const quitter = async (conv, apres) => {
    if (!(await confirmer(`Quitter le groupe « ${chat.nomConv(conv)} » ?`))) return;
    try { await q(supabase.rpc('chat_quitter', { p_conv: conv.id })); apres?.(); chat.charger(); } catch (err) { toast(err.message, 'erreur'); }
  };
  const modale = ajout && <Modal titre="Ajouter au groupe" onClose={() => setAjout(null)} petit>
    <ChoixPersonnes exclus={ajout.membres} libelle="Ajouter" onValider={async (ids) => {
      try { await q(supabase.rpc('chat_ajouter', { p_conv: ajout.id, p_membres: ids })); setAjout(null); chat.charger(); } catch (err) { toast(err.message, 'erreur'); }
    }} />
  </Modal>;
  return { ajouter: setAjout, quitter, modale };
}

/* ===================== Messagerie flottante (façon Messenger) ===================== */
const MAX_FENETRES = 3;
export function Messagerie({ nbNonLus }) {
  const chat = useConversations('dock');
  const groupe = useActionsGroupe(chat);
  const [liste, setListe] = useState(false);
  const [fenetres, setFenetres] = useState(() => { try { return JSON.parse(sessionStorage.getItem('lms-chat-fenetres') || '[]'); } catch { return []; } }); // [{ id, reduite }]
  const [nouveau, setNouveau] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  useEffect(() => { const m = window.matchMedia('(max-width: 600px)'); const f = () => setMobile(m.matches); m.addEventListener?.('change', f); return () => m.removeEventListener?.('change', f); }, []);
  useEffect(() => { try { sessionStorage.setItem('lms-chat-fenetres', JSON.stringify(fenetres)); } catch { /* */ } }, [fenetres]);
  useEffect(() => { const f = (e) => { if (e.key === 'Escape') setListe(false); }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);

  const ouvrir = (id) => {
    setListe(false);
    setFenetres((fs) => [{ id, reduite: false }, ...fs.filter((f) => f.id !== id)].slice(0, 8));
  };
  const fermer = (id) => setFenetres((fs) => fs.filter((f) => f.id !== id));
  const reduire = (id) => setFenetres((fs) => fs.map((f) => (f.id === id ? { ...f, reduite: true } : f)));
  const convDe = (id) => chat.convs?.find((c) => c.id === id);
  const connues = fenetres.filter((f) => convDe(f.id));
  const ouvertes = connues.filter((f) => !f.reduite).slice(0, mobile ? 1 : MAX_FENETRES);
  const tetes = connues.filter((f) => !ouvertes.includes(f));
  const total = nbNonLus ?? chat.totalNonLus;

  return (
    <div className={`messenger ${mobile && ouvertes.length ? 'plein' : ''}`}>
      {/* Têtes de discussion réduites, empilées au-dessus de la bulle */}
      {!(mobile && ouvertes.length) && <div className="messenger-tetes">
        {tetes.map((f) => {
          const c = convDe(f.id);
          return (
            <div key={f.id} className="messenger-tete">
              <button className="messenger-tete-btn" onClick={() => ouvrir(f.id)} title={chat.nomConv(c)} aria-label={`Ouvrir la conversation ${chat.nomConv(c)}`}>
                <PastilleConv c={c} autre={chat.autreDe(c)} taille={48} />
                {c.non_lus > 0 && <span className="pastille">{c.non_lus}</span>}
              </button>
              <button className="messenger-tete-fermer" onClick={() => fermer(f.id)} aria-label={`Fermer ${chat.nomConv(c)}`}><X size={12} /></button>
            </div>
          );
        })}
      </div>}

      {/* Téléphone : bulles de discussion en haut, comme les « chat heads » de Messenger */
      mobile && ouvertes.length > 0 && <>
        <div className="messenger-voile" onClick={() => reduire(ouvertes[0].id)} aria-hidden="true" />
        <div className="messenger-rangee">
          {connues.map((f) => {
            const c = convDe(f.id);
            const actif = ouvertes[0]?.id === f.id;
            return (
              <button key={f.id} className={`messenger-tete-btn ${actif ? 'actif' : ''}`} onClick={() => (actif ? reduire(f.id) : ouvrir(f.id))} aria-label={actif ? `Réduire ${chat.nomConv(c)}` : `Ouvrir ${chat.nomConv(c)}`}>
                <PastilleConv c={c} autre={chat.autreDe(c)} taille={46} />
                {!actif && c.non_lus > 0 && <span className="pastille">{c.non_lus}</span>}
              </button>
            );
          })}
          <button className="messenger-tete-btn messenger-rangee-liste" onClick={() => { reduire(ouvertes[0].id); setListe(true); }} aria-label="Toutes les conversations"><span className="chat-pastille" style={{ width: 46, height: 46 }}><MessagesSquare size={20} /></span>{total > 0 && <span className="pastille">{total}</span>}</button>
          <button className="messenger-rangee-reduire" onClick={() => reduire(ouvertes[0].id)} aria-label="Réduire la discussion"><ChevronDown size={22} /></button>
        </div>
      </>}
      {/* Fenêtres de discussion ancrées en bas, comme sur Messenger */}
      <div className="messenger-fenetres">
        {ouvertes.map((f) => {
          const c = convDe(f.id);
          return (
            <div key={f.id} className="messenger-fenetre" role="dialog" aria-label={`Conversation ${chat.nomConv(c)}`}>
              <FilConversation conv={c} chat={chat} autoFocus onLienDossier={() => mobile && reduire(f.id)} entete={
                <header className="messenger-fenetre-tete">
                  <button className="messenger-fenetre-titre" onClick={() => reduire(f.id)} title="Réduire">
                    <PastilleConv c={c} autre={chat.autreDe(c)} taille={32} />
                    <TitreConv conv={c} chat={chat} />
                  </button>
                  {c.type === 'groupe' && <button className="icone-btn" onClick={() => groupe.ajouter(c)} title="Ajouter des personnes" aria-label="Ajouter des personnes"><UserPlus size={17} /></button>}
                  {!mobile && <button className="icone-btn" onClick={() => reduire(f.id)} title="Réduire" aria-label="Réduire"><Minus size={18} /></button>}
                  <button className="icone-btn" onClick={() => fermer(f.id)} title="Fermer" aria-label="Fermer la conversation"><X size={18} /></button>
                </header>
              } />
            </div>
          );
        })}
      </div>

      {/* Liste des conversations, ouverte par la bulle */}
      {liste && (
        <div className="messenger-liste" role="dialog" aria-label="Messages de l'équipe">
          <header className="messenger-liste-tete">
            <h2>Messages</h2>
            <button className="icone-btn" onClick={() => setNouveau(true)} title="Nouvelle conversation" aria-label="Nouvelle conversation"><SquarePen size={18} /></button>
            <Link to="/chat" className="icone-btn" onClick={() => setListe(false)} title="Ouvrir la page Messages" aria-label="Ouvrir la page Messages"><MessagesSquare size={18} /></Link>
            <button className="icone-btn" onClick={() => setListe(false)} title="Fermer" aria-label="Fermer"><X size={19} /></button>
          </header>
          <ListeConversations chat={chat} onOuvrir={ouvrir} />
        </div>
      )}

      {!(mobile && ouvertes.length) && (
        <button className={`chat-flottant ${liste ? 'ouvert' : ''}`} onClick={() => setListe((x) => !x)} aria-expanded={liste}
          title={liste ? 'Fermer' : 'Messages de l’équipe'} aria-label={liste ? 'Fermer les messages' : `Messages de l’équipe${total ? ` (${total} non lus)` : ''}`}>
          {liste ? <X size={24} /> : <MessagesSquare size={24} />}{!liste && total > 0 && <span className="pastille">{total}</span>}
        </button>
      )}

      {nouveau && <Modal titre="Nouvelle conversation" onClose={() => setNouveau(false)} petit>
        <NouvelleConversation onFini={async (id) => { setNouveau(false); if (id) { await chat.charger(); ouvrir(id); } }} />
      </Modal>}
      {groupe.modale}
    </div>
  );
}

/* ===================== Page « Messages » ===================== */
export default function Chat() {
  const chat = useConversations('page');
  const groupe = useActionsGroupe(chat);
  const [actif, setActif] = useState(null);
  const [nouveau, setNouveau] = useState(false);
  const [params, setParams] = useSearchParams();
  // Ouverture depuis une notification : /chat?c=<conversation>
  useEffect(() => { const c = params.get('c'); if (c) { setActif(c); setParams({}, { replace: true }); } }, [params]); // eslint-disable-line
  useEffect(() => { if (!actif && chat.convs?.length && window.innerWidth > 900) setActif(chat.convs[0].id); }, [chat.convs, actif]);
  const conv = chat.convs?.find((c) => c.id === actif) || null;
  return (
    <div>
      <EnTete titre="Messages" sousTitre={chat.totalNonLus ? `${chat.totalNonLus} message${chat.totalNonLus > 1 ? 's' : ''} non lu${chat.totalNonLus > 1 ? 's' : ''}` : 'Le canal de l’agence, vos groupes et vos messages directs.'} compact>
        <Bouton icone={SquarePen} onClick={() => setNouveau(true)}>Nouvelle conversation</Bouton>
      </EnTete>
      <div className={`chat-page ${conv ? 'ouverte' : ''}`}>
        <aside className="chat-page-liste"><ListeConversations chat={chat} actif={actif} onOuvrir={setActif} /></aside>
        <div className="chat-page-fil">
          {conv ? <FilConversation key={conv.id} conv={conv} chat={chat} autoFocus entete={
            <header className="chat-fil-tete">
              <button className="icone-btn chat-retour" onClick={() => setActif(null)} aria-label="Retour aux conversations"><ArrowLeft size={18} /></button>
              <PastilleConv c={conv} autre={chat.autreDe(conv)} taille={38} />
              <TitreConv conv={conv} chat={chat} />
              {conv.type === 'groupe' && <div className="chat-fil-actions">
                <button className="icone-btn" onClick={() => groupe.ajouter(conv)} title="Ajouter des personnes" aria-label="Ajouter des personnes"><UserPlus size={18} /></button>
                <button className="icone-btn" onClick={() => groupe.quitter(conv, () => setActif(null))} title="Quitter le groupe" aria-label="Quitter le groupe"><LogOut size={18} /></button>
              </div>}
            </header>
          } /> : <div className="chat-debut chat-debut-page"><MessagesSquare size={34} /><strong>Choisissez une conversation</strong><span>ou écrivez à un collègue dans la liste.</span></div>}
        </div>
      </div>
      {nouveau && <Modal titre="Nouvelle conversation" onClose={() => setNouveau(false)} petit>
        <NouvelleConversation onFini={async (id) => { setNouveau(false); if (id) { await chat.charger(); setActif(id); } }} />
      </Modal>}
      {groupe.modale}
    </div>
  );
}

function ChoixDossier({ onChoisi }) {
  const chantiers = useChantiers();
  const [id, setId] = useState('');
  const c = chantiers.find((x) => x.id === id);
  return (
    <div className="pile">
      <Champ label="Dossier"><ChoixChantier id="chat-dossier" value={id} onChange={setId} chantiers={chantiers} vide="— Choisir un dossier —" /></Champ>
      <Bouton disabled={!c} onClick={() => onChoisi({ id: c.id, libelle: c.libelle, d: { id: c.id, numero: c.numero, intitule: c.libelle } })}>Joindre ce dossier</Bouton>
    </div>
  );
}

function ChoixPersonnes({ exclus = [], libelle, onValider, multiple = true }) {
  const { profil, equipe } = useAuth();
  const [choix, setChoix] = useState([]);
  const [t, setT] = useState('');
  const gens = equipe.filter((p) => p.actif && p.id !== profil.id && !exclus.includes(p.id))
    .filter((p) => !t || sansAccent(nomComplet(p)).includes(sansAccent(t)))
    .sort((a, b) => nomComplet(a).localeCompare(nomComplet(b)));
  const basculer = (id) => setChoix((c) => (multiple ? (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]) : [id]));
  return (
    <div className="pile">
      <input type="search" placeholder="Rechercher un collègue" value={t} onChange={(e) => setT(e.target.value)} aria-label="Rechercher un collègue" />
      <div className="chat-personnes">
        {gens.length === 0 && <p className="discret">Personne à ajouter.</p>}
        {gens.map((p) => (
          <label key={p.id} className={`chat-personne ${choix.includes(p.id) ? 'choisi' : ''}`}>
            <input type={multiple ? 'checkbox' : 'radio'} name="chat-personne" checked={choix.includes(p.id)} onChange={() => basculer(p.id)} />
            <Avatar p={p} taille={26} /> <span>{nomComplet(p)}</span>
          </label>
        ))}
      </div>
      <Bouton disabled={!choix.length} onClick={() => onValider(choix)}>{libelle}</Bouton>
    </div>
  );
}

function NouvelleConversation({ onFini }) {
  const toast = useToast();
  const [type, setType] = useState('groupe');
  const [titre, setTitre] = useState('');
  const creer = async (ids) => {
    try { onFini(await q(supabase.rpc('chat_creer', { p_type: type, p_titre: type === 'groupe' ? titre : null, p_membres: ids }))); }
    catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <div className="pile">
      <div className="segments" role="group" aria-label="Type de conversation">
        <button type="button" className={`seg ${type === 'groupe' ? 'choisi' : ''}`} onClick={() => setType('groupe')}>Groupe</button>
        <button type="button" className={`seg ${type === 'direct' ? 'choisi' : ''}`} onClick={() => setType('direct')}>Message direct</button>
      </div>
      {type === 'groupe' && <Champ label="Nom du groupe"><input id="chat-titre" value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. Équipe pose, Chantier Dupont" /></Champ>}
      <ChoixPersonnes key={type} multiple={type === 'groupe'} libelle={type === 'groupe' ? 'Créer le groupe' : 'Écrire'} onValider={creer} />
    </div>
  );
}
