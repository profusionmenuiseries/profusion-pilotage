import { useEffect, useState } from 'react';
import { Play, Square, Timer } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { Bouton, useToast } from './ui.jsx';

const duree = (debut) => {
  const s = Math.max(0, Math.floor((Date.now() - new Date(debut).getTime()) / 1000));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

/** Chronomètre en cours de l'utilisateur (un seul à la fois) */
export function useChronoActif() {
  const { profil } = useAuth();
  const d = useDonnees(() => q(supabase.from('temps_chantier').select('*, chantiers(numero, intitule), sav(numero)').eq('user_id', profil.id).is('fin', null).order('debut', { ascending: false }).limit(1)).then((r) => r[0] || null), [profil.id]);
  useEffect(() => { const f = () => d.recharger(); window.addEventListener('lms:chrono', f); return () => window.removeEventListener('lms:chrono', f); }, [d.recharger]);
  return d;
}

export function Chrono({ chantierId, savId, libelle }) {
  const { profil } = useAuth();
  const toast = useToast();
  const { data: actif, recharger } = useChronoActif();
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const ici = actif && ((chantierId && actif.chantier_id === chantierId) || (savId && actif.sav_id === savId));

  const demarrer = async () => {
    try {
      if (actif) await q(supabase.from('temps_chantier').update({ fin: new Date().toISOString() }).eq('id', actif.id));
      await q(supabase.from('temps_chantier').insert({ user_id: profil.id, chantier_id: chantierId || null, sav_id: savId || null, debut: new Date().toISOString() }));
      toast(actif ? 'Chronomètre précédent arrêté, nouveau démarré' : 'Chronomètre démarré');
      recharger(); window.dispatchEvent(new Event('lms:chrono'));
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const arreter = async () => {
    try {
      await q(supabase.from('temps_chantier').update({ fin: new Date().toISOString() }).eq('id', actif.id));
      toast(`Temps enregistré : ${duree(actif.debut)}`); recharger(); window.dispatchEvent(new Event('lms:chrono')); window.dispatchEvent(new Event('lms:maj'));
    } catch (e) { toast(e.message, 'erreur'); }
  };

  if (!chantierId && !savId) {
    if (!actif) return null;
    return (
      <div className="bandeau bandeau-info" style={{ justifyContent: 'space-between' }}>
        <span><Timer size={18} /> Chrono en cours : <strong>{actif.chantiers?.numero || actif.sav?.numero || (actif.chantier_id ? 'chantier' : 'SAV')}</strong> <span className="chrono">{duree(actif.debut)}</span></span>
        <Bouton variante="primaire" icone={Square} onClick={arreter}>Arrêter</Bouton>
      </div>
    );
  }
  return ici ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span className="chrono">{duree(actif.debut)}</span>
      <Bouton variante="primaire" icone={Square} onClick={arreter}>Arrêter le chrono</Bouton>
    </div>
  ) : (
    <Bouton variante="soleil" icone={Play} onClick={demarrer}>{libelle || 'Démarrer le chrono'}</Bouton>
  );
}
