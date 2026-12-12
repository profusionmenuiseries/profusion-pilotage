// Tableau des dossiers façon Monday : vues enregistrées, colonnes au choix, tri, regroupement par étape,
// et modification directe dans la case (étape, commercial, date de pose).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Columns3, ChevronDown, ChevronUp, ArrowUpDown, Layers, Bookmark, X, Check } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { ETAPES, ETAPE_LABEL, faitCommercial } from '../lib/constantes.js';
import { phaseDe, retard } from '../lib/workflow.js';
import { dateFr, euro, nomComplet, isoJour } from '../lib/format.js';
import { rentabilite } from '../lib/calculs.js';
import { Avatar, useToast } from './ui.jsx';
import { Vignette } from './Visuels.jsx';
import { SuiviDevis } from './Relation.jsx';
import { signalerMaj } from './Formulaires.jsx';

const couleurEtape = (e) => (e === 'perdu' ? '#9AA2A8' : phaseDe(e)?.couleur || '#9AA2A8');
const COLONNES = [
  ['dossier', 'Dossier', true], ['etape', 'Étape', true], ['ville', 'Ville', true], ['commercial', 'Commercial', true],
  ['pose', 'Pose prévue', true], ['suivi', 'Suivi client', true], ['pv', 'Prix HT', true, 'chiffres'], ['marge', 'Marge', false, 'chiffres'],
  ['signature', 'Signé le', false], ['responsable', 'Responsable', false], ['activite', 'Dernière activité', false], ['agence', 'Agence', false],
];
const TRIS = {
  dossier: (c) => (c.clientNom || '').toLowerCase(), etape: (c) => ['prospect', 'devis', ...ETAPES.map(([k]) => k), 'reception', 'facturation', 'encaisse', 'perdu'].indexOf(c.etape), ville: (c) => (c.ville || '').toLowerCase(),
  pose: (c) => c.date_pose_prevue || '9999', signature: (c) => c.date_signature || '', pv: (c) => Number(c.prix_vente_ht || 0), marge: (c) => rentabilite(c).tauxPv ?? -999,
  activite: (c) => c.updated_at || '', commercial: (c) => c.commercial_id || '', responsable: (c) => c.responsable_id || '', agence: (c) => c.agence_id || '',
};

export function useVuesDossiers() {
  const { profil } = useAuth();
  const cle = `lms-vues-dossiers-${profil?.id}`;
  const [vues, setVues] = useState(() => { try { return JSON.parse(localStorage.getItem(cle) || '[]'); } catch { return []; } });
  const enregistrer = (l) => { setVues(l); try { localStorage.setItem(cle, JSON.stringify(l)); } catch { /* */ } };
  return [vues, enregistrer];
}

export default function TableDossiers({ liste, voitFinances, multiAgences, nomAgence, reglages, onReglages }) {
  const nav = useNavigate();
  const toast = useToast();
  const { parId, actifs } = useAuth();
  const [menuCol, setMenuCol] = useState(false);
  const [maj, setMaj] = useState({}); // valeurs modifiées sur place, en attendant le rechargement
  const zoneCol = useRef();
  const { colonnes, tri, sens, grouper } = reglages;
  const set = (k, v) => onReglages({ ...reglages, [k]: v });
  useEffect(() => { if (!menuCol) return undefined; const f = (e) => { if (!zoneCol.current?.contains(e.target)) setMenuCol(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, [menuCol]);

  const cols = COLONNES.filter(([k, , , besoin]) => colonnes.includes(k) && (besoin !== 'chiffres' || voitFinances) && (k !== 'agence' || multiAgences));
  const lignes = useMemo(() => {
    const l = liste.map((c) => ({ ...c, ...(maj[c.id] || {}) }));
    if (!tri || !TRIS[tri]) return l;
    const f = TRIS[tri];
    return [...l].sort((a, b) => { const x = f(a), y = f(b); return (x > y ? 1 : x < y ? -1 : 0) * (sens === 'desc' ? -1 : 1); });
  }, [liste, maj, tri, sens]);
  const groupes = useMemo(() => {
    if (!grouper) return [[null, lignes]];
    const ordre = ['prospect', 'devis', ...ETAPES.map(([k]) => k), 'reception', 'facturation', 'encaisse', 'perdu'];
    const m = {};
    lignes.forEach((c) => { (m[c.etape] ||= []).push(c); });
    return ordre.filter((k) => m[k]).map((k) => [k, m[k]]);
  }, [lignes, grouper]);

  const modifier = async (c, champs) => {
    setMaj((m) => ({ ...m, [c.id]: { ...(m[c.id] || {}), ...champs } }));
    try { await q(supabase.from('chantiers').update(champs).eq('id', c.id)); signalerMaj(); }
    catch (e) { toast(e.message, 'erreur'); setMaj((m) => { const n = { ...m }; delete n[c.id]; return n; }); }
  };
  const trier = (k) => { if (!TRIS[k]) return; if (tri === k) set('sens', sens === 'asc' ? 'desc' : 'asc'); else onReglages({ ...reglages, tri: k, sens: 'asc' }); };
  const stop = (e) => e.stopPropagation();
  const commerciaux = actifs.filter(faitCommercial);

  const cellule = (k, c) => {
    switch (k) {
      case 'dossier': return <td key={k}><div className="cellule-dossier"><Vignette famille={c.famille_produit} /><div><strong>{c.clientNom || 'Client'}</strong><span>{c.intitule}</span><span className="discret">{c.numero}{c.est_demo ? ' (démo)' : ''}</span></div></div></td>;
      case 'etape': return (
        <td key={k} className="td-statut" onClick={stop}>
          <label className="statut-pastille" style={{ '--c': couleurEtape(c.etape) }}>
            <span>{ETAPE_LABEL[c.etape] || c.etape}</span>{retard(c).enRetard && <i title={`${retard(c).jours} jours dans cette étape`} />}
            <select value={c.etape} onChange={(e) => modifier(c, { etape: e.target.value })} aria-label={`Étape du dossier ${c.numero}`}>
              {[['devis', 'Devis envoyé'], ...ETAPES, ['perdu', 'Devis perdu']].concat(['devis', 'perdu', ...ETAPES.map(([k]) => k)].includes(c.etape) ? [] : [[c.etape, ETAPE_LABEL[c.etape] || c.etape]]).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </td>
      );
      case 'ville': return <td key={k}>{c.ville || '—'}</td>;
      case 'commercial': case 'responsable': {
        const champ = k === 'commercial' ? 'commercial_id' : 'responsable_id';
        const p = parId[c[champ]];
        return (
          <td key={k} onClick={stop} className="td-edit">
            <label className="cellule-personne">{p ? <><Avatar p={p} taille={24} /><span>{nomComplet(p)}</span></> : <span className="discret">Attribuer</span>}
              <select value={c[champ] || ''} onChange={(e) => modifier(c, { [champ]: e.target.value || null })} aria-label={`${k === 'commercial' ? 'Commercial' : 'Responsable'} du dossier ${c.numero}`}>
                <option value="">— Personne —</option>{commerciaux.map((u) => <option key={u.id} value={u.id}>{nomComplet(u)}</option>)}
              </select>
            </label>
          </td>
        );
      }
      case 'pose': return (
        <td key={k} onClick={stop} className="td-edit">
          <input type="date" className={`cellule-date ${c.date_pose_prevue && c.date_pose_prevue < isoJour() && !['pose', 'reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape) ? 'depassee' : ''}`} value={c.date_pose_prevue || ''} onChange={(e) => modifier(c, { date_pose_prevue: e.target.value || null })} aria-label={`Date de pose du dossier ${c.numero}`} />
        </td>
      );
      case 'suivi': return <td key={k}><SuiviDevis c={c} compact /></td>;
      case 'pv': return <td key={k} className="num">{euro(c.prix_vente_ht)}</td>;
      case 'marge': { const r = rentabilite(c); return <td key={k} className="num">{r.tauxPv === null || r.tauxPv === undefined ? '—' : <span className={`marge-${r.niveau}`}>{Math.round(r.tauxPv)} %</span>}</td>; }
      case 'signature': return <td key={k}>{dateFr(c.date_signature)}</td>;
      case 'activite': return <td key={k} className="discret">{dateFr(c.updated_at)}</td>;
      case 'agence': return <td key={k}>{nomAgence(c.agence_id)}</td>;
      default: return <td key={k} />;
    }
  };
  const total = (l) => l.reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0);

  return (
    <div className="tableau-monday">
      <div className="tm-outils">
        <button className={`tm-btn ${grouper ? 'actif' : ''}`} onClick={() => set('grouper', !grouper)}><Layers size={15} /> Grouper par étape</button>
        <div className="tm-col" ref={zoneCol}>
          <button className={`tm-btn ${menuCol ? 'actif' : ''}`} onClick={() => setMenuCol((x) => !x)} aria-expanded={menuCol}><Columns3 size={15} /> Colonnes</button>
          {menuCol && (
            <div className="tm-menu">
              {COLONNES.filter(([k, , , besoin]) => (besoin !== 'chiffres' || voitFinances) && (k !== 'agence' || multiAgences)).map(([k, l]) => (
                <label key={k}><input type="checkbox" checked={colonnes.includes(k)} disabled={k === 'dossier'} onChange={() => set('colonnes', colonnes.includes(k) ? colonnes.filter((x) => x !== k) : [...colonnes, k])} /> {l}</label>
              ))}
            </div>
          )}
        </div>
      </div>
      {groupes.map(([g, l]) => (
        <div key={g || 'tout'} className="tm-groupe" style={g ? { '--c': couleurEtape(g) } : undefined}>
          {g && <div className="tm-groupe-tete"><span>{ETAPE_LABEL[g] || g}</span><small>{l.length} dossier{l.length > 1 ? 's' : ''}{voitFinances ? `, ${euro(total(l))} HT` : ''}</small></div>}
          <div className="table-zone">
            <table>
              <thead><tr>{cols.map(([k, lib]) => (
                <th key={k} className={`${['pv', 'marge'].includes(k) ? 'num' : ''} ${TRIS[k] ? 'triable' : ''}`} onClick={() => trier(k)} aria-sort={tri === k ? (sens === 'asc' ? 'ascending' : 'descending') : undefined}>
                  {lib} {TRIS[k] && (tri === k ? (sens === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />) : <ArrowUpDown size={12} className="tri-off" />)}
                </th>
              ))}</tr></thead>
              <tbody>{l.map((c) => <tr key={c.id} className="cliquable" onClick={() => nav(`/chantiers/${c.id}`)}>{cols.map(([k]) => cellule(k, c))}</tr>)}</tbody>
              {voitFinances && cols.some(([k]) => k === 'pv') && (
                <tfoot><tr>{cols.map(([k], i) => <td key={k} className={k === 'pv' ? 'num' : ''}>{i === 0 ? `${l.length} dossier${l.length > 1 ? 's' : ''}` : k === 'pv' ? <strong>{euro(total(l))}</strong> : ''}</td>)}</tr></tfoot>
              )}
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Onglets de vues : vues prêtes à l'emploi + vues enregistrées par l'utilisateur */
export function BarreVues({ vues, vue, onChoisir, onEnregistrer, onSupprimer, predefinies }) {
  const [nom, setNom] = useState(null);
  return (
    <div className="tm-vues" role="tablist" aria-label="Vues">
      {predefinies.map(([k, l]) => <button key={k} role="tab" aria-selected={vue === k} className={vue === k ? 'actif' : ''} onClick={() => onChoisir(k)}>{l}</button>)}
      {vues.map((v) => (
        <span key={v.id} className={`tm-vue-perso ${vue === v.id ? 'actif' : ''}`}>
          <button role="tab" aria-selected={vue === v.id} onClick={() => onChoisir(v.id)}><Bookmark size={13} /> {v.nom}</button>
          <button className="tm-vue-suppr" onClick={() => onSupprimer(v.id)} aria-label={`Supprimer la vue ${v.nom}`}><X size={12} /></button>
        </span>
      ))}
      {nom === null ? <button className="tm-vue-ajout" onClick={() => setNom('')}>+ Enregistrer la vue</button> : (
        <form className="tm-vue-form" onSubmit={(e) => { e.preventDefault(); if (nom.trim()) { onEnregistrer(nom.trim()); setNom(null); } }}>
          <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nom de la vue" aria-label="Nom de la vue" onKeyDown={(e) => e.key === 'Escape' && setNom(null)} />
          <button type="submit" className="icone-btn" aria-label="Enregistrer"><Check size={16} /></button>
          <button type="button" className="icone-btn" onClick={() => setNom(null)} aria-label="Annuler"><X size={16} /></button>
        </form>
      )}
    </div>
  );
}
