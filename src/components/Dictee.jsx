// Dictée vocale : un micro à côté d'une zone de texte, le texte dicté s'ajoute à la suite.
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { ponctuer } from '../lib/dicteeChamps.js';

const Reco = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const dicteeDisponible = () => !!Reco;

/** `valeur` = texte actuel, `onChange(nouveauTexte)` reçoit le texte complété */
export default function Dictee({ valeur, onChange, className = '' }) {
  const [ecoute, setEcoute] = useState(false);
  const [provisoire, setProvisoire] = useState('');
  const reco = useRef(null);
  const base = useRef('');
  const valeurRef = useRef(valeur);
  valeurRef.current = valeur;
  useEffect(() => () => reco.current?.abort(), []);
  if (!Reco) return null;

  const demarrer = () => {
    const r = new Reco();
    r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true;
    base.current = valeurRef.current || '';
    let acquis = '';
    r.onresult = (e) => {
      let inter = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) acquis += t; else inter += t;
      }
      const sep = base.current && !/\s$/.test(base.current) ? ' ' : '';
      const texte = (acquis.trim() ? sep + ponctuer(acquis.trim()) : '');
      onChange(base.current + texte);
      setProvisoire(inter);
    };
    r.onend = () => { setEcoute(false); setProvisoire(''); };
    r.onerror = () => { setEcoute(false); setProvisoire(''); };
    reco.current = r;
    r.start(); setEcoute(true);
  };
  const arreter = () => reco.current?.stop();

  return (
    <span className={`dictee ${ecoute ? 'ecoute' : ''} ${className}`}>
      <button type="button" className="dictee-btn" onClick={ecoute ? arreter : demarrer} aria-pressed={ecoute}
        title={ecoute ? 'Arrêter la dictée' : 'Dicter au micro'} aria-label={ecoute ? 'Arrêter la dictée' : 'Dicter au micro'}>
        {ecoute ? <Square size={14} /> : <Mic size={18} />}
      </button>
      {ecoute && <span className="dictee-direct" aria-live="polite">{provisoire || 'Je vous écoute…'}</span>}
    </span>
  );
}

