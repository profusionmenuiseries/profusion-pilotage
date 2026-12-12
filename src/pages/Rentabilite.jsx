import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { chargerPilotage, exporterCsv, parametresAgence } from '../lib/donnees.js';
import { indicateurs, rentabilite, coutSav } from '../lib/calculs.js';
import { euro, pct, nombre, nomComplet, dateFr } from '../lib/format.js';
import { ETAPE_LABEL, FAMILLES } from '../lib/constantes.js';
import { Bouton, Chargement, Erreur, EnTete, Badge, Vide } from '../components/ui.jsx';

export default function Rentabilite() {
  const nav = useNavigate();
  const { parId, voitTout, parAgence, agenceActive } = useAuth();
  const { data, erreur, chargement, recharger } = useDonnees(chargerPilotage, [agenceActive]);
  const [filtre, setFiltre] = useState({ etat: 'signes', niveau: '', recherche: '', agence: '' });
  const [tri, setTri] = useState('taux');
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const vue = useMemo(() => {
    if (!data) return null;
    const base = parAgence(data.chantiers);
    const lignes = base.filter((c) => c.etape !== 'perdu' && Number(c.prix_vente_ht) > 0)
      .filter((c) => filtre.etat === 'tous' || (filtre.etat === 'signes' ? !['prospect', 'devis'].includes(c.etape) : filtre.etat === 'termines' ? ['reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape) : ['prospect', 'devis'].includes(c.etape)))
      .map((c) => ({ ...c, r: rentabilite(c) }))
      .filter((c) => !filtre.niveau || c.r.niveau === filtre.niveau)
      .filter((c) => !filtre.recherche || `${c.numero} ${c.intitule} ${c.clientNom}`.toLowerCase().includes(filtre.recherche.toLowerCase()));
    const tris = { taux: (a, b) => (a.r.tauxPv ?? 999) - (b.r.tauxPv ?? 999), marge: (a, b) => b.r.marge - a.r.marge, pv: (a, b) => b.prix_vente_ht - a.prix_vente_ht, numero: (a, b) => b.numero.localeCompare(a.numero) };
    lignes.sort(tris[tri]);
    const ids = new Set(base.map((c) => c.id));
    const factures = data.factures.filter((f) => ids.has(f.chantier_id));
    const fIds = new Set(factures.map((f) => f.id));
    const kpi = indicateurs({ chantiers: base, factures, paiementsRecus: data.paiementsRecus || [], encaissements: data.encaissements.filter((e) => fIds.has(e.facture_id)), parametres: parametresAgence(data, agenceActive) });
    const annee = String(new Date().getFullYear());
    const signesAn = base.filter((c) => c.date_signature?.startsWith(annee) && !['prospect', 'devis', 'perdu'].includes(c.etape));
    const achats = signesAn.reduce((s, c) => s + Number(c.achats_ht) + Number(c.sous_traitance_ht), 0);
    const variables = signesAn.reduce((s, c) => s + Number(c.livraison_ht) + Number(c.consommables_ht) + Number(c.deplacements_ht) + Number(c.autres_couts_ht), 0);
    const mo = signesAn.reduce((s, c) => s + Number(Number(c.heures_reelles) > 0 ? c.cout_mo_reel : c.cout_mo_prevu), 0);
    const savAn = parAgence(data.sav).filter((s) => s.date_declaration?.startsWith(annee)).reduce((t, s) => t + coutSav(s, data.parametres.cout_horaire_defaut).resteEntreprise, 0);
    const totaux = lignes.reduce((t, c) => ({ pv: t.pv + Number(c.prix_vente_ht), cout: t.cout + c.r.cout, marge: t.marge + c.r.marge }), { pv: 0, cout: 0, marge: 0 });
    return { lignes, kpi, achats, variables, mo, savAn, totaux };
  }, [data, filtre, tri, agenceActive]);

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const { lignes, kpi, achats, variables, mo, savAn, totaux } = vue;
  const p = data.parametres;

  return (
    <div>
      <EnTete titre="Finances et rentabilité" sousTitre={`Seuils : vert ≥ ${pct(p.seuil_vert)} · orange ≥ ${pct(p.seuil_orange)} · rouge en dessous (taux de marge brute sur prix de vente).`}>
        <Bouton variante="secondaire" icone={Download} onClick={() => exporterCsv('rentabilite-chantiers.csv', [['N°', 'numero'], ['Client', 'clientNom'], ['Intitulé', 'intitule'], ['Étape', (c) => ETAPE_LABEL[c.etape]], ['Commercial', (c) => nomComplet(parId[c.commercial_id])], ['PV HT', (c) => Number(c.prix_vente_ht)], ['Coût de revient', (c) => c.r.cout], ['Marge', (c) => c.r.marge], ['Taux de marge %', (c) => c.r.tauxPv], ['Marge définitive', (c) => (c.r.definitif ? 'oui' : 'non (estimée)')], ['Heures prévues', (c) => Number(c.heures_prevues)], ['Heures réelles', (c) => Number(c.heures_reelles)], ['Coût SAV', (c) => Number(c.cout_sav)]], lignes)}>Export Excel</Bouton>
        <Bouton variante="secondaire" icone={Printer} onClick={() => window.print()}>Imprimer / PDF</Bouton>
      </EnTete>
      {data.chantiers.some((c) => c.est_demo) && <div className="bandeau bandeau-demo">Données de démonstration incluses : chiffres fictifs.</div>}
      <div className="kpis">
        <div className="kpi kpi-fort"><span className="kpi-label">CA signé {kpi.annee}</span><span className="kpi-valeur">{euro(kpi.caSigneAn)}</span><span className="kpi-detail">Objectif {euro(kpi.objectif)} · {pct(kpi.realisation)}</span></div>
        <div className="kpi"><span className="kpi-label">CA facturé {kpi.annee}</span><span className="kpi-valeur">{euro(kpi.caFactureAn)}</span><span className="kpi-detail">HT, avoirs déduits</span></div>
        <div className="kpi"><span className="kpi-label">CA encaissé {kpi.annee}</span><span className="kpi-valeur">{euro(kpi.caEncAn)}</span><span className="kpi-detail">ramené en HT</span></div>
        {voitTout && <div className="kpi"><span className="kpi-label">Charges fixes</span><span className="kpi-valeur">{euro(kpi.chargesFixesMois)}</span><span className="kpi-detail">par mois · {euro(kpi.chargesFixesMois * 12)} / an</span></div>}
        <div className="kpi"><span className="kpi-label">Achats fournisseurs + sous-traitance</span><span className="kpi-valeur">{euro(achats)}</span><span className="kpi-detail">chantiers signés en {kpi.annee}</span></div>
        <div className="kpi"><span className="kpi-label">Charges variables directes</span><span className="kpi-valeur">{euro(variables)}</span><span className="kpi-detail">livraison, consommables, déplacements</span></div>
        <div className="kpi"><span className="kpi-label">Coût des heures de pose</span><span className="kpi-valeur">{euro(mo)}</span><span className="kpi-detail">réel si pointé, sinon prévu</span></div>
        <div className="kpi"><span className="kpi-label">Coût des SAV {kpi.annee}</span><span className="kpi-valeur">{euro(savAn)}</span><span className="kpi-detail">restant à la charge de l’entreprise</span></div>
        <div className={`kpi kpi-${kpi.tauxMarge === null ? '' : kpi.tauxMarge >= p.seuil_vert ? 'vert' : kpi.tauxMarge >= p.seuil_orange ? 'orange' : 'rouge'}`}><span className="kpi-label">Marge globale réalisée</span><span className="kpi-valeur">{euro(kpi.margeRealisee)}</span><span className="kpi-detail">{pct(kpi.tauxMarge)} sur chantiers terminés</span></div>
        {voitTout && <div className={`kpi ${kpi.resultatPrev >= 0 ? 'kpi-vert' : 'kpi-rouge'}`}><span className="kpi-label">Résultat prévisionnel</span><span className="kpi-valeur">{euro(kpi.resultatPrev)}</span><span className="kpi-detail">objectif × {pct(kpi.tauxRef)} − charges fixes</span></div>}
        {voitTout && <div className="kpi"><span className="kpi-label">Trésorerie</span><span className="kpi-valeur">{p.tresorerie_disponible !== null && p.tresorerie_disponible !== undefined ? euro(p.tresorerie_disponible) : '—'}</span><span className="kpi-detail">{p.tresorerie_date ? `au ${dateFr(p.tresorerie_date)}` : 'à renseigner dans Paramètres'}</span></div>}
        <div className={`kpi ${kpi.impayes > 0 ? 'kpi-rouge' : ''}`}><span className="kpi-label">Impayés échus</span><span className="kpi-valeur">{euro(kpi.impayes)}</span><span className="kpi-detail">{kpi.facturesImpayees.length} facture(s), TTC</span></div>
      </div>

      <div className="filtres">
        <input className="recherche" id="r-recherche" placeholder="Rechercher un chantier ou un client…" value={filtre.recherche} onChange={(e) => setFiltre({ ...filtre, recherche: e.target.value })} />
        <select id="r-etat" value={filtre.etat} onChange={(e) => setFiltre({ ...filtre, etat: e.target.value })} aria-label="Dossiers"><option value="signes">Chantiers signés</option><option value="termines">Chantiers terminés</option><option value="devis">Devis en cours (prévisionnel)</option><option value="tous">Tous</option></select>
        <select id="r-niveau" value={filtre.niveau} onChange={(e) => setFiltre({ ...filtre, niveau: e.target.value })} aria-label="Niveau"><option value="">Tous niveaux</option><option value="vert">Bonne rentabilité</option><option value="orange">Vigilance</option><option value="rouge">Insuffisante</option></select>
        <select id="r-tri" value={tri} onChange={(e) => setTri(e.target.value)} aria-label="Trier"><option value="taux">Trier : taux de marge croissant</option><option value="marge">Trier : marge décroissante</option><option value="pv">Trier : prix de vente</option><option value="numero">Trier : plus récents</option></select>
      </div>
      {lignes.length === 0 ? <div className="carte"><Vide titre="Aucun chantier à afficher" /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Chantier</th><th>Étape</th><th className="num">PV HT</th><th className="num">Coût de revient</th><th className="num">Marge</th><th className="num">Taux</th><th className="num">Heures prév. / pointées</th><th className="num">SAV</th></tr></thead>
            <tbody>
              {lignes.map((c) => (
                <tr key={c.id} className="cliquable" onClick={() => nav(`/chantiers/${c.id}`)}>
                  <td><span className={`feu feu-${c.r.niveau}`} /><strong>{c.numero}</strong> {c.clientNom}<div className="discret">{c.intitule} · {FAMILLES[c.famille_produit]}</div></td>
                  <td><Badge ton="soleil">{ETAPE_LABEL[c.etape]}</Badge></td>
                  <td className="num">{euro(c.prix_vente_ht)}</td><td className="num">{euro(c.r.cout)}</td>
                  <td className="num">{euro(c.r.marge)} <div className="discret">{c.r.definitif ? 'définitive' : 'estimée'}{c.r.alertes.length ? ' · ⚠ dérapage' : ''}</div></td>
                  <td className="num"><Badge ton={c.r.niveau}>{pct(c.r.tauxPv)}</Badge></td>
                  <td className="num">{nombre(c.heures_prevues)} / {nombre(c.heures_reelles)}</td>
                  <td className="num">{Number(c.cout_sav) ? euro(c.cout_sav) : '—'}</td>
                </tr>
              ))}
              <tr><td><strong>Total ({lignes.length})</strong></td><td /><td className="num"><strong>{euro(totaux.pv)}</strong></td><td className="num"><strong>{euro(totaux.cout)}</strong></td><td className="num"><strong>{euro(totaux.marge)}</strong></td><td className="num"><strong>{pct(totaux.pv ? (totaux.marge / totaux.pv) * 100 : null)}</strong></td><td /><td /></tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="discret">Coût de revient direct = achats + sous-traitance + main-d’œuvre + frais directs (+ SAV en réel). Taux de marge brute = marge ÷ prix de vente HT (équivalent du taux de marque). Le total utilise la marge réelle des chantiers terminés et la marge prévue des autres.</p>
    </div>
  );
}
