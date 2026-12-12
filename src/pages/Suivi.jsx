// Suivi des dossiers en colonnes (façon Krafteo) : chaque carte = un dossier, avec son sous-statut et sa prochaine action
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Search, MapPin, Wrench } from 'lucide-react';
import { supabase, q, COLS_CHANTIER, fusionnerChiffres } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, pct } from '../lib/format.js';
import { ETAPE_LABEL, STATUT_SAV, SAV_OUVERT, VISUEL_FAMILLE, faitCommercial } from '../lib/constantes.js';
import { PHASES, phaseDe, sousStatut, prochaineAction, retard } from '../lib/workflow.js';
import { EnTete, Avatar, Chargement, Erreur, useToast } from '../components/ui.jsx';
import { signalerMaj } from '../components/Formulaires.jsx';

export default function Suivi() {
  const nav = useNavigate();
  const toast = useToast();
  const { parId, actifs, parAgence, voitChiffres, profil, estGestion } = useAuth();
  const [recherche, setRecherche] = useState('');
  const [qui, setQui] = useState(profil.role === 'commercial' ? profil.id : '');
  const [enRetard, setEnRetard] = useState(false);
  const [survol, setSurvol] = useState(null);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    let ch = await q(supabase.from('chantiers').select(`${COLS_CHANTIER}, clients(nom, prenom)`).is('archive_le', null).not('etape', 'in', '(cloture,perdu)').order('etape_depuis', { ascending: true }).limit(3000));
    if (voitChiffres) ch = await fusionnerChiffres(ch, 'chantiers_finances');
    const [evts, sav, fac] = await Promise.all([
      q(supabase.from('evenements').select('chantier_id, categorie, debut, statut').in('categorie', ['rdv_commercial', 'metrage', 'pose', 'livraison']).not('chantier_id', 'is', null).gte('debut', new Date(Date.now() - 120 * 86400000).toISOString())),
      q(supabase.from('sav').select('id, numero, client_nom, produit, statut, urgence, adresse, assigne_a, agence_id').order('date_declaration', { ascending: false }).limit(500)),
      voitChiffres ? q(supabase.from('factures').select('chantier_id, type, montant_ttc, encaissements(montant_ttc)')) : Promise.resolve([]),
    ]);
    const evtsPar = {}; evts.forEach((e) => (evtsPar[e.chantier_id] ||= []).push(e));
    const payes = {};
    fac.forEach((f) => {
      const regle = (f.encaissements || []).reduce((s, e) => s + Number(e.montant_ttc), 0);
      if (regle >= Number(f.montant_ttc) - 0.01) (payes[f.chantier_id] ||= new Set()).add(f.type === 'acompte' ? 'acompte' : 'solde');
    });
    return { ch: ch.map((c) => ({ ...c, ctx: { evts: evtsPar[c.id] || [], acomptePaye: payes[c.id]?.has('acompte'), soldePaye: payes[c.id]?.has('solde') } })), sav: sav.filter((s) => SAV_OUVERT(s.statut)) };
  }, [voitChiffres]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const liste = useMemo(() => parAgence(data?.ch || []).filter((c) => {
    if (qui && c.commercial_id !== qui && c.responsable_id !== qui) return false;
    if (enRetard && !retard(c).enRetard) return false;
    if (!recherche) return true;
    return `${c.numero} ${c.intitule} ${c.clients?.nom} ${c.clients?.prenom || ''} ${c.ville || ''} ${c.ref_externe || ''}`.toLowerCase().includes(recherche.toLowerCase());
  }), [data, qui, enRetard, recherche, parAgence]);

  const deplacer = async (id, phase) => {
    const c = data.ch.find((x) => x.id === id);
    if (!c || phaseDe(c.etape)?.cle === phase.cle) return;
    try {
      await q(supabase.from('chantiers').update({ etape: phase.etapes[0] }).eq('id', id));
      toast(`${c.numero} → ${ETAPE_LABEL[phase.etapes[0]]}`); signalerMaj(); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };

  // Indicateurs de production (l'appli ne suit que les clients signés)
  const kpi = useMemo(() => {
    const tous = data?.ch || [];
    const dans = (...e) => tous.filter((c) => e.includes(c.etape)).length;
    return {
      aMetrer: dans('devis_signe'),
      enCommande: dans('metrage', 'commande', 'livraison'),
      poses: dans('planification', 'pose_en_cours'),
      retards: tous.filter((c) => retard(c).enRetard).length,
      signeHt: voitChiffres ? tous.filter((c) => !['reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape)).reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0) : null,
    };
  }, [data, voitChiffres]);

  if (chargement && !data) return <Chargement />;
  return (
    <div>
      <EnTete titre="Suivi des dossiers" sousTitre="Chaque dossier avance de colonne en colonne. Glissez une carte pour changer son étape, cliquez pour l’ouvrir." compact />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      <div className="kpis">
        <div className="kpi"><span className="kpi-label">À métrer</span><span className="kpi-valeur">{kpi.aMetrer}</span><span className="kpi-detail">devis signés, métrage à faire</span></div>
        <div className="kpi"><span className="kpi-label">En commande</span><span className="kpi-valeur">{kpi.enCommande}</span><span className="kpi-detail">de la commande à l’ARC contrôlé</span></div>
        <div className="kpi"><span className="kpi-label">Poses programmées</span><span className="kpi-valeur">{kpi.poses}</span><span className="kpi-detail">en attente de pose</span></div>
        <div className={`kpi ${kpi.retards ? 'kpi-rouge' : ''}`}><span className="kpi-label">Dossiers en retard</span><span className="kpi-valeur">{kpi.retards}</span><span className="kpi-detail">délai d’étape dépassé</span></div>
        {kpi.signeHt !== null && <div className="kpi"><span className="kpi-label">Carnet de commandes</span><span className="kpi-valeur">{euro(kpi.signeHt)}</span><span className="kpi-detail">HT, chantiers pas encore terminés</span></div>}
      </div>
      <div className="filtres">
        <div className="recherche-icone"><Search size={16} /><input className="recherche" id="suivi-recherche" placeholder="Client, n° de dossier, n° de devis, ville…" value={recherche} onChange={(e) => setRecherche(e.target.value)} /></div>
        {(estGestion || voitChiffres) && <select id="suivi-qui" value={qui} onChange={(e) => setQui(e.target.value)} aria-label="Collaborateur"><option value="">Toute l’équipe</option>{actifs.filter((u) => faitCommercial(u) || u.role === 'metreur').map((u) => <option key={u.id} value={u.id}>{u.prenom} {u.nom}</option>)}</select>}
        <label className="champ-case" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={enRetard} onChange={(e) => setEnRetard(e.target.checked)} id="suivi-retard" /> En retard seulement</label>
      </div>
      <div className="workflow">
        {PHASES.map((ph) => {
          const cartes = liste.filter((c) => ph.etapes.includes(c.etape));
          return (
            <section key={ph.cle} id={ph.cle} className={`wf-col ${survol === ph.cle ? 'survol' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setSurvol(ph.cle); }} onDragLeave={() => setSurvol(null)}
              onDrop={(e) => { e.preventDefault(); setSurvol(null); deplacer(e.dataTransfer.getData('text/plain'), ph); }}>
              <h3><span className="wf-pastille" style={{ background: ph.couleur }} />{ph.nom}<span className="wf-nb">{cartes.length}</span></h3>
              <div className="wf-cartes">
                {cartes.map((c) => {
                  const r = retard(c);
                  const st = sousStatut(c, c.ctx);
                  return (
                    <article key={c.id} className={`wf-carte ${r.enRetard ? 'retard' : ''}`} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)} onClick={() => nav(`/chantiers/${c.id}`)} title={prochaineAction(c, c.ctx)}>
                      <div className="wf-photo"><img src={VISUEL_FAMILLE(c.famille_produit)} alt="" loading="lazy" /><span className="wf-statut" style={{ color: ph.couleur }}>{st}</span></div>
                      <strong>{[c.clients?.prenom, c.clients?.nom].filter(Boolean).join(' ')}</strong>
                      <span className="wf-ref">{c.ref_externe || c.numero}{c.intitule ? ` · ${c.intitule}` : ''}</span>
                      {c.ville && <span className="wf-lieu"><MapPin size={12} /> {[c.code_postal, c.ville].filter(Boolean).join(' ')}</span>}
                      {prochaineAction(c, c.ctx) && <span className="wf-action">{prochaineAction(c, c.ctx)}</span>}
                      <div className="wf-pied">
                        <span className="wf-equipe">{[c.commercial_id, c.responsable_id].filter((v, i, a) => v && a.indexOf(v) === i).map((id) => <Avatar key={id} p={parId[id]} taille={22} />)}</span>
                        {r.enRetard ? <span className="wf-retard"><AlertTriangle size={12} /> {r.jours} j</span> : <span className="discret" style={{ fontSize: '.72rem' }}>{r.jours} j</span>}
                        {voitChiffres && Number(c.prix_vente_ht) > 0 && <span className="wf-montant">{euro(c.prix_vente_ht)}</span>}
                      </div>
                    </article>
                  );
                })}
                {cartes.length === 0 && <p className="discret" style={{ fontSize: '.8rem', textAlign: 'center' }}>Aucun dossier</p>}
              </div>
            </section>
          );
        })}
        <section className="wf-col">
          <h3><span className="wf-pastille" style={{ background: '#8E44AD' }} />SAV<span className="wf-nb">{data.sav.length}</span></h3>
          <div className="wf-cartes">
            {data.sav.map((s) => (
              <article key={s.id} className="wf-carte" onClick={() => nav(`/sav/${s.id}`)}>
                <span className="wf-statut" style={{ background: '#8E44AD22', color: '#8E44AD' }}>{STATUT_SAV[s.statut]?.label}</span>
                <strong>{s.client_nom}</strong>
                <span className="wf-ref">{s.numero} · {s.produit}</span>
                <div className="wf-pied"><span className="wf-equipe">{s.assigne_a && <Avatar p={parId[s.assigne_a]} taille={22} />}</span>{s.urgence === 'urgente' && <span className="wf-retard"><Wrench size={12} /> urgent</span>}</div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
