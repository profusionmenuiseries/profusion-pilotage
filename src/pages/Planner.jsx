// Planner façon Krafteo : une ligne par intervenant, une colonne par jour, les dossiers à planifier à droite (glisser-déposer)
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, GripVertical } from 'lucide-react';
import { supabase, q, COLS_SAV } from '../lib/supabase.js';
import { useDonnees } from '../lib/hooks.js';
import { ajouterJours, isoJour, heureFr, nomComplet, versLocalInput } from '../lib/format.js';
import { CATEGORIES_EVT, ROLES, ETAPE_LABEL } from '../lib/constantes.js';
import { useIntervenants, nomIntervenant, useEquipesPose, champsEquipe } from '../components/Intervenants.jsx';
import { memePersonne } from '../lib/propositionsPose.js';
import { useAuth } from '../lib/auth.jsx';

const ORDRE_ROLES = ['direction', 'responsable', 'administration', 'commercial', 'metreur', 'poseur', 'sous_traitant'];
const initiales = (n) => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const ville = (a) => String(a || '').match(/\b\d{5}\s+[^,]+$/)?.[0] || '';
const couleur = (c) => CATEGORIES_EVT[c]?.couleur || '#A0A0A0';
const texte = (c) => CATEGORIES_EVT[c]?.texte || '#fff';

/** Types de dossiers à planifier (comme les pastilles Krafteo) */
const A_PLANIFIER = [
  ['metrage', 'Métrage à planifier', '#B97B00'],
  ['pose', 'Pose à planifier', '#F0BB00'],
  ['finition', 'Finition à planifier', '#F0DD00'],
  ['sav', 'SAV à planifier', '#E91A1A'],
];

export function DossiersAPlanifier({ onGlisser }) {
  const { parAgence, agenceActive } = useAuth();
  const [filtre, setFiltre] = useState('');
  const [recherche, setRecherche] = useState('');
  const { data } = useDonnees(async () => {
    const depuis = ajouterJours(new Date(), -1).toISOString();
    const [chs, savs, evts] = await Promise.all([
      q(supabase.from('chantiers').select('id, numero, intitule, etape, adresse, code_postal, ville, commercial_id, responsable_id, agence_id, clients(nom, prenom)').in('etape', ['devis_signe', 'commande', 'livraison', 'pose_en_cours']).is('archive_le', null).limit(1000)).then(parAgence),
      q(supabase.from('sav').select(COLS_SAV).in('statut', ['nouveau', 'a_analyser', 'a_programmer']).limit(500)).then(parAgence),
      q(supabase.from('evenements').select('chantier_id, sav_id, categorie').gte('fin', depuis).neq('statut', 'annule')),
    ]);
    const planifie = (id, cats) => evts.some((e) => e.chantier_id === id && cats.includes(e.categorie));
    const out = [];
    for (const c of chs) {
      const type = c.etape === 'devis_signe' ? 'metrage' : c.etape === 'pose_en_cours' ? 'finition' : 'pose';
      if (planifie(c.id, type === 'metrage' ? ['metrage'] : type === 'finition' ? ['finition', 'pose'] : ['pose'])) continue;
      out.push({ cle: 'c' + c.id, type, chantier: c, nom: [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(' ') || c.intitule, numero: c.numero, ville: [c.code_postal, c.ville].filter(Boolean).join(' '), statut: ETAPE_LABEL[c.etape], qui: [c.commercial_id, c.responsable_id].filter(Boolean) });
    }
    for (const s of savs) {
      if (evts.some((e) => e.sav_id === s.id)) continue;
      out.push({ cle: 's' + s.id, type: 'sav', sav: s, nom: s.client_nom || s.produit || 'SAV', numero: s.numero, ville: ville(s.adresse), statut: 'SAV à programmer', qui: [s.assigne_a].filter(Boolean) });
    }
    return out;
  }, [agenceActive]);
  useEffect(() => { /* rechargé par lms:maj via le planning */ }, []);
  const liste = (data || []).filter((d) => (!filtre || d.type === filtre) && (!recherche || `${d.nom} ${d.numero} ${d.ville}`.toLowerCase().includes(recherche.toLowerCase())));
  return (
    <aside className="pn-dossiers">
      <div className="pn-d-tete"><strong>Dossiers</strong><span className="pn-d-nb">{(data || []).length}</span></div>
      <label className="pn-d-recherche"><Search size={14} /><input placeholder="Rechercher par client, dossier…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></label>
      <div className="pn-d-puces">{A_PLANIFIER.map(([k, l, c]) => <button key={k} className={filtre === k ? 'choisi' : ''} onClick={() => setFiltre(filtre === k ? '' : k)}><i style={{ background: c }} />{l} <b>{(data || []).filter((d) => d.type === k).length}</b></button>)}</div>
      <div className="pn-d-liste">
        {data === undefined || data === null ? <p className="discret">Chargement…</p> : liste.length === 0 ? <p className="discret">Rien à planifier ici.</p> : liste.map((d) => {
          const [, l, c] = A_PLANIFIER.find(([k]) => k === d.type);
          return (
            <div key={d.cle} className="pn-carte" draggable onDragStart={(ev) => { ev.dataTransfer.setData('text', JSON.stringify({ dossier: d.cle })); onGlisser(d); }} onDragEnd={() => setTimeout(() => onGlisser(null), 300)}>
              <GripVertical size={14} className="pn-grip" />
              <span className="pn-badge" style={{ background: c, color: ['pose', 'finition'].includes(d.type) ? '#000' : '#fff' }}>{l}</span>
              <strong>{d.nom}</strong>
              <span className="discret">{d.numero}</span>
              {d.ville && <span className="discret">{d.ville}</span>}
              {d.chantier && <Link to={`/chantiers/${d.chantier.id}`} className="pn-lien" onClick={(e) => e.stopPropagation()}>Voir le dossier</Link>}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export default function VuePlanner({ debut, nbJours, evts, actifs, parId, onOuvrir, onDeplacer, onCreer }) {
  const { parAgence } = useAuth();
  // Intervenants et équipes de la société affichée seulement
  const [externesTous] = useIntervenants();
  const [equipesToutes] = useEquipesPose();
  const externes = parAgence(externesTous);
  const equipesPose = parAgence(equipesToutes);
  const [ouverts, setOuverts] = useState({});
  const [survol, setSurvol] = useState(null);
  const [glisse, setGlisse] = useState(null); // dossier en cours de glissement
  const jours = Array.from({ length: nbJours }, (_, i) => ajouterJours(debut, i));
  const auj = isoJour();
  const lignes = useMemo(() => {
    const l = [];
    [...actifs].sort((a, b) => ORDRE_ROLES.indexOf(a.role) - ORDRE_ROLES.indexOf(b.role) || nomComplet(a).localeCompare(nomComplet(b)))
      .forEach((u) => l.push({ id: u.id, nom: nomComplet(u), role: ROLES[u.role], u }));
    // Noms sans compte : une ligne chacun, sauf s'il s'agit d'un compte écrit autrement (« Joris KHEREL » = Joris Kehrel)
    const noms = [...new Set([...externes.map(nomIntervenant), ...evts.flatMap((e) => e.intervenants || [])].filter(Boolean))];
    noms.filter((n) => !l.some((x) => memePersonne(x.nom, n))).sort((a, b) => (externes.some((i) => nomIntervenant(i) === a) ? 0 : 1) - (externes.some((i) => nomIntervenant(i) === b) ? 0 : 1) || a.localeCompare(b)).forEach((n) => { if (l.some((x) => x.externe && memePersonne(x.nom, n))) return; const x = externes.find((i) => nomIntervenant(i) === n); l.push({ id: 'n:' + n, nom: n, role: x?.metier || 'Intervenant', externe: true }); });
    // Équipes de pose : leurs membres côte à côte, sous le nom de l'équipe (chacun garde sa ligne)
    const sortie = [{ id: '', nom: 'Non assigné', role: null, section: 'Non assignés' }];
    const pris = new Set();
    equipesPose.forEach((eq) => {
      const membres = [...(eq.membres || []).map((id) => l.find((x) => x.id === id)), ...(eq.externes || []).map((n) => l.find((x) => x.externe && memePersonne(x.nom, n)))].filter(Boolean);
      membres.forEach((x, k) => { if (pris.has(x.id)) return; pris.add(x.id); sortie.push({ ...x, section: k === 0 ? eq.nom : null, couleurSection: eq.couleur }); });
    });
    l.filter((x) => !pris.has(x.id)).forEach((x, k) => sortie.push({ ...x, section: k === 0 ? 'Intervenants' : null }));
    return sortie;
  }, [actifs, externes, evts, equipesPose]);
  const de = (e, ligne) => (ligne.externe ? (e.intervenants || []).some((n) => memePersonne(n, ligne.nom)) : ligne.id ? e.responsable_id === ligne.id || (e.equipe || []).includes(ligne.id) : !e.responsable_id && !(e.equipe || []).length && !(e.intervenants || []).length);
  const duJour = (e, d) => { const iso = isoJour(d); return isoJour(e.debut) <= iso && isoJour(new Date(new Date(e.fin).getTime() - 1)) >= iso; };
  const heuresSemaine = (ligne) => {
    const m = {};
    evts.filter((e) => de(e, ligne)).forEach((e) => { jours.forEach((d) => { if (!duJour(e, d)) return; const a = new Date(e.debut), b = new Date(e.fin); const h = isoJour(a) === isoJour(b) ? (b - a) / 3600000 : Math.max(0, (b.getHours() + b.getMinutes() / 60) - (a.getHours() + a.getMinutes() / 60)) || 8; m[e.categorie] = (m[e.categorie] || 0) + h; }); });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const deposer = (ev, ligne, d) => {
    ev.preventDefault(); setSurvol(null);
    const x = JSON.parse(ev.dataTransfer.getData('text') || '{}');
    if (x.dossier && glisse) {
      const t = glisse; const c = t.chantier;
      const pose = ['pose', 'finition'].includes(t.type);
      const a = new Date(d); a.setHours(8, 0, 0, 0); const b = new Date(d); b.setHours(pose ? 17 : 9, 0, 0, 0);
      onCreer({
        categorie: t.type, debut: versLocalInput(a), fin: versLocalInput(b),
        titre: `${t.nom}${t.numero ? ` - ${t.numero}` : ''}`,
        chantier_id: c?.id || t.sav?.chantier_id || null, sav_id: t.sav?.id || null,
        adresse: c ? [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ') : t.sav?.adresse || '',
        ...(ligne.externe ? { intervenants: [ligne.nom], responsable_id: null } : { responsable_id: ligne.id || null }),
        // Déposé sur un membre d'une équipe de pose : toute l'équipe est planifiée (une seule intervention)
        ...(() => { const eq = pose && equipesPose.find((x) => (x.membres || []).includes(ligne.id) || (ligne.externe && (x.externes || []).some((n) => memePersonne(n, ligne.nom)))); return eq ? champsEquipe(eq) : {}; })(),
      });
      setGlisse(null);
      return;
    }
    const evt = evts.find((e) => e.id === x.id); if (!evt) return;
    const o = new Date(evt.debut); const n = new Date(d); n.setHours(o.getHours(), o.getMinutes(), 0, 0);
    onDeplacer(evt, n, x.de, ligne.externe || String(x.de || '').startsWith('n:') ? undefined : ligne.id);
  };
  const creerIci = (ligne, d) => { const a = new Date(d); a.setHours(8, 0, 0, 0); const b = new Date(d); b.setHours(12, 0, 0, 0); onCreer({ debut: versLocalInput(a), fin: versLocalInput(b), ...(ligne.externe ? { intervenants: [ligne.nom], responsable_id: null } : { responsable_id: ligne.id || null }) }); };
  return (
    <div className="pn">
      <div className="pn-grille-zone">
        <div className="pn-grille" style={{ gridTemplateColumns: `190px repeat(${nbJours}, minmax(0, 1fr))`, minWidth: 190 + nbJours * 118 }}>
          <div className="pn-coin" />
          {jours.map((d) => <div key={isoJour(d)} className={`pn-jour ${isoJour(d) === auj ? 'auj' : ''}`}><small>{d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase()}</small><b>{d.getDate()}</b></div>)}
          {lignes.map((ligne, i) => (
            <div key={ligne.id || 'na'} style={{ display: 'contents' }}>
              {ligne.section && <div className="pn-section pn-section-eq" style={{ gridColumn: `1 / span ${nbJours + 1}` }}>{ligne.couleurSection && <i style={{ background: ligne.couleurSection }} />}{ligne.section}</div>}
              <div className="pn-qui">
                {ligne.id ? <span className="pn-av">{initiales(ligne.nom)}</span> : null}
                <div className="pn-qui-txt">
                  <strong>{ligne.nom}</strong>
                  {ligne.role && <span className="pn-role">{ligne.role}</span>}
                  {ligne.id && (() => { const h = heuresSemaine(ligne); return h.length ? <div className="pn-stats">{h.slice(0, 3).map(([k, v]) => <span key={k}><i style={{ background: couleur(k) }} />{CATEGORIES_EVT[k]?.label.replace('Chantier de pose', 'Pose')} <b>{Math.round(v * 10) / 10} h</b></span>)}</div> : null; })()}
                </div>
              </div>
              {jours.map((d) => {
                const cle = `${ligne.id}|${isoJour(d)}`;
                const du = evts.filter((e) => de(e, ligne) && duJour(e, d)).sort((a, b) => new Date(a.debut) - new Date(b.debut));
                const tout = ouverts[cle];
                return (
                  <div key={cle} className={`pn-case ${isoJour(d) === auj ? 'auj' : ''} ${survol === cle ? 'survol' : ''}`}
                    onDragOver={(ev) => { ev.preventDefault(); setSurvol(cle); }} onDragLeave={() => setSurvol(null)} onDrop={(ev) => deposer(ev, ligne, d)}
                    onClick={(ev) => { if (ev.target === ev.currentTarget) creerIci(ligne, d); }} title="Cliquer pour planifier ici">
                    {(tout ? du : du.slice(0, 3)).map((e) => (
                      <button key={e.id} className={`pn-evt ${e.statut === 'a_confirmer' ? 'hachure' : ''} ${e.statut === 'termine' ? 'termine' : ''}`} style={{ '--c': couleur(e.categorie), '--ct': texte(e.categorie) }}
                        draggable onDragStart={(ev) => ev.dataTransfer.setData('text', JSON.stringify({ id: e.id, de: ligne.id }))} onClick={() => onOuvrir(e)} title={e.titre}>
                        <span className="pn-h">{heureFr(e.debut)} - {heureFr(e.fin)}</span>
                        <strong>{e.titre}</strong>
                        {ville(e.adresse) && <span className="pn-v">{ville(e.adresse)}</span>}
                      </button>
                    ))}
                    {du.length > 3 && <button className="pn-plus" onClick={() => setOuverts((o) => ({ ...o, [cle]: !tout }))}>{tout ? 'Réduire' : `et ${du.length - 3} autre${du.length - 3 > 1 ? 's' : ''}…`}</button>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <DossiersAPlanifier onGlisser={setGlisse} />
    </div>
  );
}
