import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, LineChart, Legend, Cell } from 'recharts';
import { AlertTriangle, Info, Printer, Database, Trash2, HardHat, Wrench, ListChecks, CalendarDays, Wallet } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { useDonnees } from '../lib/hooks.js';
import { chargerPilotage, calculerAlertes, savOuverts, supprimerDemo, parametresAgence } from '../lib/donnees.js';
import { indicateurs, seriesMensuelles, rentabilite } from '../lib/calculs.js';
import { tableauRentabilite, consolider } from '../lib/resultat.js';
import { euro, pct, moisNom, dateFr, nomComplet } from '../lib/format.js';
import { FAMILLES, ETAPE_LABEL, STATUT_SAV, PRIORITES, faitCommercial } from '../lib/constantes.js';
import { Bouton, Chargement, Erreur, EnTete, Badge, useToast, useConfirm, Vide } from '../components/ui.jsx';

const axeEuro = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)} k€` : `${v} €`);
const COULEURS = { soleil: '#F5B50F', anthracite: '#2B3136', ardoise: '#5E676E', clair: '#C9CED2', vert: '#2D6A4C', orange: '#B5690F', rouge: '#B8412B' };

function Kpi({ label, valeur, detail, ton, children }) {
  return (
    <div className={`kpi ${ton ? 'kpi-' + ton : ''}`}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-valeur" title={typeof valeur === 'string' ? valeur : undefined}>{valeur}</span>
      {detail && <span className="kpi-detail">{detail}</span>}
      {children}
    </div>
  );
}

export function infobulle(v) { return euro(v); }

export default function TableauDeBord() {
  const auth = useAuth();
  const { parId, estDirection, actifs, agenceActive, parAgence } = auth;
  const toast = useToast();
  const confirmer = useConfirm();
  const nav = useNavigate();
  const { data, erreur, chargement, recharger } = useDonnees(chargerPilotage, [auth.agenceActive]);
  const [filtre, setFiltre] = useState({ societe: '', agence: '', commercial: '', famille: '', annee: new Date().getFullYear() });
  const [action, setAction] = useState(false);
  const [toutesAlertes, setToutesAlertes] = useState(false);

  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const vue = useMemo(() => {
    if (!data) return null;
    const ch = parAgence(data.chantiers).filter((c) => (!filtre.societe || c.societe_id === filtre.societe) && (!filtre.commercial || c.commercial_id === filtre.commercial) && (!filtre.famille || c.famille_produit === filtre.famille));
    const ids = new Set(ch.map((c) => c.id));
    const filtreActif = filtre.societe || agenceActive || filtre.commercial || filtre.famille;
    const param = parametresAgence(data, agenceActive);
    const factures = filtreActif ? data.factures.filter((f) => ids.has(f.chantier_id)) : data.factures;
    const fIds = new Set(factures.map((f) => f.id));
    const encaissements = data.encaissements.filter((e) => fIds.has(e.facture_id));
    const ref = filtre.annee === new Date().getFullYear() ? new Date() : new Date(filtre.annee, 11, 31);
    const kpi = indicateurs({ chantiers: ch, factures, encaissements, paiementsRecus: data.paiementsRecus || [], parametres: param, aujourdHui: ref });
    const series = seriesMensuelles({ chantiers: ch, factures, encaissements, paiementsRecus: data.paiementsRecus || [], parametres: param, annee: filtre.annee });
    const alertes = calculerAlertes({ chantiers: ch, sav: parAgence(data.sav), taches: parAgence(data.taches), absences: data.absences, kpi, parametres: data.parametres, parId, commandes: data.commandes.filter((x) => !filtreActif || ids.has(x.chantier_id)) });
    const signesAn = ch.filter((c) => c.date_signature?.startsWith(String(filtre.annee)) && c.etape !== 'perdu');
    const parFamille = Object.entries(signesAn.reduce((a, c) => ({ ...a, [c.famille_produit]: (a[c.famille_produit] || 0) + Number(c.prix_vente_ht) }), {}))
      .map(([k, v]) => ({ nom: FAMILLES[k] || k, v })).sort((a, b) => b.v - a.v);
    const parCommercial = Object.entries(signesAn.reduce((a, c) => ({ ...a, [c.commercial_id || '']: (a[c.commercial_id || ''] || 0) + Number(c.prix_vente_ht) }), {}))
      .map(([k, v]) => ({ nom: k ? nomComplet(parId[k]) : 'Non attribué', v })).sort((a, b) => b.v - a.v);
    const rentaChantiers = ch.filter((c) => !['prospect', 'devis', 'perdu'].includes(c.etape) && Number(c.prix_vente_ht) > 0)
      .map((c) => ({ ...c, r: rentabilite(c) })).sort((a, b) => a.r.tauxPv - b.r.tauxPv);
    const enCours = ch.filter((c) => ['devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose', 'reception'].includes(c.etape));
    const demo = data.chantiers.some((c) => c.est_demo);
    const comparatif = data.agences.length > 1 && !agenceActive ? data.agences.map((a) => {
      const cha = data.chantiers.filter((c) => c.agence_id === a.id);
      const idsA = new Set(cha.map((c) => c.id));
      const fa = data.factures.filter((f) => idsA.has(f.chantier_id));
      const fIdsA = new Set(fa.map((f) => f.id));
      const k = indicateurs({ chantiers: cha, factures: fa, paiementsRecus: data.paiementsRecus || [], encaissements: data.encaissements.filter((e) => fIdsA.has(e.facture_id)), parametres: parametresAgence(data, a.id), aujourdHui: ref });
      return { a, k, enCours: cha.filter((c) => ['devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours', 'pose', 'reception'].includes(c.etape)).length, sav: data.sav.filter((x) => x.agence_id === a.id && !['resolu', 'cloture'].includes(x.statut)).length };
    }) : null;
    // CA réalisé de l'année : tableau de bord mensuel (Chiffres > Résultat), saisi par agence
    const caLignes = (data.caMensuel || []).filter((x) => x.annee === filtre.annee && (!agenceActive || x.agence_id === agenceActive));
    const caRealise = caLignes.reduce((s, x) => s + Number(x.montant || 0), 0);
    const moisCourant = new Date().getMonth() + 1;
    const caRealiseMois = caLignes.filter((x) => x.mois === moisCourant).reduce((s, x) => s + Number(x.montant || 0), 0);
    const caRealiseDe = (agenceId) => (data.caMensuel || []).filter((x) => x.annee === filtre.annee && x.agence_id === agenceId).reduce((s, x) => s + Number(x.montant || 0), 0);
    // Tableau de bord mensuel (Chiffres > Résultat) : chiffres réels de l'entreprise (CA, charges, point mort, résultat)
    const agencesCR = (agenceActive ? data.agences.filter((a) => a.id === agenceActive) : data.agences)
      .filter((a) => (data.compteResultat || []).some((x) => x.agence_id === a.id && x.annee === filtre.annee));
    let tr = null;
    if (agencesCR.length) {
      const tabs = agencesCR.map((a) => {
        const p = (data.compteResultatAnnee || []).find((x) => x.agence_id === a.id && x.annee === filtre.annee) || {};
        const hyp = { ...(p.hypotheses || {}), ...(p.taux_marge ? { taux_marge: Number(p.taux_marge) / 100 } : {}) };
        return tableauRentabilite((data.compteResultat || []).filter((x) => x.agence_id === a.id && x.annee === filtre.annee), hyp, p.bilan || null);
      });
      tr = tabs.length === 1 ? tabs[0] : consolider(tabs);
    }
    let seriesAff = series;
    let pointMortDate = null;
    if (tr) {
      seriesAff = series.map((s, i) => {
        const m = tr.mois[i];
        return { ...s, signe: Math.round(m.caSaisi ?? (m.realise ? m.ca : 0)), prevu: m.realise ? null : Math.round(m.ca), marge: m.realise ? Math.round(m.marge) : s.marge };
      });
      let cumul = 0;
      for (const m of tr.mois) { cumul += m.ca; if (!pointMortDate && cumul >= tr.seuil.annuel) pointMortDate = new Date(filtre.annee, m.m, 0); }
    }
    return { comparatif, ch, kpi, series: seriesAff, alertes, parFamille, parCommercial, rentaChantiers, enCours, demo, caRealise, caRealiseMois, caRealiseDe, tr, pointMortDate };
  }, [data, filtre, parId, agenceActive, parAgence]);

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const { kpi, series, alertes, parFamille, parCommercial, rentaChantiers, enCours, demo, comparatif } = vue;
  const ouverts = savOuverts(parAgence(data.sav));
  const urgentes = parAgence(data.taches).filter((t) => t.priorite === 'urgente' || t.priorite === 'haute').slice(0, 6);
  const vide = data.chantiers.length === 0;

  const chargerDemo = async () => {
    setAction(true);
    const { error } = await supabase.rpc('charger_demo');
    setAction(false);
    if (error) return toast(error.message, 'erreur');
    toast('Scénario de démonstration chargé'); recharger();
  };
  const effacerDemo = async () => {
    if (!(await confirmer('Supprimer toutes les données de démonstration (clients, chantiers, factures, SAV, tâches marqués « démo ») ? Vos données réelles ne sont pas touchées.', { danger: true, libelle: 'Supprimer la démo' }))) return;
    setAction(true);
    try { await supprimerDemo(); toast('Données de démonstration supprimées'); recharger(); } catch (e) { toast(e.message, 'erreur'); }
    setAction(false);
  };

  const anneesDispo = [...new Set([new Date().getFullYear(), ...data.chantiers.map((c) => Number(c.date_signature?.slice(0, 4))).filter(Boolean)])].sort((a, b) => b - a);
  const commerciaux = actifs.filter(faitCommercial);

  return (
    <div>
      <EnTete titre={auth.role === 'commercial' ? 'Mon activité' : agenceActive ? `Agence ${auth.nomAgence(agenceActive)}` : auth.multiAgences ? 'Tableau de bord — toutes agences' : 'Tableau de bord'} sousTitre={`Situation au ${dateFr(new Date())} — les indicateurs se recalculent à chaque saisie.`}>
        <Bouton variante="secondaire" icone={Printer} onClick={() => window.print()}>Imprimer / PDF</Bouton>
      </EnTete>

      {demo && (
        <div className="bandeau bandeau-demo">
          <Info size={18} /> <strong>Données de démonstration</strong> — les chiffres affichés incluent un scénario fictif (objectif 550 000 € HT). Ce ne sont pas les résultats de l’entreprise.
          {estDirection && <Bouton variante="secondaire" taille="petit" icone={Trash2} onClick={effacerDemo} chargement={action}>Supprimer la démo</Bouton>}
        </div>
      )}

      {vide ? (
        <div className="carte">
          <Vide icone={HardHat} titre="Aucun chantier enregistré pour l’instant"
            texte="Le tableau de bord se remplit à partir des chantiers, factures et règlements saisis. Commencez par créer un client puis son chantier, ou chargez un scénario de démonstration pour découvrir l’outil."
            action={<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Bouton onClick={() => nav('/clients')}>Créer un client</Bouton>
              {estDirection && <Bouton variante="soleil" icone={Database} onClick={chargerDemo} chargement={action}>Charger la démonstration (550 000 € HT)</Bouton>}
            </div>} />
        </div>
      ) : (
        <>
          <div className="filtres">
            {data.societes.length > 1 && <select value={filtre.societe} onChange={(e) => setFiltre({ ...filtre, societe: e.target.value, agence: '' })} aria-label="Société" id="db-societe"><option value="">Toutes les sociétés (consolidé)</option>{data.societes.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select>}
            {auth.role !== 'commercial' && <select value={filtre.commercial} onChange={(e) => setFiltre({ ...filtre, commercial: e.target.value })} aria-label="Collaborateur" id="db-com"><option value="">Tous les commerciaux</option>{commerciaux.map((u) => <option key={u.id} value={u.id}>{nomComplet(u)}</option>)}</select>}
            <select value={filtre.famille} onChange={(e) => setFiltre({ ...filtre, famille: e.target.value })} aria-label="Type de produit" id="db-fam"><option value="">Tous les produits</option>{Object.entries(FAMILLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <select value={filtre.annee} onChange={(e) => setFiltre({ ...filtre, annee: Number(e.target.value) })} aria-label="Année" id="db-an">{anneesDispo.map((a) => <option key={a} value={a}>{a}</option>)}</select>
          </div>

          <div className="raccourcis">
            <Link to="/chantiers" className="raccourci-lien"><HardHat size={17} /><b>{enCours.length}</b> chantiers en cours</Link>
            <Link to="/sav" className="raccourci-lien"><Wrench size={17} /><b>{ouverts.length}</b> SAV ouverts{ouverts.filter((x) => x.urgence === 'urgente').length > 0 && <em>{ouverts.filter((x) => x.urgence === 'urgente').length} urgent(s)</em>}</Link>
            <Link to="/taches" className="raccourci-lien"><ListChecks size={17} /><b>{parAgence(data.taches).length}</b> tâches ouvertes{urgentes.length > 0 && <em>{urgentes.length} prioritaire(s)</em>}</Link>
            <Link to="/planning" className="raccourci-lien"><CalendarDays size={17} /> Planning des équipes</Link>
            {auth.voitTout && <Link to="/tresorerie" className="raccourci-lien"><Wallet size={17} /> Trésorerie sur 13 semaines</Link>}
          </div>

          <h2 className="bande-titre">Activité</h2>
          <div className="kpis kpis-bande">
            {vue.caRealise > 0 && (
              <Kpi ton="fort" label={`CA réalisé ${kpi.annee}`} valeur={euro(vue.caRealise)} detail={`Tableau de bord mensuel · ${euro(vue.caRealiseMois)} ce mois-ci`}>
                {kpi.objectif > 0 && <><div className="jauge"><span style={{ width: `${Math.min(100, (vue.caRealise / kpi.objectif) * 100)}%` }} /></div>
                <span className="kpi-detail">{pct((vue.caRealise / kpi.objectif) * 100)} de l’objectif {euro(kpi.objectif)} · reste {euro(Math.max(0, kpi.objectif - vue.caRealise))}</span></>}
              </Kpi>
            )}
            <Kpi ton={vue.caRealise > 0 ? undefined : 'fort'} label={`CA signé ${kpi.annee}`} valeur={euro(kpi.caSigneAn)} detail={`Dossiers signés dans l’appli · objectif ${euro(kpi.objectif)} HT`}>
              {!(vue.caRealise > 0) && <><div className="jauge"><span style={{ width: `${Math.min(100, kpi.realisation || 0)}%` }} /></div>
              <span className="kpi-detail">{pct(kpi.realisation)} réalisé · reste {euro(kpi.resteARealiser)}</span></>}
            </Kpi>
            <Kpi label="CA signé du mois" valeur={euro(kpi.caSigneMois)} detail="Devis signés, HT" />
            <Kpi label="CA facturé du mois" valeur={euro(kpi.caFactureMois)} detail={`${euro(kpi.caFactureAn)} depuis janvier`} />
            <Kpi label="CA encaissé du mois" valeur={euro(kpi.caEncMois)} detail={`HT · acomptes et soldes réglés · ${euro(kpi.caEncAn)} depuis janvier`} />
          </div>
          {auth.voitTout && <h2 className="bande-titre">Rentabilité</h2>}
          <div className="kpis kpis-bande">
            {auth.voitTout && <>
              {vue.tr ? <>
                <Kpi label={`Marge brute ${kpi.annee} (à date)`} valeur={euro(vue.tr.aDate.marge)} detail={`Taux ${pct(vue.tr.aDate.tauxMarge * 100)} · mois clôturés du tableau de bord`} />
                <Kpi label="Marge prévue sur le signé" valeur={euro(kpi.margeSigneeAn)} detail={`Taux ${pct(kpi.tauxMargeSigne)} · dossiers de l’appli`} />
                <Kpi label={`Résultat ${kpi.annee} projeté`} valeur={euro(vue.tr.cumul.net)} ton={vue.tr.cumul.net >= 0 ? 'vert' : 'rouge'} detail={`Mois réalisés + prévision · à date : ${euro(vue.tr.aDate.net)}`} />
                <Kpi label="Charges fixes mensuelles" valeur={euro(vue.tr.seuil.fixes / 12)} detail={`${euro(vue.tr.seuil.fixes)} / an · loyer, salaires, véhicules…`} />
                <Kpi label="Point mort (CA annuel)" valeur={euro(vue.tr.seuil.annuel)} ton={vue.tr.cumul.ca >= vue.tr.seuil.annuel ? 'vert' : 'rouge'} detail={vue.pointMortDate ? `Atteint fin ${vue.pointMortDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })} · ${euro(vue.tr.seuil.mensuel)} / mois` : `Non atteint sur l’année · ${euro(vue.tr.seuil.mensuel)} / mois`} />
              </> : <>
              <Kpi label="Marge brute réalisée" valeur={euro(kpi.margeRealisee)} ton={kpi.tauxMarge === null ? null : kpi.tauxMarge >= (data.parametres.seuil_vert ?? 35) ? 'vert' : kpi.tauxMarge >= (data.parametres.seuil_orange ?? 25) ? 'orange' : 'rouge'} detail={`Taux ${pct(kpi.tauxMarge)} · chantiers terminés`} />
              <Kpi label="Marge prévue sur le signé" valeur={euro(kpi.margeSigneeAn)} detail={`Taux ${pct(kpi.tauxMargeSigne)}`} />
              <Kpi label="Résultat prévisionnel" valeur={euro(kpi.resultatPrev)} ton={kpi.resultatPrev >= 0 ? 'vert' : 'rouge'} detail={`Objectif × ${pct(kpi.tauxRef)} − charges fixes annuelles`} />
              <Kpi label="Charges fixes mensuelles" valeur={euro(kpi.chargesFixesMois)} detail={kpi.chargesFixesMois ? `${euro(kpi.chargesFixesMois * 12)} / an${data.parametres.charges_detaillees ? ' · détail en Trésorerie' : ''}` : 'À renseigner dans Trésorerie'} />
              <Kpi label="Point mort (CA annuel)" valeur={kpi.pointMort ? euro(kpi.pointMort) : '—'} detail={kpi.datePointMort ? `Atteint vers le ${dateFr(kpi.datePointMort)} au rythme actuel` : 'Seuil de rentabilité'} />
              </>}
            </>}
          </div>
          <h2 className="bande-titre">{auth.voitTout ? 'Trésorerie et achats' : 'Achats'}</h2>
          <div className="kpis kpis-bande">
            {auth.voitTout && <>
              <Kpi label="Trésorerie disponible" valeur={kpi.tresorerie !== null && kpi.tresorerie !== undefined ? euro(kpi.tresorerie) : '—'} detail={data.parametres.tresorerie_date ? `Au ${dateFr(data.parametres.tresorerie_date)}` : 'Non renseignée'} />
              <Kpi label="Impayés clients" valeur={euro(kpi.impayes)} ton={kpi.impayes > 0 ? 'rouge' : null} detail={`${kpi.facturesImpayees.length} facture(s) échue(s) · TTC`} />
              <Kpi label="Reste à encaisser" valeur={euro(kpi.resteAEncaisser)} detail={`TTC · dossiers signés non soldés${kpi.demandesEnAttente ? ` · ${euro(kpi.demandesEnAttente)} demandés au client` : ''}`} />
            </>}
            <Kpi label="Commandes fournisseurs en cours" valeur={euro(data.commandes.filter((x) => !['a_passer', 'livree'].includes(x.statut)).reduce((s, x) => s + Number(x.montant_ht || 0), 0))} detail={`${data.commandes.filter((x) => !['a_passer', 'livree'].includes(x.statut)).length} commande(s) HT non livrée(s)`} />
          </div>

          {comparatif && (
            <div className="carte" style={{ marginBottom: 16 }}>
              <div className="carte-tete"><h2>Comparatif des agences</h2><span className="discret">Choisissez une agence dans le menu pour son tableau de bord détaillé</span></div>
              <div className="table-zone" style={{ boxShadow: 'none' }}>
                <table>
                  <thead><tr><th>Agence</th><th className="num">CA réalisé {kpi.annee}</th><th className="num">CA signé {kpi.annee}</th><th className="num">Objectif</th><th className="num">Réalisé</th><th className="num">Facturé</th><th className="num">Encaissé HT</th><th className="num">Marge réalisée</th><th className="num">Chantiers en cours</th><th className="num">SAV ouverts</th><th className="num">Impayés</th></tr></thead>
                  <tbody>
                    {comparatif.map(({ a, k, enCours: n, sav }) => (
                      <tr key={a.id} className="cliquable" onClick={() => auth.setAgenceActive(a.id)}>
                        <td><strong>{a.nom}</strong></td><td className="num">{euro(vue.caRealiseDe(a.id))}</td><td className="num">{euro(k.caSigneAn)}</td><td className="num">{euro(k.objectif)}</td>
                        <td className="num">{(() => { const r = vue.caRealiseDe(a.id) > 0 && k.objectif > 0 ? (vue.caRealiseDe(a.id) / k.objectif) * 100 : k.realisation; return <Badge ton={r >= 75 ? 'vert' : r >= 50 ? 'orange' : 'rouge'}>{pct(r)}</Badge>; })()}</td>
                        <td className="num">{euro(k.caFactureAn)}</td><td className="num">{euro(k.caEncAn)}</td>
                        <td className="num">{euro(k.margeRealisee)} <span className="discret">{pct(k.tauxMarge)}</span></td>
                        <td className="num">{n}</td><td className="num">{sav}</td><td className="num">{k.impayes > 0 ? <Badge ton="rouge">{euro(k.impayes)}</Badge> : '—'}</td>
                      </tr>
                    ))}
                    <tr><td><strong>Total consolidé</strong></td><td className="num"><strong>{euro(comparatif.reduce((t, x) => t + vue.caRealiseDe(x.a.id), 0))}</strong></td><td className="num"><strong>{euro(comparatif.reduce((t, x) => t + x.k.caSigneAn, 0))}</strong></td><td /><td /><td className="num"><strong>{euro(comparatif.reduce((t, x) => t + x.k.caFactureAn, 0))}</strong></td><td className="num"><strong>{euro(comparatif.reduce((t, x) => t + x.k.caEncAn, 0))}</strong></td><td className="num"><strong>{euro(comparatif.reduce((t, x) => t + x.k.margeRealisee, 0))}</strong></td><td className="num">{comparatif.reduce((t, x) => t + x.enCours, 0)}</td><td className="num">{comparatif.reduce((t, x) => t + x.sav, 0)}</td><td /></tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grille g-principal">
            <div className="pile">
              <div className="carte">
                <div className="carte-tete"><h2>{vue.tr ? 'CA mensuel (tableau de bord) et objectif' : 'CA signé mensuel et objectif'}</h2><span className="discret">HT · {filtre.annee}</span></div>
                <div style={{ height: 260 }}>
                  <ResponsiveContainer>
                    <ComposedChart data={series.map((s) => ({ ...s, nom: moisNom(s.mois) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#EEF0F1" vertical={false} />
                      <XAxis dataKey="nom" tick={{ fontSize: 12, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={axeEuro} tick={{ fontSize: 12, fill: '#5E646B' }} axisLine={false} tickLine={false} width={56} />
                      <Tooltip formatter={(v) => euro(v)} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="signe" name={vue.tr ? 'CA réalisé (tableau de bord)' : 'CA signé'} fill={COULEURS.soleil} radius={[4, 4, 0, 0]} />
                      {vue.tr && <Bar dataKey="prevu" name="Prévision" fill={COULEURS.clair} radius={[4, 4, 0, 0]} />}
                      <Line dataKey="objectif" name="Objectif mensuel" stroke={COULEURS.anthracite} strokeDasharray="5 4" dot={false} strokeWidth={2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="grille g2">
                <div className="carte">
                  <div className="carte-tete"><h2>Facturé et encaissé sur 12 mois</h2></div>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer>
                      <LineChart data={series.map((s) => ({ ...s, nom: moisNom(s.mois) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="#EEF0F1" vertical={false} />
                        <XAxis dataKey="nom" tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={axeEuro} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} width={50} />
                        <Tooltip formatter={(v) => euro(v)} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line dataKey="facture" name="Facturé HT" stroke={COULEURS.anthracite} strokeWidth={2} dot={false} />
                        <Line dataKey="encaisse" name="Encaissé HT" stroke={COULEURS.soleil} strokeWidth={2.5} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="carte">
                  <div className="carte-tete"><h2>Comparaison {filtre.annee} / {filtre.annee - 1}</h2></div>
                  <div style={{ height: 220 }}>
                    <ResponsiveContainer>
                      <BarChart data={series.map((s) => ({ ...s, nom: moisNom(s.mois) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid stroke="#EEF0F1" vertical={false} />
                        <XAxis dataKey="nom" tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                        <YAxis tickFormatter={axeEuro} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} width={50} />
                        <Tooltip formatter={(v) => euro(v)} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="signeN1" name={`Signé ${filtre.annee - 1}`} fill={COULEURS.clair} radius={[3, 3, 0, 0]} />
                        <Bar dataKey="signe" name={`Signé ${filtre.annee}`} fill={COULEURS.soleil} radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                {auth.voitTout && (
                  <div className="carte">
                    <div className="carte-tete"><h2>Marge mensuelle (sur signé)</h2></div>
                    <div style={{ height: 220 }}>
                      <ResponsiveContainer>
                        <BarChart data={series.map((s) => ({ ...s, nom: moisNom(s.mois) }))} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                          <CartesianGrid stroke="#EEF0F1" vertical={false} />
                          <XAxis dataKey="nom" tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                          <YAxis tickFormatter={axeEuro} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} width={50} />
                          <Tooltip formatter={(v) => euro(v)} />
                          <Bar dataKey="marge" name="Marge brute" fill={COULEURS.anthracite} radius={[3, 3, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
                <div className="carte">
                  <div className="carte-tete"><h2>CA signé par famille</h2></div>
                  <Barres donnees={parFamille} />
                </div>
                {auth.role !== 'commercial' && (
                  <div className="carte">
                    <div className="carte-tete"><h2>CA signé par commercial</h2></div>
                    <Barres donnees={parCommercial} />
                  </div>
                )}
                {auth.voitTout && (
                  <div className="carte">
                    <div className="carte-tete"><h2>Rentabilité par chantier</h2><Link to="/rentabilite" className="discret">Tout voir</Link></div>
                    <div style={{ height: Math.max(160, Math.min(10, rentaChantiers.length) * 28 + 20) }}>
                      <ResponsiveContainer>
                        <BarChart layout="vertical" data={rentaChantiers.slice(0, 10).map((c) => ({ nom: c.numero, taux: c.r.tauxPv, niveau: c.r.niveau }))} margin={{ left: 0, right: 16 }}>
                          <XAxis type="number" tickFormatter={(v) => `${v} %`} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="nom" width={100} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
                          <Tooltip formatter={(v) => pct(v)} />
                          <Bar dataKey="taux" name="Taux de marge" radius={[0, 3, 3, 0]}>
                            {rentaChantiers.slice(0, 10).map((c) => <Cell key={c.id} fill={COULEURS[c.r.niveau] || COULEURS.ardoise} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="discret">Les 10 chantiers les moins rentables, du plus faible au plus fort.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="pile">
              <div className="carte">
                <div className="carte-tete"><h2>Alertes</h2><Badge ton={alertes.some((a) => a.ton === 'rouge') ? 'rouge' : 'neutre'}>{alertes.length}</Badge></div>
                {alertes.length === 0 ? <p className="discret">Rien à signaler.</p> : (
                  <div className="alertes">
                    {alertes.slice(0, toutesAlertes ? 999 : 6).map((a, i) => (
                      <Link key={i} to={a.lien} className={`alerte ${a.ton}`}>
                        {a.ton === 'info' ? <Info size={16} /> : <AlertTriangle size={16} />}
                        <div><strong>{a.type}</strong><span>{a.texte}</span></div>
                      </Link>
                    ))}
                    {alertes.length > 6 && <button className="lien" onClick={() => setToutesAlertes((x) => !x)}>{toutesAlertes ? 'Réduire' : `Voir les ${alertes.length - 6} autres alertes`}</button>}
                  </div>
                )}
              </div>
              <div className="carte">
                <div className="carte-tete"><h2><HardHat size={16} /> Chantiers en cours</h2><Link to="/chantiers" className="discret">{enCours.length}</Link></div>
                <div className="liste">
                  {enCours.slice(0, 6).map((c) => (
                    <Link key={c.id} to={`/chantiers/${c.id}`} className="ligne">
                      <div className="ligne-corps"><div className="ligne-titre">{c.clientNom} — {c.intitule}</div><div className="ligne-meta"><span>{c.numero}</span><span>{euro(c.prix_vente_ht)} HT</span></div></div>
                      <Badge ton="soleil">{ETAPE_LABEL[c.etape]}</Badge>
                    </Link>
                  ))}
                  {enCours.length === 0 && <p className="discret">Aucun chantier en cours.</p>}
                </div>
              </div>
              <div className="carte">
                <div className="carte-tete"><h2><Wrench size={16} /> SAV ouverts</h2><Link to="/sav" className="discret">{ouverts.length}</Link></div>
                <div className="liste">
                  {ouverts.slice(0, 5).map((s) => (
                    <Link key={s.id} to={`/sav/${s.id}`} className="ligne">
                      <div className="ligne-corps"><div className="ligne-titre">{s.client_nom} · {s.produit}</div><div className="ligne-meta"><span>{s.numero}</span><span>{dateFr(s.date_declaration)}</span></div></div>
                      <Badge ton={STATUT_SAV[s.statut].ton}>{s.urgence === 'urgente' ? 'URGENT' : STATUT_SAV[s.statut].label}</Badge>
                    </Link>
                  ))}
                  {ouverts.length === 0 && <p className="discret">Aucun SAV ouvert.</p>}
                </div>
              </div>
              <div className="carte">
                <div className="carte-tete"><h2><ListChecks size={16} /> Tâches prioritaires</h2><Link to="/taches" className="discret">Toutes</Link></div>
                <div className="liste">
                  {urgentes.map((t) => (
                    <Link key={t.id} to={`/taches/${t.id}`} className="ligne">
                      <div className="ligne-corps"><div className="ligne-titre">{t.titre}</div><div className="ligne-meta"><span>{nomComplet(parId[t.responsable_id])}</span><span>{dateFr(t.echeance)}</span></div></div>
                      <Badge ton={PRIORITES[t.priorite].ton}>{PRIORITES[t.priorite].label}</Badge>
                    </Link>
                  ))}
                  {urgentes.length === 0 && <p className="discret">Aucune tâche urgente.</p>}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Barres({ donnees }) {
  if (!donnees.length) return <p className="discret">Pas encore de CA signé sur la période.</p>;
  return (
    <div style={{ height: Math.max(120, donnees.length * 30 + 20) }}>
      <ResponsiveContainer>
        <BarChart layout="vertical" data={donnees} margin={{ left: 0, right: 16 }}>
          <XAxis type="number" tickFormatter={axeEuro} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="nom" width={130} tick={{ fontSize: 11, fill: '#5E646B' }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v) => euro(v)} />
          <Bar dataKey="v" name="CA signé HT" fill={COULEURS.soleil} radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
