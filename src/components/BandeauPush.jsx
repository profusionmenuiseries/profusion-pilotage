// Invite à activer les notifications sur l'appareil (messages du chat, SAV urgents, tâches…)
import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { etatPush, activerPush } from '../lib/push.js';
import { useAuth } from '../lib/auth.jsx';
import { Bouton, useToast } from './ui.jsx';

const CLE = 'lms-push-plus-tard';
const estIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installee = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export default function BandeauPush({ toujours = false }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [etat, setEtat] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [masque, setMasque] = useState(() => { if (toujours) return false; try { return Number(localStorage.getItem(CLE) || 0) > Date.now(); } catch { return false; } });
  useEffect(() => { etatPush().then(setEtat).catch(() => setEtat('indisponible')); }, []);
  if (masque || !etat || etat === 'actif' || etat === '...') return null;
  const iosAInstaller = etat === 'indisponible' && estIos() && !installee();
  if (etat === 'indisponible' && !iosAInstaller) return null;
  const plusTard = () => { try { localStorage.setItem(CLE, String(Date.now() + (etat === 'refuse' ? 30 : 7) * 86400000)); } catch { /* */ } setMasque(true); };
  const activer = async () => {
    setEnvoi(true);
    try { await activerPush(profil.id); setEtat('actif'); toast('Notifications activées sur cet appareil'); }
    catch (e) { toast(e.message, 'erreur'); etatPush().then(setEtat).catch(() => {}); }
    setEnvoi(false);
  };
  return (
    <div className="bandeau-push" role="status">
      <BellRing size={20} />
      <span>
        {iosAInstaller ? <>Pour être prévenu des messages sur cet iPhone : touchez <strong>Partager</strong> puis <strong>« Sur l’écran d’accueil »</strong>, ouvrez l’appli depuis la nouvelle icône, puis activez les notifications.</>
          : etat === 'refuse' ? <>Les notifications sont bloquées pour cette appli. Autorisez-les dans les réglages du téléphone (ou du navigateur) pour être prévenu des messages.</>
          : <>Activez les notifications sur cet appareil pour être prévenu des messages du chat, des SAV urgents et des tâches.</>}
      </span>
      {etat === 'inactif' && <Bouton variante="soleil" taille="petit" onClick={activer} chargement={envoi}>Activer</Bouton>}
      {!toujours && <button className="icone-btn" onClick={plusTard} aria-label="Plus tard" title="Plus tard"><X size={16} /></button>}
    </div>
  );
}
