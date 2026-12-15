import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, COLS_PROFIL } from './supabase.js';
import { erreurReseau, memoriserProfil, relireProfil, effacerHorsLigne } from './horsLigne.js';

const AuthCtx = createContext(null);
// Arrivée par un lien d'invitation ou de mot de passe oublié : la personne choisit d'abord son mot de passe
// (lu au chargement, avant que la session ne soit tirée de l'adresse)
const LIEN_MOT_DE_PASSE = typeof window !== 'undefined' && /type=(invite|recovery)/.test(window.location.hash || '');

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profil, setProfil] = useState(null);
  const [equipe, setEquipe] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [recuperation, setRecuperation] = useState(LIEN_MOT_DE_PASSE);
  const [agences, setAgences] = useState([]);
  // Identité de l'entreprise de l'utilisateur (raison sociale, logo) : affichée dans l'appli et sur les documents
  const [identite, setIdentite] = useState(null);
  // Ouvert sans réseau à partir de la copie gardée sur l'appareil (comptes terrain uniquement)
  const [horsLigne, setHorsLigne] = useState(false);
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
    if (error && erreurReseau(error)) {
      const copie = relireProfil(sess.user.id);
      if (copie) { setProfil(copie.profil); setEquipe(copie.equipe || []); setHorsLigne(true); setChargement(false); return; }
    }
    setHorsLigne(false);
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
      memoriserProfil(p, all || []);
      if (p.agence_id) {
        const { data: id } = await supabase.rpc('identite_agence', { p_agence: p.agence_id }).then((r) => r, () => ({ data: null }));
        setIdentite(Array.isArray(id) ? id[0] || null : id || null);
      }

    }
    if (!p?.actif) effacerHorsLigne();
    setChargement(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); chargerProfil(data.session); });
    const { data: sub } = supabase.auth.onAuthStateChange((evt, s) => {
      setSession(s);
      if (evt === 'PASSWORD_RECOVERY') setRecuperation(true);
      if (evt === 'SIGNED_OUT') effacerHorsLigne();
      if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT' || evt === 'USER_UPDATED') chargerProfil(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [chargerProfil]);

  // Retour du réseau : on recharge le compte et les écrans avec les données à jour
  useEffect(() => {
    const f = () => { if (horsLigne) chargerProfil(session).then(() => window.dispatchEvent(new Event('lms:maj'))); else window.dispatchEvent(new Event('lms:maj')); };
    window.addEventListener('online', f);
    return () => window.removeEventListener('online', f);
  }, [horsLigne, session, chargerProfil]);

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
      deconnexion: () => { effacerHorsLigne(); return supabase.auth.signOut(); },
      horsLigne,
    };
  }, [session, profil, equipe, chargement, chargerProfil, recuperation, agences, agenceActive, identite, horsLigne]);

  return <AuthCtx.Provider value={valeur}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
