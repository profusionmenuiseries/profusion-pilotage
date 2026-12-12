import { useState } from 'react';
import { Clock } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from './ui.jsx';
import { positionTelephone, geocoder, dureeTrajet, heureArrivee, messageArrivee, lienSms, arrondi5 } from '../lib/arrivee.js';

const avecDelai = (p, ms = 10000) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('Délai dépassé')), ms))]);

/** Un appui : calcule l'heure d'arrivée depuis la position du téléphone et ouvre un SMS prêt à envoyer au client. */
export default function BoutonArrivee({ telephone, adresse, lat, lng, agenceId, className = 'btn btn-valider' }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [calcul, setCalcul] = useState(false);
  if (!telephone || !(adresse || (lat && lng))) return null;

  const envoyer = async () => {
    setCalcul(true);
    let heure = null;
    try {
      const [ici, la] = await Promise.all([
        positionTelephone(),
        lat && lng ? Promise.resolve({ lat, lng }) : avecDelai(geocoder(adresse)),
      ]);
      if (!la) throw new Error('Adresse introuvable');
      heure = heureArrivee(new Date(), await avecDelai(dureeTrajet(ici, la)));
    } catch (err) {
      const min = Number(window.prompt(`${err.message}.\nDans combien de minutes pensez-vous arriver ?`, '20'));
      if (min > 0) heure = arrondi5(new Date(Date.now() + min * 60000));
    }
    let societe = '';
    try {
      const { data } = await supabase.from('agences').select('societes(nom)').eq('id', agenceId || profil.agence_id).maybeSingle();
      societe = data?.societes?.nom || '';
    } catch { /* message sans nom de société */ }
    setCalcul(false);
    if (!heure) return;
    toast(`Arrivée estimée vers ${heure.getHours()}h${String(heure.getMinutes()).padStart(2, '0')}`);
    window.location.href = lienSms(telephone, messageArrivee({ prenom: profil.prenom, societe, heure }));
  };

  return (
    <button type="button" className={className} onClick={envoyer} disabled={calcul}>
      <Clock size={16} /> {calcul ? 'Calcul du trajet…' : 'Prévenir de mon arrivée'}
    </button>
  );
}
