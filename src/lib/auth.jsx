import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, COLS_PROFIL } from './supabase.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profil, setProfil] = useState(null);
  const [equipe, setEquipe] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recuperation, setRecuperation] = useState(false);
  const [agences, setAgences] = useState([]);
  // Identité de l'entreprise de l'utilisateur (raison sociale, logo) : affichée dans l'appli et sur les documents
  const [identite, setIdentite] = useState(null);
  // null = jamais choisi : on affiche par défaut la société de l'utilisateur (pas toutes les sociétés mélangées)
  const [agenceActive, setAgenceActiveEtat] = useState(() => { try { return localStorage.getItem('lms-agence-v2'); } catch { return null; } });
  // Le choix d'agence est aussi enregistré côté base : la sécurité (RLS) ne renvoie alors QUE les données de cette agence
  const setAgenceActive = async (v) => {
    try { localStorage.setItem('lms-agence-v2', v); } catch { /* */ }
    await supabase.rpc('choisir_agence_vue', { p_agence: v || null }).then(() => null, () => null);
    // L'équipe affichée est celle de l'agence choisie
    const { data: all } = await supabase.from('profils').select(COLS_PROFIL).order('prenom');
    if (all) setEquipe(all);
    setAgenceActiveEtat(v);
    window.dispatchEvent(new Event('lms:maj'));
  };

  const chargerProfil = useCallback(async (sess) => {
    if (!sess) { setProfil(null); setEquipe([]); setChargement(false); return; }
    const { data: p, error } = await supabase.from('profils').select(COLS_PROFIL).eq('id', sess.user.id).maybeSingle();
    if (error) {
      // Erreur passagère ou ancienne version en cache : on recharge une seule fois au lieu d'afficher « compte en attente »
      let deja = false; try { deja = sessionStorage.getItem('lms-recharge') === '1'; sessionStorage.setItem('lms-recharge', '1'); } catch { /* */ }
      if (!deja) { window.location.reload(); return; }
    } else { try { sessionStorage.removeItem('lms-recharge'); } catch { /* */ } }
    setProfil(p || null);
    if (p?.actif) {
      // Aligne la base sur l'agence choisie sur cet appareil (sinon : la sienne) AVANT de charger quoi que ce soit
      if (p.admin_reseau || p.role === 'direction') {
        let choix = null; try { choix = localStorage.getItem('lms-agence-v2'); } catch { /* */ }
        const voulue = choix === null ? p.agence_id : choix;
        await supabase.rpc('choisir_agence_vue', { p_agence: voulue || null }).then(() => null, () => null);
      }
      const [{ data: all }, { data: ag }] = await Promise.all([
        supabase.from('profils').select(COLS_PROFIL).order('prenom'),
        supabase.from('agences').select('*').order('nom'),
      ]);
      setEquipe(all || []);
      setAgences(ag || []);
      if (p.agence_id) {
        const { data: id } = await supabase.rpc('identite_agence', { p_agence: p.agence_id }).then((r) => r, () => ({ data: null }));
        setIdentite(Array.isArray(id) ? id[0] || null : id || null);
      }

    }
    setChargement(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); chargerProfil(data.session); });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setSession(s);
      if (evt === 'PASSWORD_RECOVERY') setRecuperation(true);
      if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') chargerProfil(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [chargerProfil]);

  const valeur = useMemo(() => {
    const role = profil?.role;
    // Plusieurs agences visibles : direction, ou personne du siège (sans agence)
    const multiAgences = agences.length > 1; // réseau, ou direction d'une société à plusieurs agences
    const agenceCourante = multiAgences ? (agenceActive === null ? (profil?.agence_id || '') : agenceActive) : '';
    const actifs = equipe.filter((e) => e.actif && (!agenceCourante || e.agence_id === agenceCourante || !e.agence_id));
    return {
      session, profil, equipe, actifs, chargement, role, recuperation, agences, identite, multiAgences, agenceActive: agenceCourante, setAgenceActive,
      /** Filtre une liste selon l'agence choisie (les éléments sans agence restent visibles) */
      parAgence: (liste, cle = 'agence_id') => (!agenceCourante ? liste : (liste || []).filter((x) => !x[cle] || x[cle] === agenceCourante)),
      nomAgence: (id) => agences.find((a) => a.id === id)?.nom || '', finRecuperation: () => setRecuperation(false),
      recharger: () => chargerProfil(session),
      estDirection: role === 'direction',
      estReseau: !!profil?.admin_reseau && !!profil?.actif,
      estGestion: role === 'direction' || role === 'responsable',
      voitTout: ['direction', 'responsable', 'administration'].includes(role),
      voitChiffres: role === 'direction' || (!!profil?.acces_chiffres && !!profil?.actif),
      voitFinances: role === 'direction' || (!!profil?.acces_chiffres && !!profil?.actif),
      estTerrain: role === 'poseur' || role === 'metreur' || role === 'sous_traitant',
      estSousTraitant: role === 'sous_traitant',
      peutCreerClient: ['direction', 'responsable', 'administration', 'commercial'].includes(role),
      parId: Object.fromEntries(equipe.map((e) => [e.id, e])),
      deconnexion: () => supabase.auth.signOut(),
    };
  }, [session, profil, equipe, chargement, chargerProfil, recuperation, agences, agenceActive, identite]);

  return <AuthCtx.Provider value={valeur}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
