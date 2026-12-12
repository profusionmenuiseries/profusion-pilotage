// Messagerie client centralisée : toutes les conversations des espaces clients
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, MessageSquare, ExternalLink } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateHeureFr, nomComplet } from '../lib/format.js';
import { EnTete, Bouton, Badge, Chargement, Erreur, Vide, useToast } from '../components/ui.jsx';
import { signalerMaj } from '../components/Formulaires.jsx';

export default function Messagerie() {
  const { profil, parId } = useAuth();
  const toast = useToast();
  const [actif, setActif] = useState(null);
  const [texte, setTexte] = useState('');
  const [filtre, setFiltre] = useState('');
  const bas = useRef();
  const { data, erreur, chargement, recharger } = useDonnees(async () =>
    q(supabase.from('messages_client').select('id, chantier_id, de_client, auteur_id, texte, lu, created_at, chantiers(id, numero, intitule, clients(nom, prenom))').order('created_at', { ascending: true }).limit(3000)), []);
  useEffect(() => { const t = setInterval(recharger, 30000); return () => clearInterval(t); }, [recharger]);

  const conversations = useMemo(() => {
    const m = {};
    for (const x of data || []) {
      const c = (m[x.chantier_id] ||= { id: x.chantier_id, chantier: x.chantiers, messages: [], nonLus: 0 });
      c.messages.push(x);
      if (x.de_client && !x.lu) c.nonLus++;
    }
    return Object.values(m).sort((a, b) => b.messages.at(-1).created_at.localeCompare(a.messages.at(-1).created_at));
  }, [data]);
  const liste = conversations.filter((c) => !filtre || `${c.chantier?.numero} ${c.chantier?.intitule} ${c.chantier?.clients?.nom} ${c.chantier?.clients?.prenom}`.toLowerCase().includes(filtre.toLowerCase()));
  const conv = conversations.find((c) => c.id === actif) || null;

  useEffect(() => { if (!actif && conversations.length && window.innerWidth > 900) setActif(conversations[0].id); }, [conversations, actif]);
  useEffect(() => {
    if (!conv) return;
    bas.current?.scrollIntoView({ block: 'end' });
    const ids = conv.messages.filter((m) => m.de_client && !m.lu).map((m) => m.id);
    if (ids.length) supabase.from('messages_client').update({ lu: true }).in('id', ids).then(() => { signalerMaj(); recharger(); });
  }, [conv?.id, conv?.messages.length]); // eslint-disable-line

  const envoyer = async (e) => {
    e.preventDefault();
    if (!texte.trim() || !conv) return;
    try { await q(supabase.from('messages_client').insert({ chantier_id: conv.id, de_client: false, auteur_id: profil.id, texte: texte.trim() })); setTexte(''); recharger(); }
    catch (err) { toast(err.message, 'erreur'); }
  };
  const nomClient = (c) => [c?.clients?.prenom, c?.clients?.nom].filter(Boolean).join(' ') || 'Client';
  const totalNonLus = conversations.reduce((s, c) => s + c.nonLus, 0);

  return (
    <div>
      <EnTete titre="Messagerie clients" sousTitre={totalNonLus ? `${totalNonLus} message(s) non lu(s)` : 'Échanges avec vos clients depuis leur espace en ligne — ils sont prévenus par e-mail de chaque réponse.'} compact />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : conversations.length === 0 ? (
        <div className="carte"><Vide icone={MessageSquare} titre="Aucune conversation" texte="Envoyez un devis à un client depuis sa fiche chantier (carte « Client en ligne ») : ses messages arriveront ici." /></div>
      ) : (
        <div className={`messagerie ${conv ? 'ouverte' : ''}`}>
          <aside className="messagerie-liste carte">
            <input className="recherche" placeholder="Rechercher un client…" value={filtre} onChange={(e) => setFiltre(e.target.value)} id="msg-recherche" />
            {liste.map((c) => {
              const dernier = c.messages.at(-1);
              return (
                <button key={c.id} className={`conv ${c.id === actif ? 'actif' : ''}`} onClick={() => setActif(c.id)}>
                  <span className="conv-tete"><strong>{nomClient(c.chantier)}</strong>{c.nonLus > 0 && <Badge ton="rouge">{c.nonLus}</Badge>}</span>
                  <span className="discret">{c.chantier?.numero} · {c.chantier?.intitule}</span>
                  <span className="conv-apercu">{dernier.de_client ? '' : 'Vous : '}{dernier.texte}</span>
                </button>
              );
            })}
          </aside>
          {conv && (
            <section className="messagerie-fil carte">
              <div className="carte-tete">
                <div><button className="lien messagerie-retour" onClick={() => setActif(null)}>← Conversations</button><h2>{nomClient(conv.chantier)}</h2></div>
                <Link to={`/chantiers/${conv.id}`} className="btn btn-secondaire"><ExternalLink size={14} /> <span>{conv.chantier?.numero}</span></Link>
              </div>
              <div className="public-messages messagerie-bulles">
                {conv.messages.map((m) => (
                  <div key={m.id} className={`bulle ${m.de_client ? '' : 'moi'}`}><p>{m.texte}</p><span>{m.de_client ? nomClient(conv.chantier) : nomComplet(parId[m.auteur_id]) || 'Nous'} · {dateHeureFr(m.created_at)}</span></div>
                ))}
                <div ref={bas} />
              </div>
              <form onSubmit={envoyer} className="commentaire-form">
                <input id="msg-reponse" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Votre réponse…" autoComplete="off" />
                <Bouton type="submit" icone={Send}>Envoyer</Bouton>
              </form>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
