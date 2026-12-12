import { useEffect, useState } from 'react';
import { Sun, Cloud, CloudRain, CloudSnow, CloudLightning, CloudFog, Snowflake, Wind, AlertTriangle } from 'lucide-react';
import { appelerFonction } from '../lib/supabase.js';
import { isoJour } from '../lib/format.js';

/** Prévisions de la société (14 jours), chargées une fois par session et partagées entre les écrans */
let cache = null;
export function useMeteo(actif = true) {
  const [m, setM] = useState(cache);
  useEffect(() => {
    if (!actif || cache) return;
    let vivant = true;
    appelerFonction('meteo', {}).then((r) => { cache = { jours: r?.jours || [], vigilance: r?.vigilance || [], raison: r?.raison || null }; if (vivant) setM(cache); }).catch(() => { if (vivant) setM({ jours: [], raison: 'Météo indisponible' }); });
    return () => { vivant = false; };
  }, [actif]);
  return m;
}

export const meteoDu = (meteo, date) => (meteo?.jours || []).find((j) => j.date === isoJour(new Date(date)));

/** Vigilance Météo-France (jaune et plus) en cours au moment donné, pour le département de la société */
export const vigilanceDu = (meteo, date) => {
  const t = new Date(date).getTime();
  return (meteo?.vigilance || []).find((v) => v.niveau >= 2 && new Date(v.debut).getTime() <= t && t < new Date(v.fin).getTime()) || null;
};
const TEINTE = { 2: '#F2C200', 3: '#F08A00', 4: '#D7191C' };
function BandeauVigilance({ vigilance }) {
  const actives = (vigilance || []).filter((v) => v.niveau >= 2);
  if (!actives.length) return null;
  return actives.map((v) => (
    <div key={v.debut} role="alert" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0', padding: '6px 10px', borderRadius: 8, borderLeft: `5px solid ${TEINTE[v.niveau]}`, background: 'var(--fond-doux, #f4f6f7)', fontSize: 13 }}>
      <AlertTriangle size={16} color={TEINTE[v.niveau]} />
      <span><b>Vigilance {v.couleur} Météo-France</b> {v.echeance === 'J1' ? 'demain' : 'aujourd’hui'}{v.phenomenes?.length ? ` : ${v.phenomenes.join(', ')}` : ''}</span>
    </div>
  ));
}

const ICONES = [[[0, 1], Sun], [[2, 3], Cloud], [[45, 48], CloudFog], [[51, 67], CloudRain], [[71, 77], CloudSnow], [[80, 82], CloudRain], [[85, 86], CloudSnow], [[95, 99], CloudLightning]];
function Icone({ code, size = 16 }) {
  const I = ICONES.find(([[a, b]]) => code >= a && code <= b)?.[1] || Cloud;
  return <I size={size} aria-hidden />;
}

/** Bande météo au-dessus du planning : un jour = icône, min/max, et alerte pose (gel, pluie, vent) */
export function BandeMeteo({ jours }) {
  const meteo = useMeteo(true);
  if (!meteo) return null;
  if (!meteo.jours.length) return meteo.raison ? <p className="discret" style={{ margin: '6px 0' }}>{meteo.raison}</p> : null;
  const liste = jours.map((d) => ({ d, j: meteoDu(meteo, d) })).filter((x) => x.j);
  if (!liste.length) return <BandeauVigilance vigilance={meteo.vigilance} />;
  return (<>
    <BandeauVigilance vigilance={meteo.vigilance} />
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${liste.length}, minmax(0, 1fr))`, gap: 4, margin: '6px 0' }} aria-label="Météo à l’adresse de la société">
      {liste.map(({ d, j }) => {
        const alerte = j.alertes?.length > 0;
        return (
          <div key={j.date} title={alerte ? j.alertes.join('\n') : 'Aucune alerte pour la pose'}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '4px 6px', borderRadius: 8, fontSize: 12, background: alerte ? 'rgba(233,26,26,.08)' : 'var(--fond-doux, #f4f6f7)', border: alerte ? '1px solid rgba(233,26,26,.35)' : '1px solid transparent' }}>
            <span className="discret">{new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}</span>
            <Icone code={j.code} />
            <span>{Math.round(j.tmin)}° / {Math.round(j.tmax)}°</span>
            {j.tmin < 5 && <Snowflake size={14} aria-label="Gel" />}
            {j.rafales >= 60 && <Wind size={14} aria-label="Vent fort" />}
            {alerte && <AlertTriangle size={14} color="#c62828" aria-label="Alerte pose" />}
          </div>
        );
      })}
    </div>
  </>);
}
