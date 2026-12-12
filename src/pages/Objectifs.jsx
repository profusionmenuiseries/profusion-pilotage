import { faitCommercial } from '../lib/constantes.js';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { supabase, q, majReglages } from '../lib/supabase.js';
import { chargerPilotage, parametresAgence } from '../lib/donnees.js';
import { indicateurs, effortCommercial, statsCommerciales, rentabilite } from '../lib/calculs.js';
import { euro, pct, nombre, nomComplet } from '../lib/format.js';
import { Chargement, Erreur, EnTete, Bouton, Champ, useToast, Badge } from '../components/ui.jsx';

export default function Objectifs() {
  const { parId, actifs, estDirection, agenceActive, parAgence } = useAuth();
  const toast = useToast();
  const { data, erreur, chargement, recharger } = useDonnees(chargerPilotage, [agenceActive]);
  const [obj, setObj] = useState(null);
  useEffect(() => { if (data) setObj({ prudent: data.parametres.objectif_prudent, realiste: data.parametres.objectif_ca_annuel, ambitieux: data.parametres.objectif_ambitieux, commerciaux: data.parametres.objectifs_commerciaux || {} }); }, [data]);

  const vue = useMemo(() => {
    if (!data) return null;
    // Une société à la fois (sélecteur d'agence) : jamais les chiffres de toutes les sociétés mélangés
    const chs = parAgence(data.chantiers);
    const ids = new Set(chs.map((c) => c.id));
    const factures = data.factures.filter((f) => ids.has(f.chantier_id));
    const fIds = new Set(factures.map((f) => f.id));
    const kpi = indicateurs({ chantiers: chs, factures, paiementsRecus: data.paiementsRecus || [], encaissements: data.encaissements.filter((e) => fIds.has(e.facture_id)), parametres: parametresAgence(data, agenceActive) });
    const annee = String(new Date().getFullYear());
    const demAn = parAgence(data.demandesDevis || []).filter((d) => String(d.derniere_activite || d.created_at || '').startsWith(annee));
    const stats = statsCommerciales(chs.filter((c) => (c.date_devis || c.date_signature || '').startsWith(annee) || c.date_signature?.startsWith(annee)), demAn);
    const commerciaux = actifs.filter(faitCommercial).map((u) => {
      const ch = chs.filter((c) => c.commercial_id === u.id);
      const s = statsCommerciales(ch, demAn.filter((d) => d.commercial_id === u.id));
      const signe = ch.filter((c) => c.date_signature?.startsWith(annee) && c.etape !== 'perdu').reduce((t, c) => t + Number(c.prix_vente_ht), 0);
      return { u, signe, ...s, rdv: ch.filter((c) => c.etape !== 'prospect').length };
    });
    const prod = chs.filter((c) => Number(c.heures_reelles) > 0 && Number(c.heures_prevues) > 0).map((c) => {
      const ecart = Number(c.heures_reelles) - Number(c.heures_prevues);
      return { c, ecart, ecartEuro: Number(c.cout_mo_reel) - Number(c.cout_mo_prevu), pctEcart: (ecart / Number(c.heures_prevues)) * 100 };
    }).sort((a, b) => b.pctEcart - a.pctEcart);
    return { kpi, stats, commerciaux, prod };
  }, [data, actifs, parAgence, agenceActive]);

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const { kpi, stats, commerciaux, prod } = vue;
  const enregistrer = async () => {
    try {
      await majReglages(data.parametres.agence_id, { objectif_prudent: Number(obj.prudent) || 0, objectif_ca_annuel: Number(obj.realiste) || 0, objectif_ambitieux: Number(obj.ambitieux) || 0, objectifs_commerciaux: obj.commerciaux });
      toast('Objectifs enregistrés'); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const scenarios = obj ? [['Prudent', obj.prudent], ['Réaliste', obj.realiste], ['Ambitieux', obj.ambitieux]] : [];
  return (
    <div>
      <EnTete titre="Objectifs et prévisionnel" sousTitre={`CA signé à date : ${euro(kpi.caSigneAn)} HT · panier moyen ${euro(stats.panierMoyen)} · taux de transformation ${pct(stats.tauxTransformation)} (${stats.nbSignes} signés / ${stats.nbEmis} devis)`} />
      {data.chantiers.some((c) => c.est_demo) && <div className="bandeau bandeau-demo">Scénario de démonstration (objectif réaliste 550 000 € HT) — chiffres fictifs, entièrement modifiables.</div>}
      <div className="grille g3">
        {scenarios.map(([nom, montant]) => {
          const e = effortCommercial({ objectif: Number(montant), caSigne: kpi.caSigneAn, panierMoyen: stats.panierMoyen, tauxTransformation: stats.tauxTransformation });
          return (
            <div key={nom} className={`carte ${nom === 'Réaliste' ? 'kpi-fort' : ''}`} style={nom === 'Réaliste' ? { background: 'var(--anthracite)', color: '#fff' } : null}>
              <div className="carte-tete"><h2>Scénario {nom.toLowerCase()}</h2>{nom === 'Réaliste' && <Badge ton="soleil">Objectif de référence</Badge>}</div>
              <span className="kpi-valeur" style={{ color: nom === 'Réaliste' ? 'var(--soleil)' : undefined }}>{euro(montant)} HT</span>
              <div className={`jauge ${nom === 'Réaliste' ? '' : 'jauge-claire'}`}><span style={{ width: `${Math.min(100, (kpi.caSigneAn / (Number(montant) || 1)) * 100)}%` }} /></div>
              <dl className="infos" style={{ marginTop: 12 }}>
                <dt>Reste à signer</dt><dd className="num">{euro(e.reste)}</dd>
                <dt>Rythme mensuel</dt><dd className="num"><strong>{euro(e.parMois)}</strong> sur {e.moisRestants} mois</dd>
                <dt>Contrats / mois</dt><dd className="num">{e.contratsParMois === null ? '—' : nombre(e.contratsParMois)}</dd>
                <dt>Devis à émettre / mois</dt><dd className="num">{e.devisParMois === null ? '—' : nombre(e.devisParMois)}</dd>
              </dl>
            </div>
          );
        })}
      </div>
      {estDirection && obj && (
        <div className="carte" style={{ marginTop: 16 }}>
          <div className="carte-tete"><h2>Modifier les objectifs annuels (HT)</h2></div>
          <div className="formulaire" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
            <Champ label="Prudent"><input id="o-p" inputMode="numeric" value={obj.prudent} onChange={(e) => setObj({ ...obj, prudent: e.target.value })} /></Champ>
            <Champ label="Réaliste (objectif)"><input id="o-r" inputMode="numeric" value={obj.realiste} onChange={(e) => setObj({ ...obj, realiste: e.target.value })} /></Champ>
            <Champ label="Ambitieux"><input id="o-a" inputMode="numeric" value={obj.ambitieux} onChange={(e) => setObj({ ...obj, ambitieux: e.target.value })} /></Champ>
            {commerciaux.map(({ u }) => <Champ key={u.id} label={`Objectif ${nomComplet(u)}`}><input id={`o-c-${u.id}`} inputMode="numeric" value={obj.commerciaux[u.id] ?? ''} onChange={(e) => setObj({ ...obj, commerciaux: { ...obj.commerciaux, [u.id]: Number(e.target.value) || 0 } })} placeholder="0" /></Champ>)}
            <div className="actions-bas"><Bouton onClick={enregistrer}>Enregistrer</Bouton></div>
          </div>
        </div>
      )}
      <h2 className="section-titre">Performance commerciale</h2>
      <div className="table-zone">
        <table>
          <thead><tr><th>Commercial</th><th className="num">CA signé {new Date().getFullYear()}</th><th className="num">Objectif</th><th className="num">Réalisation</th><th className="num">Devis</th><th className="num">Signés</th><th className="num">Transformation</th><th className="num">Panier moyen</th></tr></thead>
          <tbody>{commerciaux.map((l) => {
            const o = Number(data.parametres.objectifs_commerciaux?.[l.u.id]) || 0;
            return <tr key={l.u.id}><td><strong>{nomComplet(l.u)}</strong></td><td className="num">{euro(l.signe)}</td><td className="num">{o ? euro(o) : '—'}</td><td className="num">{o ? pct((l.signe / o) * 100) : '—'}</td><td className="num">{l.nbEmis}</td><td className="num">{l.nbSignes}</td><td className="num">{pct(l.tauxTransformation)}</td><td className="num">{euro(l.panierMoyen)}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <h2 className="section-titre">Productivité des équipes — heures prévues / réalisées</h2>
      <p className="discret" style={{ marginTop: -4 }}>Objectif : améliorer les estimations de pose et l’organisation, sans noter les salariés. Aucune géolocalisation.</p>
      {prod.length === 0 ? <div className="carte"><p className="discret" style={{ margin: 0 }}>Les écarts apparaîtront dès que des heures auront été chronométrées sur des chantiers.</p></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Chantier</th><th className="num">Heures prévues</th><th className="num">Heures réalisées</th><th className="num">Écart</th><th className="num">Écart financier</th><th className="num">Temps SAV / reprises</th></tr></thead>
            <tbody>{prod.slice(0, 30).map(({ c, ecart, ecartEuro, pctEcart }) => (
              <tr key={c.id}><td><Link to={`/chantiers/${c.id}`}>{c.numero}</Link> {c.clientNom}<div className="discret">{c.intitule}</div></td><td className="num">{nombre(c.heures_prevues)} h</td><td className="num">{nombre(c.heures_reelles)} h</td>
                <td className="num"><Badge ton={pctEcart > 15 ? 'rouge' : pctEcart > 0 ? 'orange' : 'vert'}>{ecart > 0 ? '+' : ''}{nombre(ecart)} h ({pctEcart > 0 ? '+' : ''}{nombre(pctEcart)} %)</Badge></td>
                <td className="num">{ecartEuro > 0 ? '+' : ''}{euro(ecartEuro)}</td><td className="num">{Number(c.cout_sav) ? euro(c.cout_sav) : '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
