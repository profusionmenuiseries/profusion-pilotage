import { Link } from 'react-router-dom';
import { supabase, q } from '../lib/supabase.js';
import { useDonnees } from '../lib/hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { euro, debutSemaine, nomComplet } from '../lib/format.js';
import { EnTete, Badge, Chargement, Erreur } from '../components/ui.jsx';
import { margesAffaires, carnet, conversion, chargeSemaines, savOuvertsAge, ecartsFournisseurs } from '../lib/pointLundi.js';

const JOURS_PERIODE = 90;
const ROLES_POSE = ['poseur', 'metreur', 'sous_traitant'];

function Carte({ numero, titre, valeur, detail, children, ton }) {
  return (
    <div className="carte" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="discret" style={{ fontWeight: 600 }}>{numero}. {titre}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span className="kpi-valeur">{valeur}</span>
        {ton && <Badge ton={ton.couleur}>{ton.texte}</Badge>}
      </div>
      {detail && <div className="discret">{detail}</div>}
      {children}
    </div>
  );
}

/** Le point du lundi : 6 indicateurs à lire en début de semaine (calculés sur les données de la société, droits appliqués par la base) */
/** Carnet de commandes des 4 derniers lundis (estimation à partir des dates de signature et de pose) */
function TendanceCarnet({ t }) {
  const max = Math.max(1, ...t.map((x) => Number(x.montant) || 0));
  const ecart = (Number(t[t.length - 1].montant) || 0) - (Number(t[0].montant) || 0);
  return (
    <div style={{ marginTop: 4 }}>
      <div className="discret" style={{ marginBottom: 4 }}>Sur 4 semaines : <b style={{ color: ecart > 0 ? 'var(--vert, #1e7b3a)' : ecart < 0 ? 'var(--rouge, #b3261e)' : undefined }}>{ecart > 0 ? `+${euro(ecart)}` : ecart < 0 ? `−${euro(-ecart)}` : 'stable'}</b></div>
      {t.map((x) => (
        <div key={x.semaine} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <span className="discret" style={{ width: 70 }}>{new Date(x.semaine).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}</span>
          <div style={{ flex: 1, background: 'var(--fond-discret, #eef1f5)', borderRadius: 3, height: 8 }}><div style={{ width: `${Math.max(2, Math.round(((Number(x.montant) || 0) / max) * 100))}%`, height: 8, borderRadius: 3, background: 'var(--primaire, #2563eb)' }} /></div>
          <span style={{ width: 90, textAlign: 'right' }}>{euro(x.montant)}</span>
        </div>
      ))}
    </div>
  );
}

export default function PointLundi() {
  const { parAgence, agenceActive, equipe, parId } = useAuth();
  const depuis = new Date(Date.now() - JOURS_PERIODE * 86400000);
  const lundi = debutSemaine(new Date());
  const debutMois = new Date(); debutMois.setDate(1); debutMois.setHours(0, 0, 0, 0);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [renta, devis, evts, sav, ecarts] = await Promise.all([
      q(supabase.from('v_rentabilite').select('*').limit(3000)),
      q(supabase.from('chantiers').select('id, date_devis, date_signature, etape, commercial_id, agence_id').gte('date_devis', depuis.toISOString().slice(0, 10)).is('archive_le', null)),
      q(supabase.from('evenements').select('categorie, debut, fin, statut, responsable_id, equipe, intervenants, agence_id').gte('debut', lundi.toISOString()).lt('debut', new Date(lundi.getTime() + 13 * 7 * 86400000).toISOString())),
      q(supabase.from('sav').select('id, numero, client_nom, produit, statut, date_declaration, created_at, agence_id').not('statut', 'in', '(resolu,cloture)')),
      q(supabase.from('commandes_lignes').select('commande_id, agence_id, controle, commandes(fournisseurs(nom))').in('controle', ['ecart', 'correction_demandee', 'corrige']).gte('controle_le', debutMois.toISOString())),
    ]);
    // Tendance du carnet sur 4 lundis (calculée par la base, uniquement sur les sociétés dont on voit les chiffres)
    const tendance = await q(supabase.rpc('tendance_carnet', { p_agence: agenceActive || null, p_semaines: 4 })).catch(() => []);
    return { renta: parAgence(renta), devis: parAgence(devis), evts: parAgence(evts), sav: parAgence(sav), ecarts: parAgence(ecarts), tendance };
  }, [agenceActive]);

  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  if (chargement && !data) return <Chargement />;
  const equipePose = parAgence(equipe || []).filter((u) => u.actif && ROLES_POSE.includes(u.role));
  const capacite = equipePose.reduce((s, u) => s + (Number(u.contrat_heures) || 35), 0);
  const m = margesAffaires(data.renta, depuis);
  const c = carnet(data.renta, equipePose.length);
  const cv = conversion(data.devis, depuis);
  const ch = chargeSemaines(data.evts, capacite, lundi);
  const s = savOuvertsAge(data.sav);
  const f = ecartsFournisseurs(data.ecarts);
  const charge3 = ch.slice(0, 4).reduce((t, x) => t + x.heures, 0);
  return (
    <div className="pile">
      <EnTete titre="Le point du lundi" sousTitre={`Six indicateurs pour démarrer la semaine. Période d’analyse : ${JOURS_PERIODE} derniers jours.`} />
      <div className="grille" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Carte numero={1} titre="Marge réelle des affaires posées" valeur={m.tauxMoyen === null ? '—' : `${m.tauxMoyen} %`} detail={`${m.nb} affaire(s) posée(s) · achats réels, heures pointées et SAV inclus`}
          ton={m.sousSeuil.length ? { couleur: 'rouge', texte: `${m.sousSeuil.length} sous le seuil` } : m.nb ? { couleur: 'vert', texte: 'Toutes au-dessus du seuil' } : null}>
          {m.sousSeuil.slice(0, 5).map((x) => <Link key={x.id} to={`/chantiers/${x.id}`} className="discret">{x.numero} · {x.intitule} : <b>{x.taux ?? '—'} %</b></Link>)}
          {m.sousSeuil.length > 0 && <p className="discret" style={{ margin: 0 }}>À revoir avec l’équipe cette semaine : où est partie la marge ?</p>}
        </Carte>
        <Carte numero={2} titre="Carnet de commandes" valeur={c.jours === null ? euro(c.montant) : `${c.jours} jours`} detail={`${c.nb} affaire(s) signée(s) à poser · ${euro(c.montant)} HT · ${Math.round(c.heures)} h de pose prévues${equipePose.length ? ` pour ${equipePose.length} poseur(s)` : ''}`}>
          {c.sansHeures > 0 && <p className="discret" style={{ margin: 0 }}>{c.sansHeures} affaire(s) sans heures de pose prévues : le carnet en jours est sous-estimé.</p>}
          {!equipePose.length && <p className="discret" style={{ margin: 0 }}>Ajoutez vos poseurs dans Paramètres pour convertir le carnet en jours de travail.</p>}
          {data.tendance?.length > 1 && <TendanceCarnet t={data.tendance} />}
        </Carte>
        <Carte numero={3} titre="Transformation des devis" valeur={cv.taux === null ? '—' : `${cv.taux} %`} detail={`${cv.emis} devis émis · ${cv.signes} signé(s) · ${cv.perdus} perdu(s) · ${cv.enCours} en attente`}>
          {cv.parCommercial.slice(0, 5).map((x) => <div key={x.id || 'na'} className="discret">{x.id ? nomComplet(parId?.[x.id]) || 'Commercial' : 'Sans commercial'} : <b>{x.taux ?? '—'} %</b> ({x.signes}/{x.emis})</div>)}
          <p className="discret" style={{ margin: 0 }}>À comparer à vos mois précédents : très haut, vos prix sont peut-être bas ; très bas, vos devis partent tard ou sans relance.</p>
        </Carte>
        <Carte numero={4} titre="Charge planifiée à 3 mois" valeur={capacite ? `${Math.round((charge3 / (capacite * 4)) * 100)} %` : `${charge3} h`} detail={capacite ? `sur les 4 prochaines semaines · capacité ${capacite} h / semaine` : 'sur les 4 prochaines semaines'}>
          <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 60 }} aria-label="Charge par semaine sur 13 semaines">
            {ch.map((x, i) => <div key={i} title={`Semaine du ${x.debut.toLocaleDateString('fr-FR')} : ${x.heures} h${x.taux !== null ? ` (${x.taux} %)` : ''}`}
              style={{ flex: 1, height: `${Math.max(4, Math.min(100, x.taux ?? (x.heures ? 50 : 0)))}%`, borderRadius: 3, background: x.taux === null ? 'var(--bleu)' : x.taux > 100 ? 'var(--rouge)' : x.taux < 50 ? 'var(--orange)' : 'var(--vert)' }} />)}
          </div>
          <p className="discret" style={{ margin: 0 }}>Charge faible : accélérer la vente. Charge pleine : annoncer des délais plus longs ou sous-traiter.</p>
        </Carte>
        <Carte numero={5} titre="SAV ouverts" valeur={s.nb} detail={s.ageMoyen === null ? 'Aucun SAV en cours' : `âge moyen ${s.ageMoyen} jours`} ton={s.anciens.length ? { couleur: 'rouge', texte: `${s.anciens.length} de plus de 14 jours` } : null}>
          {s.anciens.slice(0, 5).map((x) => <Link key={x.id} to={`/sav/${x.id}`} className="discret">{x.numero} · {x.client_nom || 'Client'} · {x.produit || 'SAV'} : <b>{x.age} j</b></Link>)}
        </Carte>
        <Carte numero={6} titre="Écarts d’ARC du mois" valeur={f.reduce((t, x) => t + x.ecarts, 0)} detail="lignes d’ARC différentes de la commande, par fournisseur">
          {f.slice(0, 5).map((x) => <div key={x.fournisseur} className="discret">{x.fournisseur} : <b>{x.ecarts}</b> écart(s) sur {x.commandes} commande(s)</div>)}
          {f.length > 0 && <p className="discret" style={{ margin: 0 }}>Un argument pour la prochaine négociation, et un signal de futurs SAV.</p>}
        </Carte>
      </div>
    </div>
  );
}
