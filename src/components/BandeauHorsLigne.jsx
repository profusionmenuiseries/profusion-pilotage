import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';

/** Bandeau discret quand l'appareil n'a plus de réseau */
export default function BandeauHorsLigne() {
  const { estTerrain } = useAuth();
  const [enLigne, setEnLigne] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const on = () => setEnLigne(true), off = () => setEnLigne(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (enLigne) return null;
  return (
    <div className="bandeau bandeau-alerte" role="status" style={{ marginBottom: 12 }}>
      <WifiOff size={16} />
      <span><b>Pas de réseau.</b> {estTerrain ? '« Ma journée » reste consultable ; les photos prises sont envoyées au retour de la connexion.' : 'Les modifications ne peuvent pas être enregistrées pour le moment.'}</span>
    </div>
  );
}
