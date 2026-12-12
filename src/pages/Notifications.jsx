import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { etatPush, activerPush, desactiverPush } from '../lib/push.js';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateHeureFr } from '../lib/format.js';
import { Bouton, Chargement, EnTete, Vide, useToast } from '../components/ui.jsx';

export default function Notifications() {
  const { profil } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, chargement, recharger } = useDonnees(() => q(supabase.from('notifications').select('*').eq('user_id', profil.id).order('created_at', { ascending: false }).limit(200)), [profil.id]);
  useEffect(() => { const t = setInterval(recharger, 30000); return () => clearInterval(t); }, [recharger]);
  const maj = () => { recharger(); window.dispatchEvent(new Event('lms:notifs')); };
  const ouvrir = async (n) => {
    if (!n.lu) await supabase.from('notifications').update({ lu: true }).eq('id', n.id);
    maj(); if (n.lien) nav(n.lien);
  };
  const toutLu = async () => { try { await q(supabase.from('notifications').update({ lu: true }).eq('user_id', profil.id).eq('lu', false)); maj(); } catch (e) { toast(e.message, 'erreur'); } };
  const vider = async () => { try { await q(supabase.from('notifications').delete().eq('user_id', profil.id).eq('lu', true)); maj(); toast('Notifications lues supprimées'); } catch (e) { toast(e.message, 'erreur'); } };
  if (chargement && !data) return <Chargement />;
  return (
    <div>
      <EnTete titre="Notifications">
        <Bouton variante="secondaire" icone={CheckCheck} onClick={toutLu}>Tout marquer comme lu</Bouton>
        <Bouton variante="fantome" icone={Trash2} onClick={vider}>Effacer les lues</Bouton>
      </EnTete>
      <BlocPush />
      <div className="carte" style={{ padding: '4px 14px' }}>
        {(data || []).length === 0 ? <Vide icone={Bell} titre="Aucune notification" texte="Vous serez prévenu ici des tâches attribuées, SAV urgents, interventions terminées et commentaires." /> : (
          <div className="liste">
            {data.map((n) => (
              <button key={n.id} className="ligne" onClick={() => ouvrir(n)} style={n.lu ? { opacity: .6 } : null}>
                <span className="feu" style={{ background: n.lu ? 'transparent' : 'var(--soleil)' }} />
                <div className="ligne-corps"><div className="ligne-titre">{n.titre}</div><div className="ligne-meta"><span>{n.message}</span><span>{dateHeureFr(n.created_at)}</span></div></div>
              </button>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}

function BlocPush() {
  const { profil } = useAuth();
  const toast = useToast();
  const [etat, setEtat] = useState('...');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { etatPush().then(setEtat).catch(() => setEtat('indisponible')); }, []);
  const activer = async () => {
    setEnvoi(true);
    try { await activerPush(profil.id); setEtat('actif'); toast('Notifications activées sur cet appareil'); }
    catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const couper = async () => { await desactiverPush(); setEtat('inactif'); toast('Notifications désactivées sur cet appareil'); };
  return (
    <div className="bandeau bandeau-info" style={{ justifyContent: 'space-between' }}>
      <span><Smartphone size={18} /> {etat === 'actif' ? 'Notifications activées sur cet appareil.' : etat === 'refuse' ? 'Notifications bloquées dans les réglages du navigateur.' : etat === 'indisponible' ? 'Sur iPhone : ajoutez l’application à l’écran d’accueil (Partager → Sur l’écran d’accueil), puis ouvrez-la depuis l’icône pour activer les notifications.' : 'Recevez les alertes (SAV urgent, tâche attribuée, chantier demain…) directement sur cet appareil.'}</span>
      {etat === 'inactif' && <Bouton variante="soleil" onClick={activer} chargement={envoi}>Activer sur cet appareil</Bouton>}
      {etat === 'actif' && <Bouton variante="secondaire" onClick={couper}>Désactiver</Bouton>}
    </div>
  );
}
