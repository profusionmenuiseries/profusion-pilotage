import { useCallback, useEffect, useRef, useState } from 'react';
import { traduireErreur } from './supabase.js';

/**
 * Charge des données avec une fonction asynchrone ; expose recharger().
 * deps : relance le chargement quand elles changent.
 */
export function useDonnees(fn, deps = []) {
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [chargement, setChargement] = useState(true);
  const ref = useRef(fn);
  ref.current = fn;
  const charger = useCallback(async () => {
    setChargement(true);
    try { setData(await ref.current()); setErreur(null); }
    catch (e) { setErreur(traduireErreur(e)); }
    finally { setChargement(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { charger(); }, [charger]);
  return { data, erreur, chargement, recharger: charger, setData };
}

export function useMedia(query) {
  const [ok, setOk] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const f = () => setOk(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return ok;
}
