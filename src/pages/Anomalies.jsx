import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useDonnees } from '../lib/hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { EnTete, Badge, Chargement, Erreur, Vide } from '../components/ui.jsx';

/** Anomalies de la chaîne commande → livraison → pose → réception → SAV, avec l'action à mener (calculées par la base, société par société) */
export default function Anomalies() {
  const { agenceActive } = useAuth();
  const [filtre, setFiltre] = useState('');
  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.rpc('anomalies_operations')), [agenceActive]);
  const liste = useMemo(() => (data || []).slice().sort((a, b) => (a.gravite === b.gravite ? String(a.depuis || '').localeCompare(String(b.depuis || '')) : a.gravite === 'rouge' ? -1 : 1)), [data]);
  const types = useMemo(() => Object.entries(liste.reduce((m, x) => ({ ...m, [x.type]: (m[x.type] || 0) + 1 }), {})), [liste]);
  const affichees = filtre ? liste.filter((x) => x.type === filtre) : liste;
  const rouges = liste.filter((x) => x.gravite === 'rouge').length;
  return (
    <div className="pile">
      <EnTete titre="Anomalies" sousTitre="Ce qui bloque ou risque de bloquer un chantier, et l’action à mener pour chacun." />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : liste.length === 0 ? (
        <Vide icone={CheckCircle2} titre="Aucune anomalie" texte="Commandes, ARC, livraisons, poses, PV et SAV : tout est dans les temps." />
      ) : (
        <>
          <Badge ton={rouges ? 'rouge' : 'orange'}><AlertTriangle size={12} /> {liste.length} anomalie(s){rouges ? `, dont ${rouges} urgente(s)` : ''}</Badge>
          <div className="puces-choix">
            <button className={!filtre ? 'choisi' : ''} onClick={() => setFiltre('')}>Toutes</button>
            {types.map(([t, n]) => <button key={t} className={filtre === t ? 'choisi' : ''} onClick={() => setFiltre(filtre === t ? '' : t)}>{t} ({n})</button>)}
          </div>
          <div className="carte" style={{ padding: 0 }}>
            {affichees.map((a, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 16px', borderTop: i ? '1px solid var(--ligne)' : 0, flexWrap: 'wrap' }}>
                <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, flex: 'none', background: a.gravite === 'rouge' ? 'var(--rouge)' : 'var(--orange)' }} />
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{a.type}</div>
                  <div className="discret">{a.message}</div>
                </div>
                <Link to={a.lien} className="btn btn-secondaire btn-petit" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', textDecoration: 'none' }}>
                  {a.action} <ArrowRight size={14} />
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
