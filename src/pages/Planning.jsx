import { estProfusion } from '../lib/marque.js';
import { BandeMeteo } from '../components/Meteo.jsx';
import BoutonArrivee from '../components/BoutonArrivee.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, MapPin, Pencil, Trash2, CheckCircle2, Navigation, CalendarDays, SlidersHorizontal, Sparkles, Phone } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees, useMedia } from '../lib/hooks.js';
import { ajouterJours, debutSemaine, isoJour, heureFr, dateFr, jourLong, nomComplet, lienGps, lienWaze, dateHeureFr, semaineDe, versLocalInput } from '../lib/format.js';
import { CATEGORIES_EVT, aCommercial } from '../lib/constantes.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Avatar, useToast, useConfirm } from '../components/ui.jsx';
import { LienAgenda } from '../components/LienAgenda.jsx';
import { EvenementForm } from '../components/Formulaires.jsx';
import { PiecesJointes, Commentaires } from '../components/Partages.jsx';
import { useActions } from '../components/Actions.jsx';
import { CompteRenduForm } from './ComptesRendus.jsx';
import VuePlanner from './Planner.jsx';
import { memePersonne } from '../lib/propositionsPose.js';
import PropositionsPose from '../components/PropositionsPose.jsx';

const H_DEBUT = 6, H_FIN = 20, PX = 48;
/* Grille horaire façon Krafteo : 24 h, 60 px par heure, ouverte sur 7 h */
const KX = 60, K_OUVERTURE = 7;
const initiales = (n) => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const MODES = [['jour', 'Vue jour'], ['5jours', 'Vue 5 jours'], ['semaine', 'Vue semaine'], ['mois', 'Vue mois'], ['planner', 'Vue planification'], ['equipes', 'Vue équipes (heures)']];
const couleur = (c) => CATEGORIES_EVT[c]?.couleur || '#5B6470';

export default function Planning() {
  const { actifs, parId, voitTout, profil, parAgence, multiAgences, agences, agenceActive, setAgenceActive } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const actions = useActions();
  const mobile = useMedia('(max-width: 700px)');
  const [mode, setMode] = useState(() => { try { return localStorage.getItem('lms-planning-vue') || (mobile ? 'jour' : 'semaine'); } catch { return mobile ? 'jour' : 'semaine'; } });
  const choisirMode = (m) => { setMode(m); try { localStorage.setItem('lms-planning-vue', m); } catch { /* */ } };
  const [filtres, setFiltres] = useState(false);
  const [ref, setRef] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [cat, setCat] = useState('');
  const [qui, setQui] = useState('');
  const [ouvert, setOuvert] = useState(null);
  const [propositions, setPropositions] = useState(false);

  const plage = useMemo(() => {
    if (mode === 'charge') return [debutSemaine(new Date()), ajouterJours(debutSemaine(new Date()), 42)];
    if (mode === 'mois') { const d = debutSemaine(new Date(ref.getFullYear(), ref.getMonth(), 1)); return [d, ajouterJours(d, 42)]; }
    if (mode === 'semaine') { const d = debutSemaine(ref); return [d, ajouterJours(d, 7)]; }
    if (mode === '5jours') { const d = debutSemaine(ref); return [d, ajouterJours(d, 5)]; }
    if (mode === 'planner') { const d = debutSemaine(ref); return [d, ajouterJours(d, 7)]; }
    return [ref, ajouterJours(ref, 1)];
  }, [mode, ref]);

  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.from('evenements').select('*').lt('debut', plage[1].toISOString()).gt('fin', plage[0].toISOString()).order('debut')), [plage[0].getTime(), plage[1].getTime()]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const evts = parAgence(data || []).filter((e) => (!cat || e.categorie === cat) && (!qui || e.responsable_id === qui || e.equipe?.includes(qui) || (e.intervenants || []).some((n) => memePersonne(n, nomComplet(parId[qui])))));
  // Clic sur une case du jour : planifier directement ce jour-là (8 h – 17 h par défaut, à étendre sur plusieurs jours)
  const planifierLe = (d) => { const a = new Date(d); a.setHours(8, 0, 0, 0); const b = new Date(d); b.setHours(17, 0, 0, 0); actions.ouvrir('evenement', { debut: versLocalInput(a), fin: versLocalInput(b) }); };
  const decaler = (n) => setRef((r) => (mode === 'mois' ? new Date(r.getFullYear(), r.getMonth() + n, 1) : ajouterJours(r, ['semaine', '5jours', 'planner'].includes(mode) ? 7 * n : n)));
  const moisAn = (d) => { const t = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
  const titrePeriode = mode === 'mois' ? moisAn(ref) : ['semaine', '5jours', 'planner'].includes(mode) ? moisAn(plage[0]) : jourLong(ref);
  const [weekEnd, setWeekEnd] = useState(false);
  const semainePeriode = mode === 'mois' ? null : semaineDe(mode === 'jour' || mode === 'equipes' ? ref : plage[0]);
  const joursGrille = mode === 'jour' ? [ref] : ['semaine', '5jours'].includes(mode) ? Array.from({ length: mode === 'semaine' ? 7 : 5 }, (_, i) => ajouterJours(plage[0], i)) : null;
  const creerA = (d, minutes) => { const a = new Date(d); a.setHours(0, minutes, 0, 0); const b = new Date(a.getTime() + 3600000); actions.ouvrir('evenement', { debut: versLocalInput(a), fin: versLocalInput(b) }); };
  const nbFiltres = (cat ? 1 : 0) + (qui ? 1 : 0);

  /** Déplacement d'une intervention (glisser-déposer) avec contrôle des conflits */
  const deplacer = async (evt, nouveauDebut, deUtilisateur, versUtilisateur) => {
    if (!voitTout && evt.responsable_id !== profil.id) return toast('Seul le responsable du planning peut déplacer cette intervention.', 'erreur');
    const duree = new Date(evt.fin) - new Date(evt.debut);
    const debut = new Date(nouveauDebut), fin = new Date(debut.getTime() + duree);
    let responsable_id = evt.responsable_id, equipe = [...(evt.equipe || [])];
    if (versUtilisateur !== undefined && deUtilisateur !== versUtilisateur) {
      const vers = versUtilisateur || null;
      if (evt.responsable_id === deUtilisateur || (!evt.responsable_id && !deUtilisateur)) responsable_id = vers;
      else equipe = equipe.map((u) => (u === deUtilisateur ? vers : u)).filter(Boolean);
      equipe = equipe.filter((u) => u !== responsable_id);
    }
    const personnes = [responsable_id, ...equipe].filter(Boolean);
    const autres = await q(supabase.from('evenements').select('id, titre, debut, fin, responsable_id, equipe').neq('id', evt.id).neq('statut', 'annule').lt('debut', fin.toISOString()).gt('fin', debut.toISOString()));
    const conflits = autres.filter((a) => personnes.some((p) => a.responsable_id === p || a.equipe?.includes(p)));
    if (conflits.length && !(await confirmer(`Conflit d’horaires avec : ${conflits.map((c) => `${c.titre} (${heureFr(c.debut)}–${heureFr(c.fin)})`).join(', ')}. Déplacer quand même ?`, { libelle: 'Déplacer quand même' }))) return;
    if (estProfusion && evt.chantier_id && ['pose', 'livraison', 'finition'].includes(evt.categorie)) {
      const { data: ctl } = await supabase.rpc('controles_intervention', { p_chantier: evt.chantier_id, p_debut: debut.toISOString(), p_requis: evt.techniciens_requis || null, p_affectes: personnes.length + (evt.intervenants?.length || 0) });
      if (ctl?.length && !(await confirmer(`À vérifier avant de déplacer : ${ctl.map((x) => x.message).join(' · ')}. Déplacer quand même ?`, { libelle: 'Déplacer quand même' }))) return;
    }
    try {
      await q(supabase.from('evenements').update({ debut: debut.toISOString(), fin: fin.toISOString(), responsable_id, equipe }).eq('id', evt.id));
      toast(`Déplacé au ${dateFr(debut)} à ${heureFr(debut)}`); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };

  /** Changement de durée (étirer le bas d'une intervention) */
  const redimensionner = async (evt, nouvelleFin) => {
    if (!voitTout && evt.responsable_id !== profil.id) return toast('Seul le responsable du planning peut modifier cette intervention.', 'erreur');
    const fin = new Date(Math.max(new Date(evt.debut).getTime() + 15 * 60000, nouvelleFin.getTime()));
    try { await q(supabase.from('evenements').update({ fin: fin.toISOString() }).eq('id', evt.id)); toast(`Fin à ${heureFr(fin)}`); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };

  return (
    <div>
      <div className="kf-planning">
      <div className="kf-barre">
        <div className="kf-gauche">
          <button className="kf-creer" onClick={() => actions.ouvrir('evenement')}><Plus size={16} /> Créer</button>
          <button className="kf-btn" onClick={() => { const d = new Date(); d.setHours(0, 0, 0, 0); setRef(d); }}>Aujourd’hui</button>
          <label className="kf-btn kf-icone" title="Aller à une date"><CalendarDays size={16} /><input type="date" aria-label="Aller à une date" onChange={(e) => { if (e.target.value) { const d = new Date(e.target.value + 'T00:00'); setRef(d); } }} /></label>
          <button className="kf-fleche" onClick={() => decaler(-1)} aria-label="Précédent"><ChevronLeft size={18} /></button>
          <button className="kf-fleche" onClick={() => decaler(1)} aria-label="Suivant"><ChevronRight size={18} /></button>
          <h2 className="kf-periode">{titrePeriode}{semainePeriode && <span className="kf-sem">S.{semainePeriode}</span>}</h2>
        </div>
        <div className="kf-droite">
          {/* Société affichée : chaque société a son planning (Fréjus, Saint-Étienne…) */}
          {multiAgences && <select className="kf-vue kf-societe" value={agenceActive} onChange={(e) => setAgenceActive(e.target.value)} aria-label="Société">
            {agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
            <option value="">Toutes les sociétés</option>
          </select>}
          <select className="kf-vue" value={mode} onChange={(e) => choisirMode(e.target.value)} aria-label="Affichage">
            {[...MODES, ...(voitTout ? [['charge', 'Charge de l’équipe']] : [])].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {mode === 'planner' && <label className="kf-btn kf-we"><input type="checkbox" checked={weekEnd} onChange={(e) => setWeekEnd(e.target.checked)} /> Week-end</label>}
          {voitTout && <button className="kf-btn kf-propositions" onClick={() => setPropositions(true)}><Sparkles size={15} /> Propositions de pose</button>}
          <LienAgenda />
          <button className={`kf-btn ${nbFiltres ? 'kf-actif' : ''}`} onClick={() => setFiltres((x) => !x)}><SlidersHorizontal size={15} /> Filtres{nbFiltres ? ` (${nbFiltres})` : ''}</button>
        </div>
      </div>
      {filtres && (
        <div className="kf-filtres">
          <span className="kf-filtres-titre">Filtrer par</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie" id="pl-cat"><option value="">Tous les types</option>{Object.entries(CATEGORIES_EVT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          {voitTout && <select value={qui} onChange={(e) => setQui(e.target.value)} aria-label="Intervenant" id="pl-qui"><option value="">Tous les intervenants</option>{actifs.map((u) => <option key={u.id} value={u.id}>{nomComplet(u)}</option>)}</select>}
          {!!nbFiltres && <button className="lien" onClick={() => { setCat(''); setQui(''); }}>Réinitialiser</button>}
        </div>
      )}
      {estProfusion && !mobile && (joursGrille || mode === 'planner') && <BandeMeteo jours={joursGrille || Array.from({ length: weekEnd ? 7 : 5 }, (_, i) => ajouterJours(plage[0], i))} />}
      {mobile && joursGrille && <BandeJours ref_={ref} onChoisir={(d) => { setRef(d); choisirMode('jour'); }} />}
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : (
        <>
          {joursGrille && <VueGrille jours={joursGrille} evts={evts} parId={parId} onOuvrir={setOuvert} onDeplacer={deplacer} onRedimensionner={redimensionner} onCreer={creerA} />}
          {mode === 'planner' && <VuePlanner debut={plage[0]} nbJours={weekEnd ? 7 : 5} evts={evts} actifs={qui ? actifs.filter((u) => u.id === qui) : actifs} parId={parId} onOuvrir={setOuvert} onDeplacer={deplacer} onCreer={(d) => actions.ouvrir('evenement', d)} />}
          {mode === 'equipes' && <VueEquipes jour={ref} evts={evts} actifs={qui ? actifs.filter((u) => u.id === qui) : actifs} parId={parId} onOuvrir={setOuvert} onDeplacer={deplacer} onRedimensionner={redimensionner} />}
          {mode === 'charge' && <VueCharge actifs={actifs} />}
          {mode === 'mois' && <VueMois ref_={ref} debut={plage[0]} evts={evts} onOuvrir={setOuvert} onDeplacer={deplacer} onJour={(d) => { setRef(d); choisirMode('jour'); }} onPlanifier={planifierLe} />}
          <div className="kf-legende">{Object.entries(CATEGORIES_EVT).map(([k, v]) => <button key={k} className={cat === k ? 'choisi' : ''} onClick={() => setCat(cat === k ? '' : k)}><i style={{ background: v.couleur }} />{v.label}</button>)}</div>
        </>
      )}
      </div>
      {propositions && <Modal titre="Propositions de pose" onClose={() => { setPropositions(false); recharger(); }} large><PropositionsPose /></Modal>}
      {ouvert && <DetailEvenement evt={ouvert} onClose={() => setOuvert(null)} onMaj={() => { recharger(); }} />}
    </div>
  );
}

/** Bandeau des jours (téléphone) : L M M J V S D, jour choisi entouré */
function BandeJours({ ref_, onChoisir }) {
  const d0 = debutSemaine(ref_);
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(d0, i));
  const auj = isoJour();
  return (
    <div className="kf-bande">
      <button className="kf-fleche" onClick={() => onChoisir(ajouterJours(ref_, -7))} aria-label="Semaine précédente"><ChevronLeft size={18} /></button>
      {jours.map((d) => (
        <button key={isoJour(d)} className={`kf-bj ${isoJour(d) === isoJour(ref_) ? 'choisi' : ''} ${isoJour(d) === auj ? 'auj' : ''}`} onClick={() => onChoisir(d)}>
          <small>{'DLMMJVS'[d.getDay()]}</small><b>{d.getDate()}</b>
        </button>
      ))}
      <button className="kf-fleche" onClick={() => onChoisir(ajouterJours(ref_, 7))} aria-label="Semaine suivante"><ChevronRight size={18} /></button>
    </div>
  );
}

/** Grille horaire (jour, 5 jours, semaine) comme Krafteo : colonnes = jours, aplats de couleur, initiales des intervenants */
function VueGrille({ jours, evts, parId, onOuvrir, onDeplacer, onRedimensionner, onCreer }) {
  const corps = useRef(null);
  const [survol, setSurvol] = useState(null);
  const [etire, setEtire] = useState(null);
  const [horloge, setHorloge] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setHorloge(new Date()), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { if (corps.current) corps.current.scrollTop = K_OUVERTURE * KX - 4; }, [jours.length]);
  const auj = isoJour();
  // Morceau d'une intervention pour un jour donné (sur plusieurs jours : mêmes heures chaque jour)
  const morceau = (e, d) => {
    const iso = isoJour(d);
    const deb = new Date(e.debut), fin = new Date(e.fin);
    if (isoJour(deb) > iso || isoJour(new Date(fin.getTime() - 1)) < iso) return null;
    const multi = isoJour(deb) !== isoJour(new Date(fin.getTime() - 1));
    let h0 = deb.getHours() * 60 + deb.getMinutes(), h1 = fin.getHours() * 60 + fin.getMinutes();
    if (!multi) { if (h1 === 0) h1 = 1440; }
    else if (h1 <= h0) { h0 = isoJour(deb) === iso ? h0 : 0; h1 = isoJour(fin) === iso ? h1 : 1440; }
    return { e, h0, h1: Math.max(h1, h0 + 15) };
  };
  const etirer = (ev, e, haut) => {
    ev.preventDefault(); ev.stopPropagation();
    const y0 = ev.clientY; let h = haut;
    const bouger = (m) => { h = Math.max(KX / 4, haut + Math.round((m.clientY - y0) / (KX / 4)) * (KX / 4)); setEtire({ id: e.id, h }); };
    const lacher = () => {
      window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', lacher);
      setEtire(null);
      if (h !== haut) onRedimensionner?.(e, new Date(new Date(e.debut).getTime() + (h / KX) * 3600000));
    };
    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', lacher);
  };
  const minutesA = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(1425, Math.floor(((ev.clientY - r.top) / KX) * 60 / 15) * 15)); };
  const personnes = (e) => { const l = [e.responsable_id, ...(e.equipe || [])].filter(Boolean).map((u) => nomComplet(parId[u])); (e.intervenants || []).forEach((n) => { if (n && !l.some((x) => memePersonne(x, n))) l.push(n); }); return [...new Set(l)]; };
  const maintenant = horloge.getHours() * KX + (horloge.getMinutes() / 60) * KX;
  return (
    <div className="kf-grille" style={{ '--nb': jours.length }}>
      <div className="kf-tetes">
        <div className="kf-coin" />
        {jours.map((d) => <div key={isoJour(d)} className={`kf-tete ${isoJour(d) === auj ? 'auj' : ''}`}>{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace(/^./, (c) => c.toUpperCase())} {String(d.getDate()).padStart(2, '0')}</div>)}
      </div>
      <div className="kf-corps" ref={corps}>
        <div className="kf-heures">{Array.from({ length: 24 }, (_, h) => <div key={h} className="kf-heure"><span>{String(h).padStart(2, '0')}:00</span></div>)}</div>
        {jours.map((d) => {
          const iso = isoJour(d);
          const morceaux = evts.map((e) => morceau(e, d)).filter(Boolean);
          const places = voies(morceaux.map((m) => ({ ...m.e, debut: new Date(new Date(d).setHours(0, m.h0, 0, 0)).toISOString(), fin: new Date(new Date(d).setHours(0, m.h1, 0, 0)).toISOString(), _m: m })));
          return (
            <div key={iso} className={`kf-col ${iso === auj ? 'auj' : ''} ${survol === iso ? 'survol' : ''}`}
              onClick={(ev) => { if (ev.target === ev.currentTarget) onCreer?.(d, minutesA(ev)); }}
              onDragOver={(ev) => { ev.preventDefault(); setSurvol(iso); }} onDragLeave={() => setSurvol(null)}
              onDrop={(ev) => { ev.preventDefault(); setSurvol(null); const { id, decalage = 0 } = JSON.parse(ev.dataTransfer.getData('text') || '{}'); const evt = evts.find((x) => x.id === id); if (!evt) return; const r = ev.currentTarget.getBoundingClientRect(); const min = Math.max(0, Math.round((((ev.clientY - r.top - decalage) / KX) * 60) / 15) * 15); const n = new Date(d); n.setHours(0, min, 0, 0); onDeplacer(evt, n); }}>
              {iso === auj && <div className="kf-maintenant" style={{ top: maintenant }} aria-hidden="true" />}
              {places.map(({ e, voie, nb }) => {
                const m = e._m; const top = (m.h0 / 60) * KX; const haut = etire?.id === e.id ? etire.h : Math.max(18, ((m.h1 - m.h0) / 60) * KX - 2);
                const qui = personnes(e);
                return (
                  <div key={e.id} role="button" tabIndex={0} className={`kf-evt ${e.statut === 'a_confirmer' ? 'hachure' : ''} ${e.statut === 'termine' ? 'termine' : ''} ${e.statut === 'annule' ? 'annule' : ''} ${haut < 40 ? 'court' : ''}`} title={`${e.titre}${qui.length ? ` — ${qui.join(', ')}` : ''}`}
                    style={{ top, height: haut, left: `calc(${(voie / nb) * 100}% + 1px)`, width: `calc(${100 / nb}% - 3px)`, '--c': couleur(e.categorie), '--ct': CATEGORIES_EVT[e.categorie]?.texte || '#fff' }}
                    draggable onDragStart={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); ev.dataTransfer.setData('text', JSON.stringify({ id: e.id, decalage: ev.clientY - r.top })); }}
                    onClick={() => onOuvrir(m.e)} onKeyDown={(ev) => ev.key === 'Enter' && onOuvrir(m.e)}>
                    <span className="kf-h">{heureFr(m.e.debut)} - {heureFr(m.e.fin)}</span>
                    <strong className="kf-t">{e.titre}</strong>
                    {e.adresse && haut > 70 && <span className="kf-adr">{e.adresse}</span>}
                    {qui.length > 0 && <span className="kf-avatars">{qui.slice(0, 4).map((n) => <i key={n} title={n}>{initiales(n)}</i>)}{qui.length > 4 && <i>+{qui.length - 4}</i>}</span>}
                    {onRedimensionner && <span className="kf-poignee" onPointerDown={(ev) => etirer(ev, m.e, haut)} onClick={(ev) => ev.stopPropagation()} draggable={false} onDragStart={(ev) => { ev.preventDefault(); ev.stopPropagation(); }} />}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Répartit les interventions qui se chevauchent sur des voies côte à côte */
function voies(liste) {
  const tri = [...liste].sort((a, b) => new Date(a.debut) - new Date(b.debut));
  const res = []; let groupe = []; let finGroupe = 0;
  const clore = () => { const nb = Math.max(1, ...groupe.map((g) => g.voie + 1)); groupe.forEach((g) => res.push({ ...g, nb })); groupe = []; };
  for (const e of tri) {
    const d = new Date(e.debut).getTime(), f = new Date(e.fin).getTime();
    if (groupe.length && d >= finGroupe) clore();
    const occupees = groupe.filter((g) => new Date(g.e.fin).getTime() > d).map((g) => g.voie);
    let voie = 0; while (occupees.includes(voie)) voie++;
    groupe.push({ e, voie }); finGroupe = Math.max(finGroupe, f);
  }
  if (groupe.length) clore();
  return res;
}

function VueEquipes({ jour, evts, actifs, parId, onOuvrir, onDeplacer, onRedimensionner }) {
  const [survol, setSurvol] = useState(null);
  const [etire, setEtire] = useState(null); // { id, h } pendant qu'on étire une intervention
  const etirer = (ev, e, haut) => {
    ev.preventDefault(); ev.stopPropagation();
    const y0 = ev.clientY; let h = haut;
    const bouger = (m) => { h = Math.max(PX / 4, haut + Math.round((m.clientY - y0) / (PX / 4)) * (PX / 4)); setEtire({ id: e.id, h }); };
    const lacher = () => {
      window.removeEventListener('pointermove', bouger); window.removeEventListener('pointerup', lacher);
      setEtire(null);
      if (h !== haut) onRedimensionner?.(e, new Date(new Date(e.debut).getTime() + (h / PX) * 3600000));
    };
    window.addEventListener('pointermove', bouger); window.addEventListener('pointerup', lacher);
  };
  const colonnes = useMemo(() => {
    const ids = new Set(actifs.filter((u) => ['poseur', 'metreur', 'commercial', 'responsable'].includes(u.role) || aCommercial(u)).map((u) => u.id));
    evts.forEach((e) => { if (e.responsable_id) ids.add(e.responsable_id); (e.equipe || []).forEach((u) => ids.add(u)); });
    const cols = [...ids].map((id) => parId[id]).filter(Boolean).sort((a, b) => (a.role === 'poseur' ? 0 : 1) - (b.role === 'poseur' ? 0 : 1) || a.prenom.localeCompare(b.prenom));
    // Intervenants venus de Krafteo qui n'ont pas (encore) de compte LMS : une colonne à leur nom
    const noms = [...new Set(evts.flatMap((e) => e.intervenants || []))].filter((n) => n && !cols.some((u) => memePersonne(nomComplet(u), n))).sort();
    noms.forEach((n) => cols.push({ id: 'n:' + n, prenom: n, nom: '', externe: true }));
    if (evts.some((e) => !e.responsable_id && !(e.equipe || []).length && !(e.intervenants || []).length)) cols.push({ id: '', prenom: 'Non attribué', nom: '' });
    return cols;
  }, [actifs, evts, parId]);
  const heures = Array.from({ length: H_FIN - H_DEBUT }, (_, i) => H_DEBUT + i);
  const [horloge, setHorloge] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setHorloge(new Date()), 60000); return () => clearInterval(t); }, []);
  const maintenant = isoJour(horloge) === isoJour(jour) && horloge.getHours() >= H_DEBUT && horloge.getHours() < H_FIN ? ((horloge.getHours() - H_DEBUT) + horloge.getMinutes() / 60) * PX : null;
  const position = (e) => {
    const d = new Date(e.debut), f = new Date(e.fin);
    const debutJour = new Date(jour); debutJour.setHours(H_DEBUT, 0, 0, 0);
    const top = Math.max(0, (d - debutJour) / 3600000 * PX);
    const bas = Math.min((H_FIN - H_DEBUT) * PX, (f - debutJour) / 3600000 * PX);
    return { top, height: Math.max(22, bas - top) };
  };
  const drop = (e, col) => {
    e.preventDefault(); setSurvol(null);
    const { id, de } = JSON.parse(e.dataTransfer.getData('text') || '{}');
    const evt = evts.find((x) => x.id === id);
    if (!evt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = Math.round(((e.clientY - rect.top) / PX) * 60 / 30) * 30;
    const debut = new Date(jour); debut.setHours(H_DEBUT, 0, 0, 0); debut.setMinutes(minutes);
    onDeplacer(evt, debut, de, col.externe || String(de || '').startsWith('n:') ? undefined : col.id);
  };
  return (
    <div className="equipes">
      <div className="equipes-grille" style={{ gridTemplateColumns: `54px repeat(${colonnes.length}, minmax(170px, 1fr))` }}>
        <div className="eq-tete" style={{ minWidth: 54 }} />
        {colonnes.map((c) => <div key={c.id || 'na'} className="eq-tete"><Avatar p={c.id ? c : null} taille={22} /><div>{nomComplet(c)}{c.specialites?.length > 0 && <div className="discret" style={{ fontSize: '.7rem', fontWeight: 500 }}>{c.specialites.join(' · ')}</div>}</div></div>)}
        <div className="eq-heures">{heures.map((h) => <div key={h} className="eq-heure"><span>{String(h).padStart(2, '0')}:00</span></div>)}</div>
        {colonnes.map((c) => (
          <div key={c.id || 'na'} className={`eq-col ${survol === c.id ? 'survol' : ''}`} onDragOver={(e) => { e.preventDefault(); setSurvol(c.id); }} onDragLeave={() => setSurvol(null)} onDrop={(e) => drop(e, c)}>
            {heures.map((h) => <div key={h} className="eq-creneau" />)}
            {maintenant !== null && <div className="eq-maintenant" style={{ top: maintenant }} aria-hidden="true" />}
            {voies(evts.filter((e) => (c.externe ? (e.intervenants || []).some((n) => memePersonne(n, c.prenom)) : c.id ? e.responsable_id === c.id || e.equipe?.includes(c.id) || (e.intervenants || []).some((n) => memePersonne(n, nomComplet(c))) : !e.responsable_id && !(e.equipe || []).length && !(e.intervenants || []).length))).map(({ e, voie, nb }) => (
              <div key={e.id} role="button" tabIndex={0} className={`eq-evt ${e.statut === 'a_confirmer' ? 'hachure' : ''} ${e.statut === 'termine' ? 'termine' : ''} ${etire?.id === e.id ? 'etire' : ''}`} style={{ ...position(e), ...(etire?.id === e.id ? { height: etire.h } : {}), left: `calc(${(voie / nb) * 100}% + 3px)`, right: 'auto', width: `calc(${100 / nb}% - 6px)`, '--c': couleur(e.categorie), '--ct': CATEGORIES_EVT[e.categorie]?.texte || '#fff' }} draggable
                onDragStart={(ev) => ev.dataTransfer.setData('text', JSON.stringify({ id: e.id, de: c.id }))} onClick={() => onOuvrir(e)} onKeyDown={(ev) => ev.key === 'Enter' && onOuvrir(e)} title={e.titre}>
                <span className="eq-h">{heureFr(e.debut)} – {heureFr(e.fin)}</span>
                <strong>{e.titre}</strong>
                {e.adresse && <span className="eq-adr">{e.adresse}</span>}
                {etire?.id === e.id && <span className="eq-fin">fin {heureFr(new Date(new Date(e.debut).getTime() + (etire.h / PX) * 3600000))}</span>}
                {onRedimensionner && <span className="eq-poignee" title="Étirer pour changer la durée" onPointerDown={(ev) => etirer(ev, e, position(e).height)} onClick={(ev) => ev.stopPropagation()} draggable={false} onDragStart={(ev) => { ev.preventDefault(); ev.stopPropagation(); }} />}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function VueMois({ ref_, debut, evts, onOuvrir, onJour, onPlanifier, onDeplacer }) {
  const today = isoJour();
  const [survol, setSurvol] = useState(null);
  const jours = Array.from({ length: 42 }, (_, i) => ajouterJours(debut, i));
  return (
    <div className="cal-mois">
      {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((j) => <div key={j} className="entete">{j}</div>)}
      {jours.map((d) => {
        const iso = isoJour(d);
        const du = evts.filter((e) => isoJour(e.debut) <= iso && isoJour(new Date(new Date(e.fin).getTime() - 1)) >= iso);
        return (
          <div key={iso} className={`cal-jour ${d.getMonth() !== ref_.getMonth() ? 'hors' : ''} ${iso === today ? 'aujourdhui' : ''} ${survol === iso ? 'survol' : ''}`} style={{ cursor: 'pointer' }} title="Cliquer pour planifier ce jour" onClick={(e) => { if (e.target === e.currentTarget) onPlanifier?.(d); }}
            onDragOver={(e) => { e.preventDefault(); setSurvol(iso); }} onDragLeave={() => setSurvol(null)}
            onDrop={(e) => { e.preventDefault(); setSurvol(null); const { id } = JSON.parse(e.dataTransfer.getData('text') || '{}'); const evt = evts.find((x) => x.id === id); if (!evt || !onDeplacer) return; const o = new Date(evt.debut); const n = new Date(d); n.setHours(o.getHours(), o.getMinutes(), 0, 0); onDeplacer(evt, n); }}>
            <button className="cal-num" style={{ border: 0, background: 'none', padding: 0 }} onClick={() => onJour(d)}>{d.getDate()}</button>{d.getDay() === 1 && <span className="cal-sem" title={`Semaine ${semaineDe(d)}`}>S{semaineDe(d)}</span>}
            {du.slice(0, 3).map((e) => <button key={e.id} className={`cal-evt ${e.statut === 'a_confirmer' ? 'hachure' : ''} ${e.statut === 'termine' ? 'termine' : ''}`} style={{ '--c': couleur(e.categorie), '--ct': CATEGORIES_EVT[e.categorie]?.texte || '#fff' }} draggable onDragStart={(ev) => ev.dataTransfer.setData('text', JSON.stringify({ id: e.id }))} onClick={() => onOuvrir(e)}>{heureFr(e.debut)} {e.titre}</button>)}
            {du.length > 3 && <button className="cal-plus lien" onClick={() => onJour(d)}>+{du.length - 3}</button>}
          </div>
        );
      })}
    </div>
  );
}

/** Coordonnées du client d'un rendez-vous : fiche client, dossier, SAV, contact entrant (Demandes), sinon n° écrit dans les consignes */
function useContactRdv(e) {
  const [c, setC] = useState(null);
  useEffect(() => {
    let fini = false;
    (async () => {
      let r = null;
      const deClient = (x) => (x ? { nom: [x.civilite, x.prenom, x.nom].filter(Boolean).join(' '), telephone: x.telephone, telephone2: x.telephone2, email: x.email } : null);
      if (e.client_id) r = deClient((await supabase.from('clients').select('*').eq('id', e.client_id).maybeSingle()).data);
      if (!r?.telephone && e.chantier_id) { const ch = (await supabase.from('chantiers').select('clients(*)').eq('id', e.chantier_id).maybeSingle()).data; r = deClient(ch?.clients) || r; }
      if (!r?.telephone && e.sav_id) { const sv = (await supabase.from('sav').select('client_nom, telephone').eq('id', e.sav_id).maybeSingle()).data; if (sv) r = { nom: sv.client_nom, telephone: sv.telephone }; }
      if (!r?.telephone && e.categorie === 'rdv_commercial') {
        // RDV posé depuis un contact entrant : retrouvé par le nom du titre
        const mot = String(e.titre || '').split(/\s[-—–]\s/)[0].trim().split(/\s+/).pop();
        if (mot && mot.length >= 3) {
          const { data } = await supabase.from('demandes').select('nom, prenom, telephone, email').ilike('nom', `%${mot}%`).not('telephone', 'is', null).limit(2);
          if (data?.length === 1) r = { nom: [data[0].prenom, data[0].nom].filter(Boolean).join(' '), telephone: data[0].telephone, email: data[0].email };
        }
      }
      if (!r?.telephone) { const t = `${e.instructions || ''} ${e.titre || ''}`.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/); if (t) r = { ...(r || {}), telephone: t[0] }; }
      if (!fini) setC(r);
    })();
    return () => { fini = true; };
  }, [e.id, e.client_id, e.chantier_id, e.sav_id]); // eslint-disable-line
  return c;
}
const telLien = (t) => `tel:${String(t).replace(/[^\d+]/g, '')}`;

export function DetailEvenement({ evt, onClose, onMaj }) {
  const { parId, voitTout, profil } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const [edition, setEdition] = useState(false);
  const [cr, setCr] = useState(false);
  const [e, setE] = useState(evt);
  const contact = useContactRdv(e);
  const peutModifier = voitTout || e.responsable_id === profil.id || e.created_by === profil.id || e.equipe?.includes(profil.id);
  const terminer = async () => {
    try {
      const r = await q(supabase.from('evenements').update({ statut: 'termine' }).eq('id', e.id).select().single());
      setE(r); toast('Intervention validée'); onMaj?.(); window.dispatchEvent(new Event('lms:maj'));
    } catch (err) { toast(err.message, 'erreur'); }
  };
  const confirmerRdv = async () => {
    try {
      const r = await q(supabase.from('evenements').update({ statut: 'prevu' }).eq('id', e.id).select().single());
      setE(r); toast('Rendez-vous confirmé'); onMaj?.(); window.dispatchEvent(new Event('lms:maj'));
    } catch (err) { toast(err.message, 'erreur'); }
  };
  const supprimer = async () => {
    if (!(await confirmer(`Supprimer « ${e.titre} » du planning ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('evenements').delete().eq('id', e.id)); toast('Supprimé du planning'); onMaj?.(); onClose(); } catch (err) { toast(err.message, 'erreur'); }
  };
  return (
    <Modal titre={edition ? 'Modifier' : CATEGORIES_EVT[e.categorie]?.label} onClose={onClose} large>
      {edition ? <EvenementForm evt={e} onFini={() => { setEdition(false); onMaj?.(); onClose(); }} /> : (
        <div className="pile">
          <div className="fiche-entete">
            <div>
              <h2 style={{ fontSize: '1.25rem' }}>{e.titre}</h2>
              <div className="ligne-meta" style={{ marginTop: 6 }}>
                <span>{dateFr(e.debut)} · {heureFr(e.debut)} – {heureFr(e.fin)}</span>
                <Badge ton={e.statut === 'termine' ? 'vert' : e.statut === 'annule' ? 'neutre' : e.statut === 'a_confirmer' ? 'orange' : 'info'}>{{ a_confirmer: 'À confirmer', prevu: 'Confirmé', en_cours: 'En cours', termine: 'Terminé', annule: 'Annulé' }[e.statut]}</Badge>
              </div>
            </div>
            {peutModifier && <div className="page-actions"><Bouton variante="secondaire" icone={Pencil} onClick={() => setEdition(true)}>Modifier</Bouton>{voitTout && <Bouton variante="fantome" icone={Trash2} onClick={supprimer} aria-label="Supprimer" />}</div>}
          </div>
          {e.statut === 'a_confirmer' && peutModifier && (
            <div className="bandeau bandeau-alerte kf-a-confirmer"><span>Rendez-vous positionné mais <b>pas encore confirmé</b> (hachuré dans le planning).</span><Bouton icone={CheckCircle2} onClick={confirmerRdv}>Confirmer le rendez-vous</Bouton></div>
          )}
          {e.statut !== 'termine' && e.statut !== 'a_confirmer' && peutModifier && (cr ? (
            <div className="carte"><div className="carte-tete"><h2>Compte rendu d’intervention</h2></div><CompteRenduForm evenement={e} onFini={() => { setCr(false); onMaj?.(); onClose(); }} /></div>
          ) : (
            <div className="boutons-terrain">
              <Bouton className="btn-valider" icone={CheckCircle2} onClick={() => setCr(true)}>Rédiger le compte rendu</Bouton>
              <Bouton variante="secondaire" onClick={terminer}>Terminer sans compte rendu</Bouton>
            </div>
          ))}
          {e.statut === 'termine' && <div className="bandeau bandeau-info"><CheckCircle2 size={18} /> Terminée le {dateHeureFr(e.termine_le)} par {nomComplet(parId[e.termine_par])}</div>}
          {contact && (contact.nom || contact.telephone) && (
            <div className="rdv-client">
              <div><div className="discret">Client</div><strong>{contact.nom || '—'}</strong>{contact.email && <div className="discret"><a href={`mailto:${contact.email}`}>{contact.email}</a></div>}</div>
              {contact.telephone ? <div className="rdv-client-actions">
                <a className="btn btn-valider" href={telLien(contact.telephone)}><Phone size={16} /> {contact.telephone}</a>
                <a className="btn btn-secondaire" href={`sms:${String(contact.telephone).replace(/[^\d+]/g, '')}`}>SMS</a>
                {e.statut !== 'termine' && <BoutonArrivee telephone={contact.telephone} adresse={e.adresse || contact.adresse} lat={e.lat} lng={e.lng} agenceId={e.agence_id} className="btn btn-secondaire" />}
                {contact.telephone2 && <a className="btn btn-secondaire" href={telLien(contact.telephone2)}><Phone size={16} /> {contact.telephone2}</a>}
              </div> : <span className="discret">Pas de téléphone enregistré</span>}
            </div>
          )}
          <dl className="infos">
            <dt>Responsable</dt><dd>{nomComplet(parId[e.responsable_id])}</dd>
            <dt>Équipe</dt><dd>{(() => { const l = (e.equipe || []).filter((u) => u !== e.responsable_id).map((u) => nomComplet(parId[u])); const resp = e.responsable_id ? nomComplet(parId[e.responsable_id]) : ''; (e.intervenants || []).forEach((n) => { if (!memePersonne(n, resp) && !l.some((x) => memePersonne(x, n))) l.push(n); }); return l.join(', ') || '—'; })()}</dd>
            {e.source_externe === 'krafteo' && <><dt>Origine</dt><dd>Planning Krafteo</dd></>}
            {e.adresse && <><dt>Adresse</dt><dd>{e.adresse} · <a href={lienWaze(e.adresse)} target="_blank" rel="noreferrer"><Navigation size={13} /> Waze</a> · <a href={lienGps(e.adresse)} target="_blank" rel="noreferrer">Google Maps</a></dd></>}
            {e.vehicule && <><dt>Véhicule</dt><dd>{e.vehicule}</dd></>}
            {e.materiel && <><dt>Matériel</dt><dd>{e.materiel}</dd></>}
            {e.instructions && <><dt>Instructions</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{e.instructions}</dd></>}
            {e.chantier_id && <><dt>Dossier</dt><dd><Link to={`/chantiers/${e.chantier_id}`}>Ouvrir la fiche chantier</Link></dd></>}
            {e.sav_id && <><dt>SAV</dt><dd><Link to={`/sav/${e.sav_id}`}>Ouvrir le SAV</Link></dd></>}
          </dl>
          <div><h3 style={{ marginBottom: 8 }}>Documents et photos</h3><PiecesJointes entite="evenement" id={e.id} dossiers={['photos', 'plans', 'autre']} compact /></div>
          <div><h3 style={{ marginBottom: 8 }}>Commentaires</h3><Commentaires entite="evenement" id={e.id} /></div>
        </div>
      )}
    </Modal>
  );
}

/** Charge des équipes : heures planifiées par semaine comparées au contrat (6 semaines) */
function VueCharge({ actifs }) {
  const debut = debutSemaine(new Date());
  const semaines = Array.from({ length: 6 }, (_, i) => ajouterJours(debut, 7 * i));
  const { data } = useDonnees(() => q(supabase.from('evenements').select('debut, fin, responsable_id, equipe, categorie, statut').gte('debut', debut.toISOString()).lt('debut', ajouterJours(debut, 42).toISOString()).neq('statut', 'annule')), [debut.getTime()]);
  if (!data) return <Chargement />;
  const terrain = actifs.filter((u) => ['poseur', 'metreur', 'responsable', 'commercial'].includes(u.role) || aCommercial(u));
  const heures = (u, s) => {
    const fin = ajouterJours(s, 7);
    return data.filter((e) => new Date(e.debut) >= s && new Date(e.debut) < fin && (e.responsable_id === u.id || e.equipe?.includes(u.id)) && !['reunion'].includes(e.categorie))
      .reduce((t, e) => t + (['conge', 'absence', 'formation'].includes(e.categorie) ? 0 : Math.min(10, (new Date(e.fin) - new Date(e.debut)) / 3600000)), 0);
  };
  const absent = (u, s) => data.some((e) => e.responsable_id === u.id && ['conge', 'absence'].includes(e.categorie) && new Date(e.debut) < ajouterJours(s, 7) && new Date(e.fin) > s);
  return (
    <div className="pile">
      <div className="table-zone">
        <table>
          <thead><tr><th>Collaborateur</th>{semaines.map((s) => <th key={s} className="num">S{semaineDe(s)} <span className="discret">({dateFr(s).slice(0, 5)})</span></th>)}</tr></thead>
          <tbody>{terrain.map((u) => (
            <tr key={u.id}>
              <td><strong>{nomComplet(u)}</strong>{u.specialites?.length > 0 && <div className="discret">{u.specialites.join(' · ')}</div>}</td>
              {semaines.map((s) => {
                const h = heures(u, s); const taux = (h / (Number(u.contrat_heures) || 35)) * 100;
                const ton = taux > 100 ? 'rouge' : taux >= 75 ? 'vert' : taux >= 40 ? 'orange' : 'neutre';
                return <td key={s} className="num"><Badge ton={ton}>{Math.round(taux)} %</Badge><div className="discret">{nombreH(h)}{absent(u, s) ? ' · absent' : ''}</div></td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="discret">Taux d’occupation = heures planifiées ÷ heures du contrat. Vert : bien chargé · orange : disponibilités · rouge : surcharge. Pratique pour anticiper les pics et répartir les poses.</p>
    </div>
  );
}
const nombreH = (h) => `${Math.round(h * 10) / 10} h`;
