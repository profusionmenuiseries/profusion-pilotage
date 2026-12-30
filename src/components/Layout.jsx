import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, Gauge, ListChecks, CalendarDays, Wrench, Clock, Users, HardHat, TrendingUp, Target, Settings,
  Bell, Plus, LogOut, Menu, X, Sun, ClipboardPlus, UserPlus, CalendarPlus, Timer, AlertOctagon, Truck, Wallet, FileText, Inbox, MessageSquare, Kanban, LineChart,
  ChevronDown, PanelLeftClose, PanelLeftOpen, Search, FolderPlus, FileDown, BarChart3, Sparkles, List, Map as IconeCarte, MessagesSquare, FolderOpen, Boxes,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { MARQUE, nomEntreprise, logoEntreprise, estProfusion } from '../lib/marque.js';
import { supabase } from '../lib/supabase.js';
import { ROLES } from '../lib/constantes.js';
import { Avatar, Modal, Champ, Bouton, useToast, MotDePasse } from './ui.jsx';
import { traduireErreur } from '../lib/supabase.js';
import { useActions } from './Actions.jsx';
import { interpreter } from '../lib/assistant.js';
import BandeauPush from './BandeauPush.jsx';
import BandeauHorsLigne from './BandeauHorsLigne.jsx';
import InstallerAppli from './InstallerAppli.jsx';
import BoutonAnnuler from './Annuler.jsx';
import { Messagerie } from '../pages/Chat.jsx';

/**
 * Menu par métier : chacun ne voit que ce dont il se sert chaque jour.
 * Poseur : ses chantiers du jour et son planning. Commercial : ses devis et le suivi de ses chantiers.
 * Bureau (assistante, directeur) : tout l'opérationnel. Gérant : en plus, les chiffres.
 */
export function menu(a) {
  if (a.estTerrain) {
    const principal = [['/', 'Mes chantiers', HardHat], ['/planning', 'Planning', CalendarDays], ['/sav', 'SAV', Wrench], ['/chat', 'Messages', MessagesSquare], ['/stock', 'Stock', Boxes]];
    return { principal, plus: [], groupes: [['', principal]] };
  }
  if (a.role === 'commercial') {
    const principal = [['/', 'Aujourd’hui', Sun], ['/suivi', 'Mes dossiers', Kanban], ['/clients', 'Clients', Users], ['/planning', 'Planning', CalendarDays]];
    const plus = [['/demandes', 'Demandes', Inbox], ['/chat', 'Messages', MessagesSquare], ['/import-devis', 'Déposer un devis', FileDown], ['/carte', 'Carte', IconeCarte]];
    return { principal, plus, groupes: [['', [principal[0]]], ['Commercial', [['/demandes', 'Demandes', Inbox], principal[2], ['/carte', 'Carte', IconeCarte], ['/import-devis', 'Déposer un devis', FileDown]]], ['Opérations', [principal[1], principal[3]]], ['Équipe', [['/chat', 'Messages', MessagesSquare]]]] };
  }
  const principal = [['/', 'Aujourd’hui', Sun], ['/suivi', 'Dossiers', Kanban], ['/clients', 'Clients', Users], ['/planning', 'Planning', CalendarDays], ['/carte', 'Carte', IconeCarte], ['/sav', 'SAV', Wrench]];
  if (a.voitChiffres) principal.push(['/tableau-de-bord', 'Chiffres', BarChart3]);
  if (estProfusion && a.voitChiffres) principal.push(['/anomalies', 'Anomalies', AlertTriangle]);
  if (estProfusion && a.voitChiffres) principal.push(['/point-du-lundi', 'Point du lundi', Gauge]);
  const plus = [['/demandes', 'Demandes', Inbox], ['/chat', 'Messages', MessagesSquare], ['/stock', 'Stock du dépôt', Boxes], ['/import-devis', 'Déposer des devis', FileDown], ['/comptes-rendus', 'Rapports de chantier', FileText], ['/taches', 'Tâches', ListChecks], ['/chantiers', 'Liste des dossiers', List]];
  if (a.voitChiffres) plus.push(['/resultat', 'Rentabilité', LineChart], ['/rentabilite', 'Rentabilité des chantiers', TrendingUp], ['/commandes', 'Achats fournisseurs', Truck], ['/objectifs', 'Objectifs', Target], ['/tresorerie', 'Trésorerie', Wallet]);
  if (a.estReseau) plus.push(['/rapports', 'Rapport du réseau', FileText]);
  if (a.estDirection) plus.push(['/parametres', 'Paramètres', Settings]);
  // Menu organisé comme le process : vendre → réaliser → piloter (tout visible, rien de caché sous « Plus »)
  const t = Object.fromEntries([...principal, ...plus].map((x) => [x[0], x]));
  const g = (...chemins) => chemins.map((c) => t[c]).filter(Boolean);
  const groupes = [
    ['', g('/')],
    ['Commercial', g('/demandes', '/clients', '/carte', '/import-devis')],
    ['Chantiers', g('/suivi', '/planning', '/sav', '/comptes-rendus', '/stock', '/commandes')],
    ['Pilotage', g('/tableau-de-bord', '/tresorerie', '/resultat', '/rentabilite', '/objectifs', '/rapports')],
    ['Équipe', g('/chat', '/taches', '/parametres')],
  ].filter(([, l]) => l.length);
  return { principal, plus, groupes };
}

// Préférence d'affichage du menu, propre à l'appareil (aucune donnée personnelle)
const lirePref = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
const garderPref = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

export default function Layout({ children }) {
  const auth = useAuth();
  const { profil } = auth;
  const { principal, plus, groupes } = menu(auth);
  const [tiroir, setTiroir] = useState(false);
  // Sans choix enregistré : menu ouvert sur grand écran, replié sur petit portable
  const [replie, setReplie] = useState(() => lirePref('menu-replie', window.innerWidth < 1280));
  const [sectionsPliees, setSectionsPliees] = useState(() => lirePref('menu-sections-pliees', []));
  const basculerMenu = () => setReplie((x) => { garderPref('menu-replie', !x); return !x; });
  const basculerSection = (titre) => setSectionsPliees((l) => { const n = l.includes(titre) ? l.filter((x) => x !== titre) : [...l, titre]; garderPref('menu-sections-pliees', n); return n; });
  const [nouveau, setNouveau] = useState(false);
  const [nbNotif, setNbNotif] = useState(0);
  const [nbChat, setNbChat] = useState(0);
  const [compte, setCompte] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const actions = useActions();
  // Une fiche dossier (/chantiers/…) appartient à « Dossiers » pour les bureaux
  const dansDossiers = !auth.estTerrain && loc.pathname.startsWith('/chantiers/');

  useEffect(() => { setTiroir(false); setNouveau(false); }, [loc.pathname]);
  // Menu plus haut que l'écran : la rubrique en cours reste visible
  useEffect(() => { document.querySelector('.barre-laterale .nav a.actif')?.scrollIntoView({ block: 'nearest' }); }, [loc.pathname, replie]);

  useEffect(() => {
    if (!profil) return;
    const compter = () => supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', profil.id).eq('lu', false).then(({ count }) => setNbNotif(count || 0));
    compter();
    const ch = supabase.channel('notifs-' + profil.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${profil.id}` }, compter)
      .subscribe();
    const t = setInterval(compter, 60000);
    window.addEventListener('lms:notifs', compter);
    return () => { supabase.removeChannel(ch); clearInterval(t); window.removeEventListener('lms:notifs', compter); };
  }, [profil]);

  // Messages du chat interne non lus
  useEffect(() => {
    if (!profil) return;
    const compter = () => supabase.rpc('chat_non_lus').then(({ data }) => setNbChat(Number(data) || 0));
    compter();
    const ch = supabase.channel('chat-badge-' + profil.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, compter)
      .subscribe();
    const t = setInterval(compter, 60000);
    window.addEventListener('lms:chat', compter);
    return () => { supabase.removeChannel(ch); clearInterval(t); window.removeEventListener('lms:chat', compter); };
  }, [profil]);

  const rapides = [
    !auth.estTerrain && ['Déposer un devis ProDevis (PDF)', FileDown, () => nav('/import-devis')],
    auth.peutCreerClient && ['Nouveau client', UserPlus, () => actions.ouvrir('client')],
    !auth.estTerrain && ['Nouveau dossier sans devis', FolderPlus, () => actions.ouvrir('dossier')],
    !auth.estTerrain && ['Programmer un rendez-vous', CalendarPlus, () => actions.ouvrir('evenement')],
    ['Déclarer un SAV', Wrench, () => actions.ouvrir('sav')],
    auth.voitTout && ['Créer une tâche', ClipboardPlus, () => actions.ouvrir('tache')],
].filter(Boolean);

  const lien = ([to, l, I]) => (
    <NavLink key={to} to={to} end={to === '/' || (to === '/chantiers' && dansDossiers)} title={l} className={({ isActive }) => ((isActive && !(to === '/chantiers' && dansDossiers)) || (to === '/suivi' && dansDossiers) ? 'actif' : '')}><I size={19} strokeWidth={1.8} /> <span>{l}</span>{to === '/chat' && nbChat > 0 && <span className="nav-nb" aria-label={`${nbChat} non lus`}>{nbChat > 99 ? '99+' : nbChat}</span>}</NavLink>
  );
  const onglet = ([to, l]) => (
    <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive || (to === '/suivi' && dansDossiers) ? 'actif' : '')}>{l}</NavLink>
  );
  const nomAgence = auth.agenceActive ? auth.nomAgence?.(auth.agenceActive) : auth.multiAgences ? 'Toutes les agences' : auth.nomAgence?.(profil?.agence_id);
  const bas = principal.slice(0, 4);

  return (
    <div className={`appli ${replie ? 'menu-replie' : ''}`}>
      <aside className={`barre-laterale ${tiroir ? 'ouverte' : ''} ${replie && !tiroir ? 'replie' : ''}`}>
        <div className="barre-tete">
          <span className="marque-icone" aria-hidden="true"><img src={MARQUE.icone} alt="" /></span>
          <div className="marque">
            <img src={logoEntreprise(auth.identite)} alt={nomEntreprise(auth.identite)} className="marque-logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          </div>
          <button className="menu-bascule" onClick={basculerMenu} aria-expanded={!replie} aria-label={replie ? 'Ouvrir le menu' : 'Replier le menu'} title={replie ? 'Ouvrir le menu' : 'Replier le menu'}>{replie ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button>
          <button className="icone-btn fermer-tiroir" onClick={() => setTiroir(false)} aria-label="Fermer le menu"><X /></button>
        </div>
        <nav className="nav" aria-label="Menu principal">
          {groupes.map(([titre, liens]) => (
            <div key={titre || 'accueil'} className={`nav-bloc ${titre && sectionsPliees.includes(titre) ? 'plie' : ''}`}>
              {titre && <button type="button" className="nav-groupe" aria-expanded={!sectionsPliees.includes(titre)} onClick={() => basculerSection(titre)}>{titre}<ChevronDown size={15} aria-hidden="true" /></button>}
              {liens.map(lien)}
            </div>
          ))}
        </nav>
        {auth.multiAgences && (
          <div className="choix-agence">
            <label htmlFor="agence-active">Agence</label>
            <select id="agence-active" value={auth.agenceActive} onChange={(e) => auth.setAgenceActive(e.target.value)}>
              <option value="">Toutes les agences</option>
              {auth.agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            </select>
          </div>
        )}
        <div className="barre-pied">
          <div className="moi">
            <Avatar p={profil} taille={34} />
            <button className="moi-infos" onClick={() => setCompte(true)} title="Mon compte"><strong>{profil?.prenom} {profil?.nom}</strong><span>{ROLES[profil?.role]}</span></button>
            <button className="icone-btn" onClick={auth.deconnexion} title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={18} /></button>
          </div>
        </div>
      </aside>
      {tiroir && <div className="voile" onClick={() => setTiroir(false)} />}

      <div className="principal">
        <header className="barre-haut">
          <button className="icone-btn burger" onClick={() => setTiroir(true)} aria-label="Ouvrir le menu"><Menu /></button>
          {auth.identite?.logo_url && (
            <img src={auth.identite.logo_url} alt={nomEntreprise(auth.identite)} className="haut-logo" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          )}
          <div className="haut-marque">
            <strong>{MARQUE.appli}</strong>
            {auth.multiAgences ? (
              <select className="haut-agence" value={auth.agenceActive} onChange={(e) => auth.setAgenceActive(e.target.value)} aria-label="Agence">
                <option value="">Toutes les agences</option>
                {auth.agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
              </select>
            ) : nomAgence && <span>{nomAgence}</span>}
          </div>
          <nav className="onglets-haut" aria-label="Pages principales">{principal.map(onglet)}</nav>
          <RechercheGlobale commandes={[
            ...rapides.map(([l, I, f]) => ({ cle: 'a' + l, groupe: 'Actions', titre: l, icone: I, faire: f })),
            ...[...principal, ...plus].map(([to, l, I]) => ({ cle: 'p' + to, groupe: 'Aller à', titre: l, icone: I, lien: to })),
            { cle: 'pnotif', groupe: 'Aller à', titre: 'Notifications', icone: Bell, lien: '/notifications' },
          ]} />
          <div className="barre-haut-actions">
            <div className="nouveau-zone">
              <Bouton variante="soleil" icone={Plus} onClick={() => setNouveau((x) => !x)} aria-expanded={nouveau} className="btn-nouveau">Nouveau</Bouton>
              {nouveau && (
                <>
                  <div className="voile-transparent" onClick={() => setNouveau(false)} />
                  <div className="menu-deroulant" role="menu">
                    {rapides.map(([l, I, f]) => <button key={l} role="menuitem" onClick={() => { setNouveau(false); f(); }}><I size={18} /> {l}</button>)}
                  </div>
                </>
              )}
            </div>
            <BoutonAnnuler />
            <NavLink to="/notifications" className="icone-btn cloche" aria-label={`Notifications${nbNotif ? ` (${nbNotif} non lues)` : ''}`}><Bell size={20} />{nbNotif > 0 && <span className="pastille">{nbNotif}</span>}</NavLink>
            {auth.estDirection && <NavLink to="/parametres" className="icone-btn haut-seul-bureau" title="Paramètres : accès, équipe, sociétés" aria-label="Paramètres"><Settings size={19} /></NavLink>}
            <button className="haut-avatar" onClick={() => setCompte(true)} title={`${profil?.prenom || ''} ${profil?.nom || ''} — mon compte`} aria-label="Mon compte"><Avatar p={profil} taille={34} /></button>
            <button className="icone-btn haut-seul-bureau" onClick={auth.deconnexion} title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={18} /></button>
          </div>
        </header>
        <main className="contenu"><BandeauHorsLigne /><InstallerAppli />{loc.pathname === '/' && <BandeauPush />}{children}</main>
      </div>

      <nav className="nav-bas" aria-label="Navigation rapide">
        {bas.map(([to, l, I]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'actif' : '')}><I size={21} /><span>{l}</span></NavLink>
        ))}
        <button onClick={() => setTiroir(true)}><Menu size={21} /><span>Plus</span></button>
      </nav>

      {!loc.pathname.startsWith('/chat') && <Messagerie nbNonLus={nbChat} />}
      {compte && <Modal titre="Mon compte" onClose={() => setCompte(false)} petit><MonCompte onFini={() => setCompte(false)} /></Modal>}
    </div>
  );
}

/** Barre de commande (Ctrl+K) : chercher un dossier ou un client, aller à une page, lancer une action — au même endroit */
const sansAccent = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function RechercheGlobale({ commandes = [] }) {
  const nav = useNavigate();
  const actionsLms = useActions();
  const [t, setT] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const [trouves, setTrouves] = useState([]);
  const [cherche, setCherche] = useState(false);
  const [actif, setActif] = useState(0);
  const zone = useRef(null);
  const mac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
  useEffect(() => {
    const mot = t.trim().replace(/[,()%]/g, ' ');
    if (mot.length < 2) { setTrouves([]); return undefined; }
    setCherche(true);
    const id = setTimeout(async () => {
      const m = `%${mot}%`;
      const [cl, ch] = await Promise.all([
        supabase.from('clients').select('id, nom, prenom, societe, ville, telephone').or(`nom.ilike.${m},prenom.ilike.${m},societe.ilike.${m},telephone.ilike.${m},email.ilike.${m},ville.ilike.${m}`).limit(6),
        supabase.from('chantiers').select('id, numero, intitule, ville, ref_externe, etape, clients(nom, prenom)').or(`numero.ilike.${m},intitule.ilike.${m},ref_externe.ilike.${m},ville.ilike.${m}`).limit(6),
      ]);
      const ids = (cl.data || []).map((c) => c.id);
      const parClient = ids.length ? (await supabase.from('chantiers').select('id, numero, intitule, ville, ref_externe, etape, clients(nom, prenom)').in('client_id', ids).order('created_at', { ascending: false }).limit(6)).data || [] : [];
      const vus = new Set();
      const dossiers = [...(ch.data || []), ...parClient].filter((x) => (vus.has(x.id) ? false : vus.add(x.id))).slice(0, 7);
      setTrouves([
        ...dossiers.map((d) => ({ cle: 'd' + d.id, lien: `/chantiers/${d.id}`, titre: [d.clients?.prenom, d.clients?.nom].filter(Boolean).join(' ') || d.intitule, detail: `${d.intitule || ''}${d.ville ? `, ${d.ville}` : ''}`, type: 'Dossier', icone: FolderOpen })),
        ...(cl.data || []).map((c) => ({ cle: 'c' + c.id, lien: `/clients/${c.id}`, titre: [c.prenom, c.nom].filter(Boolean).join(' ') || c.societe, detail: [c.ville, c.telephone].filter(Boolean).join(', '), type: 'Client', icone: Users })),
      ]);
      setCherche(false);
    }, 200);
    return () => clearTimeout(id);
  }, [t]);
  // Commandes et pages filtrées par le texte tapé
  const mots = sansAccent(t).split(/\s+/).filter(Boolean);
  const correspond = (c) => mots.every((m) => sansAccent(`${c.titre} ${c.mots || ''}`).includes(m));
  const actions = commandes.filter((c) => c.groupe === 'Actions' && (!mots.length || correspond(c))).slice(0, mots.length ? 4 : 6);
  const pages = commandes.filter((c) => c.groupe === 'Aller à' && (!mots.length || correspond(c))).slice(0, mots.length ? 4 : 8);
  // Assistant : « métré chez Dupont mardi 10h à confirmer », « SAV Martin volet bloqué », « rappeler Lakal vendredi »…
  const consigne = interpreter(t);
  const assistant = consigne ? [{ cle: 'ia', titre: consigne.resume, detail: 'Le formulaire s’ouvre pré-rempli : vérifiez puis enregistrez', icone: Sparkles, faire: () => actionsLms.ouvrir(consigne.type === 'evenement' ? 'evenement' : consigne.type, consigne.defauts) }] : [];
  const groupes = [['Assistant', assistant], ['Dossiers et clients', trouves], ['Actions', actions], ['Aller à', pages]].filter(([, l]) => l.length);
  const plat = groupes.flatMap(([, l]) => l);
  useEffect(() => { setActif(0); }, [t, trouves.length]);
  useEffect(() => {
    const f = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); zone.current?.querySelector('input')?.focus(); setOuvert(true); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
  const aller = (r) => { setT(''); setOuvert(false); zone.current?.querySelector('input')?.blur(); if (r.faire) r.faire(); else nav(r.lien); };
  let n = -1;
  return (
    <div className={`recherche-globale ${ouvert ? 'ouverte' : ''}`} ref={zone}>
      <Search size={18} aria-hidden="true" />
      <input
        id="recherche-globale" type="search" placeholder="Rechercher, ou demandez : « métré chez Dupont mardi 10h »" autoComplete="off" value={t}
        onChange={(e) => { setT(e.target.value); setOuvert(true); }}
        onFocus={() => setOuvert(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { setOuvert(false); e.currentTarget.blur(); return; }
          if (!plat.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActif((a) => Math.min(a + 1, plat.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActif((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') { e.preventDefault(); aller(plat[actif]); }
        }}
        onBlur={() => setTimeout(() => setOuvert(false), 150)}
        aria-label="Rechercher un dossier, un client, une page ou une action" aria-expanded={ouvert} role="combobox" aria-controls="palette"
      />
      <kbd className="raccourci" aria-hidden="true">{mac ? '⌘' : 'Ctrl'} K</kbd>
      {ouvert && (
        <div className="recherche-resultats palette" id="palette" role="listbox">
          {groupes.length === 0 ? <p className="discret" style={{ margin: 0, padding: '12px 14px' }}>{cherche ? 'Recherche…' : `Aucun résultat pour « ${t} ».`}</p> : groupes.map(([g, l]) => (
            <div key={g} className="palette-groupe">
              <div className="palette-titre">{g}</div>
              {l.map((r) => {
                n += 1; const i = n; const I = r.icone;
                return (
                  <button key={r.cle} role="option" aria-selected={i === actif} className={i === actif ? 'actif' : ''} onMouseEnter={() => setActif(i)} onMouseDown={(e) => { e.preventDefault(); aller(r); }}>
                    <span className="palette-ico">{I && <I size={16} />}</span>
                    <span className="rr-corps"><strong>{r.titre}</strong>{r.detail && <small>{r.detail}</small>}</span>
                    {i === actif && <span className="palette-entree" aria-hidden="true">↵</span>}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="palette-pied"><span><kbd>↑</kbd><kbd>↓</kbd> choisir</span><span><kbd>↵</kbd> ouvrir</span><span><kbd>Échap</kbd> fermer</span></div>
        </div>
      )}
    </div>
  );
}

function MonCompte({ onFini }) {
  const toast = useToast();
  const [m, setM] = useState('');
  const valider = async (e) => {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: m });
    if (error) return toast(traduireErreur(error), 'erreur');
    toast('Mot de passe modifié'); onFini();
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Nouveau mot de passe" large aide="8 caractères minimum"><MotDePasse id="moi-mdp" autoComplete="new-password" minLength={8} value={m} onChange={(e) => setM(e.target.value)} required /></Champ>
      <div className="actions-bas"><Bouton type="submit">Changer mon mot de passe</Bouton></div>
    </form>
  );
}
