import { useMemo, useState } from 'react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, nombre } from '../lib/format.js';
import { TYPES_SAV } from '../lib/constantes.js';
import { statistiquesSav } from '../lib/savStats.js';
import { exporterCsv } from '../lib/donnees.js';
import { Bouton, Onglets, Vide } from './ui.jsx';
import { Download } from 'lucide-react';

const PERIODES = [['3m', '3 derniers mois'], ['12m', '12 derniers mois'], ['annee', 'Depuis janvier'], ['tout', 'Tout']];
const NOMS_MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Barre horizontale proportionnelle, pour lire le tableau d'un coup d'œil */
function Barre({ valeur, max, ton = 'var(--primaire, #2563eb)' }) {
  const pct = max ? Math.max(2, Math.round((valeur / max) * 100)) : 0;
  return <div style={{ background: 'var(--fond-discret, #eef1f5)', borderRadius: 4, height: 8, minWidth: 80 }}><div style={{ width: `${pct}%`, background: ton, height: 8, borderRadius: 4 }} /></div>;
}

function Tableau({ lignes, voitChiffres, avecTaux }) {
  if (!lignes.length) return <Vide titre="Aucun SAV sur la période" />;
  const max = Math.max(...lignes.map((l) => l.nombre));
  return (
    <div className="table-zone">
      <table>
        <thead><tr>
          <th></th><th className="num">SAV</th><th style={{ width: '22%' }}></th>
          {avecTaux && <th className="num" title="Nombre de SAV pour 100 commandes passées chez ce fournisseur sur la même période">Pour 100 commandes</th>}
          <th className="num">En cours</th><th className="num" title="Entre la déclaration et la résolution">Délai moyen</th>
          {voitChiffres && <><th className="num">Coût total</th><th className="num">Pris en charge fournisseur</th><th className="num">Reste à notre charge</th></>}
        </tr></thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.cle}>
              <td><strong>{l.libelle}</strong></td>
              <td className="num">{l.nombre}</td>
              <td><Barre valeur={l.nombre} max={max} /></td>
              {avecTaux && <td className="num">{l.tauxPour100 === null ? <span className="discret">—</span> : `${nombre(l.tauxPour100)}`}</td>}
              <td className="num">{l.ouverts || <span className="discret">0</span>}</td>
              <td className="num">{l.delaiMoyen === null ? <span className="discret">—</span> : `${nombre(l.delaiMoyen)} j`}</td>
              {voitChiffres && <><td className="num">{euro(l.coutTotal)}</td><td className="num">{euro(l.priseEnCharge)}</td><td className="num"><strong>{euro(l.resteEntreprise)}</strong></td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Onglet « Statistiques » de la liste SAV. `savs` : liste déjà filtrée sur la société affichée. */
export function SavStatistiques({ savs }) {
  const { voitChiffres, parAgence, agenceActive } = useAuth();
  const [periode, setPeriode] = useState('12m');
  const [axe, setAxe] = useState('fournisseur');
  // Commandes, pour rapporter le nombre de SAV au volume commandé chez chaque fournisseur
  const { data: commandes } = useDonnees(async () => {
    const l = await q(supabase.from('commandes').select('agence_id, date_commande, fournisseurs(nom)').not('date_commande', 'is', null).limit(10000)).catch(() => []);
    return l.map((c) => ({ agence_id: c.agence_id, date_commande: c.date_commande, fournisseur_nom: c.fournisseurs?.nom }));
  }, []);

  const st = useMemo(() => statistiquesSav(savs, { periode, commandes: parAgence(commandes || []), labelCause: (t) => TYPES_SAV[t] || 'À déterminer' }), [savs, periode, commandes, agenceActive]);
  const maxMois = Math.max(1, ...st.mois.map((m) => m.nombre));
  const lignes = axe === 'fournisseur' ? st.parFournisseur : axe === 'cause' ? st.parCause : st.parProduit;
  const pire = st.parFournisseur.find((f) => f.tauxPour100 !== null && f.commandes >= 5);

  const exporter = () => exporterCsv(`sav-par-${axe}.csv`, [
    ['Libellé', 'libelle'], ['SAV', 'nombre'], ...(axe === 'fournisseur' ? [['Commandes', 'commandes'], ['SAV pour 100 commandes', 'tauxPour100']] : []),
    ['En cours', 'ouverts'], ['Délai moyen (j)', 'delaiMoyen'],
    ...(voitChiffres ? [['Coût total', 'coutTotal'], ['Pris en charge fournisseur', 'priseEnCharge'], ['Reste à notre charge', 'resteEntreprise']] : []),
  ], lignes);

  return (
    <div className="pile">
      <div className="filtres" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label="Période">
          {PERIODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Bouton variante="secondaire" icone={Download} onClick={exporter}>Export Excel</Bouton>
      </div>

      <div className="kpis">
        <div className="kpi"><span className="kpi-label">SAV sur la période</span><span className="kpi-valeur">{st.total.nombre}</span></div>
        <div className="kpi"><span className="kpi-label">Délai moyen de résolution</span><span className="kpi-valeur">{st.total.delaiMoyen === null ? '—' : `${nombre(st.total.delaiMoyen)} j`}</span></div>
        {voitChiffres && <div className="kpi"><span className="kpi-label">Reste à notre charge</span><span className="kpi-valeur">{euro(st.total.resteEntreprise)}</span><span className="kpi-detail">dont {euro(st.total.priseEnCharge)} pris en charge par les fournisseurs</span></div>}
        {pire && <div className={`kpi ${pire.tauxPour100 >= 10 ? 'kpi-rouge' : ''}`}><span className="kpi-label">Fournisseur le plus concerné</span><span className="kpi-valeur" style={{ fontSize: '1.1rem' }}>{pire.libelle}</span><span className="kpi-detail">{nombre(pire.tauxPour100)} SAV pour 100 commandes</span></div>}
      </div>

      <div className="carte">
        <h3 style={{ marginTop: 0 }}>Évolution sur 12 mois</h3>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120 }} role="img" aria-label="Nombre de SAV déclarés par mois sur les 12 derniers mois">
          {st.mois.map((m) => (
            <div key={m.mois} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }} title={`${m.nombre} SAV`}>
              <span style={{ fontSize: 11 }}>{m.nombre || ''}</span>
              <div style={{ width: '100%', height: Math.round((m.nombre / maxMois) * 80), minHeight: m.nombre ? 3 : 0, background: 'var(--primaire, #2563eb)', borderRadius: '3px 3px 0 0' }} />
              <span className="discret" style={{ fontSize: 11 }}>{NOMS_MOIS[Number(m.mois.slice(5)) - 1]}</span>
            </div>
          ))}
        </div>
      </div>

      <Onglets valeur={axe} onChange={setAxe} options={[['fournisseur', 'Par fournisseur'], ['cause', 'Par cause'], ['produit', 'Par produit']]} />
      <Tableau lignes={lignes} voitChiffres={voitChiffres} avecTaux={axe === 'fournisseur'} />
      {axe === 'cause' && st.parCause.some((c) => c.cle === 'a_determiner') && <p className="discret">Astuce : renseignez la cause sur chaque fiche SAV pour que ces chiffres soient fiables.</p>}
    </div>
  );
}
