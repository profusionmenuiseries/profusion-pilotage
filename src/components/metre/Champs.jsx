import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { libelle } from '../../lib/metreCatalogue.js';
import { SchemaPosition } from './Schema.jsx';
import { ChampToile } from './Toiles.jsx';
import { applicationDe } from '../../lib/toiles.js';
import { GROUPES_RAL, TEINTES_COURANTES, PLAXES, RAL_PAR_CODE, libelleRal, teinte } from '../../lib/ral.js';

const options = (o) => (o || []).map((x) => (Array.isArray(x) ? x : [x, x]));

/** Dictée vocale (navigateurs qui la proposent : Chrome, Edge, Safari récent) */
export function Dictee({ onTexte }) {
  const [actif, setActif] = useState(false);
  const rec = useRef(null);
  const Reco = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  useEffect(() => () => rec.current?.stop(), []);
  if (!Reco) return null;
  const basculer = () => {
    if (actif) { rec.current?.stop(); return; }
    const r = new Reco(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => { const t = [...e.results].slice(e.resultIndex).map((x) => x[0].transcript).join(' ').trim(); if (t) onTexte(t); };
    r.onend = () => setActif(false); r.onerror = () => setActif(false);
    rec.current = r; r.start(); setActif(true);
  };
  return <button type="button" className={`dictee ${actif ? 'actif' : ''}`} onClick={basculer} aria-label={actif ? 'Arrêter la dictée' : 'Dicter'} title={actif ? 'Arrêter la dictée' : 'Dicter au lieu de taper'}>{actif ? <MicOff size={16} /> : <Mic size={16} />}{actif ? ' J’écoute…' : ''}</button>;
}

/** Saisie d'une cote en mm, avec rappel en cm / m */
function ChampMm({ id, valeur, onChange, placeholder }) {
  const n = Number(valeur);
  return (
    <div className="champ-mm">
      <input id={id} inputMode="numeric" value={valeur ?? ''} onChange={(e) => onChange(e.target.value.replace(/[^\d,.-]/g, '').replace(',', '.'))} placeholder={placeholder || 'mm'} />
      <span className="champ-mm-unite">{valeur !== '' && valeur != null && !Number.isNaN(n) ? (n >= 1000 ? `${(n / 1000).toLocaleString('fr-FR')} m` : `${(n / 10).toLocaleString('fr-FR')} cm`) : 'mm'}</span>
    </div>
  );
}

/** Coloris : sélection dans le nuancier RAL complet (ou plaxé / autre teinte à saisir) */
const AUTRE = '__autre';
function codeDe(valeur) {
  const v = String(valeur || '');
  const c = v.match(/^RAL (\d{4})\b/)?.[1];
  if (c && RAL_PAR_CODE[c]) return c;
  if (PLAXES.some(([n]) => n === v)) return `p:${v}`;
  return v ? AUTRE : '';
}
export function ChampRal({ id, valeur, onChange }) {
  const [autre, setAutre] = useState(codeDe(valeur) === AUTRE);
  const code = autre ? AUTRE : codeDe(valeur);
  const hex = teinte(valeur);
  const choisir = (c) => {
    if (c === AUTRE) { setAutre(true); return; }
    setAutre(false);
    onChange(!c ? '' : c.startsWith('p:') ? c.slice(2) : libelleRal(c));
  };
  return (
    <div className="champ-ral">
      <span className="pastille-ral" style={{ background: hex || 'repeating-linear-gradient(45deg,#eee 0 4px,#fff 4px 8px)' }} />
      <div className="champ-ral-saisie">
        <select id={id} value={code} onChange={(e) => choisir(e.target.value)}>
          <option value="">— Choisir un coloris —</option>
          <optgroup label="Les plus courants">{TEINTES_COURANTES.map(([c, n]) => <option key={`c${c}`} value={c}>RAL {c} {n}</option>)}</optgroup>
          <optgroup label="Plaxés et effets">{PLAXES.map(([n]) => <option key={n} value={`p:${n}`}>{n}</option>)}</optgroup>
          {GROUPES_RAL.map(([g, liste]) => <optgroup key={g} label={`RAL — ${g}`}>{liste.map(([c, n]) => <option key={c} value={c}>RAL {c} {n}</option>)}</optgroup>)}
          <option value={AUTRE}>Autre teinte (à saisir)…</option>
        </select>
        {autre && <input value={valeur ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Teinte fournisseur, référence…" aria-label="Autre teinte" />}
      </div>
    </div>
  );
}
export function NuancierRal() { return null; }

/** Un champ du métré, rendu selon son type */
export function ChampMetre({ champ: champBrut, v, f, onChange, erreur }) {
  // Options dépendant des choix déjà faits (ex. positions de pose selon le produit)
  const champ = typeof champBrut.o === 'function' ? { ...champBrut, o: champBrut.o(v, f) } : champBrut;
  const id = `mt-${champ.k}`;
  const val = v[champ.k];
  const lab = libelle(champ, v, f);
  const set = (x) => onChange(champ.k, x);
  let saisie;
  // Sens d'ouverture d'une fenêtre : choix sur le dessin (évite toute confusion gauche / droite)
  if (champ.k === 'sens' && ['menuiserie', 'porte'].includes(f.groupe)) {
    saisie = (
      <div className="choix-ouverture choix-sens" role="radiogroup" aria-label={lab}>
        {options(champ.o).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={val === k} className={val === k ? 'choisi' : ''} onClick={() => set(k)}>
            <SchemaPosition ligne={{ famille: f.k, v: { ...v, sens: k, vantail_principal: undefined, petits_bois: '', fixe_lateral: 'non', allege_fixe: 'non', imposte: 'non', largeur_tableau: String(Math.min(1800, 600 * (Number(v.vantaux) || 1))), hauteur_tableau: '1250' } }} taille={84} cotes={false} legende={false} />
            <span>{l}</span>
          </button>
        ))}
      </div>
    );
    return (
      <div className={`champ champ-large ${erreur ? 'champ-erreur' : ''}`}>
        <span className="champ-label">{lab}{champ.req && <span className="obligatoire"> *</span>} <small className="discret">— vue {v.vue === 'exterieure' ? 'extérieure' : 'intérieure'}</small></span>
        {saisie}
      </div>
    );
  }
  switch (champ.t) {
    case 'choix':
      saisie = (
        <div className="choix-boutons" role="radiogroup" aria-label={lab}>
          {options(champ.o).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={val === k} className={val === k ? 'choisi' : ''} onClick={() => set(val === k ? '' : k)}>{l}</button>)}
        </div>
      );
      break;
    case 'ouverture':
      saisie = (
        <div className="choix-ouverture" role="radiogroup" aria-label={lab}>
          {options(champ.o).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={val === k} className={val === k ? 'choisi' : ''} onClick={() => set(k)}>
              <SchemaPosition ligne={{ famille: f.k, v: { vue: 'interieure', type_ouverture: k, vantaux: ['coulissant', 'levant_coulissant', 'galandage', 'oscillo_coulissant'].includes(k) ? '2' : '1', sens: 'tirant_g', largeur_tableau: k === 'accordeon' ? '1800' : '1000', hauteur_tableau: '1300' } }} taille={70} cotes={false} legende={false} />
              <span>{l}</span>
            </button>
          ))}
        </div>
      );
      break;
    case 'toile': saisie = <ChampToile valeur={val} onChange={set} application={applicationDe(f.k, v)} />; break;
    case 'liste':
      saisie = <select id={id} value={val ?? ''} onChange={(e) => set(e.target.value)}><option value="">— Choisir —</option>{options(champ.o).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
      break;
    case 'multi': {
      const liste = Array.isArray(val) ? val : [];
      saisie = (
        <div className="puces-choix">
          {options(champ.o).map(([k, l]) => <button key={k} type="button" aria-pressed={liste.includes(k)} className={liste.includes(k) ? 'choisi' : ''} onClick={() => set(liste.includes(k) ? liste.filter((x) => x !== k) : [...liste, k])}>{l}</button>)}
        </div>
      );
      break;
    }
    case 'mm': saisie = <ChampMm id={id} valeur={val} onChange={set} placeholder={champ.placeholder} />; break;
    case 'nombre': saisie = <input id={id} inputMode="decimal" value={val ?? ''} onChange={(e) => set(e.target.value.replace(/[^\d,.]/g, '').replace(',', '.'))} />; break;
    case 'ral': saisie = <ChampRal id={id} valeur={val} onChange={set} />; break;
    case 'zone': saisie = <div className="avec-dictee"><textarea id={id} rows={3} value={val ?? ''} onChange={(e) => set(e.target.value)} /><Dictee onTexte={(t) => set(`${val ? `${val} ` : ''}${t}`)} /></div>; break;
    default: {
      const sugg = typeof champ.suggestions === 'function' ? champ.suggestions(f) : [];
      saisie = <>
        <input id={id} value={val ?? ''} onChange={(e) => set(e.target.value)} placeholder={champ.placeholder} list={sugg.length ? `${id}-liste` : undefined} />
        {sugg.length > 0 && <datalist id={`${id}-liste`}>{sugg.map((s) => <option key={s} value={s} />)}</datalist>}
      </>;
    }
  }
  const large = champ.t === 'ouverture' || champ.t === 'toile' || (['choix', 'multi', 'zone'].includes(champ.t) && (options(champ.o).length > 3 || champ.t !== 'choix'));
  return (
    <div className={`champ ${large ? 'champ-large' : ''} ${erreur ? 'champ-erreur' : ''}`}>
      <label className="champ-label" htmlFor={id}>{lab}{champ.req && <span className="obligatoire" aria-label="obligatoire"> *</span>}</label>
      {saisie}
    </div>
  );
}
