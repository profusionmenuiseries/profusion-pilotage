// Accueil « Aujourd'hui » : où en sont les dossiers, ce qu'il faut faire maintenant, et (admins) les chiffres clés
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Phone, MessageSquare, CalendarDays, AlertTriangle, Eye, Inbox, Euro, ChevronRight, Wrench, Wallet, TrendingUp, FileSignature, Hourglass, CalendarPlus, FolderPlus, Check, Navigation } from 'lucide-react';
import { useActions } from '../components/Actions.jsx';
import { lienWaze } from '../lib/format.js';
import { supabase, q, fusionnerChiffres, parametresDe } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, heureFr, dateFr, isoJour, ajouterJours, jourLong, dateHeureFr } from '../lib/format.js';
import { PHASES, retard, prochaineAction } from '../lib/workflow.js';
import { argentDossiers, encaisseDuMois, devisEnAttente, joursSecurite } from '../lib/calculs.js';
import { PremiersPas } from '../components/Visuels.jsx';
import { CATEGORIES_EVT } from '../lib/constantes.js';
import { Chargement, Erreur } from '../components/ui.jsx';
import JourneeTerrain from '../components/JourneeTerrain.jsx';

const PHOTOS = ['baie-salon', 'facade-volets', 'pergola', 'store-banne', 'porte-entree', 'volets-battants'];
const nomDe = (c) => [c?.prenom, c?.nom].filter(Boolean).join(' ');

export default function Accueil() {
  const actions = useActions();
  const { profil, voitChiffres, estGestion, parAgence, agenceActive } = useAuth();
  // Connexion directe à Revel'Home (clé API) : synchro automatique toutes les heures, plus de favori à cliquer
  const [connexionRh, setConnexionRh] = useState(undefined);
  useEffect(() => {
    if (!estGestion) return;
    supabase.rpc('etat_connexions', { p_agence: agenceActive || profil?.agence_id || null })
      .then(({ data: l }) => setConnexionRh((l || []).find((x) => x.service === 'revelhome') || null), () => setConnexionRh(null));
  }, [estGestion, agenceActive, profil?.agence_id]);
  const debut = new Date(); debut.setHours(0, 0, 0, 0);
  const annee = new Date().getFullYear();
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    let ch = await q(supabase.from('chantiers').select('id, numero, intitule, etape, etape_depuis, updated_at, date_signature, date_devis, devis_envoye_le, devis_vues, devis_vu_le, commercial_id, responsable_id, agence_id, ville, reserves, archive_le, taux_tva, revelhome, clients(nom, prenom, telephone)').neq('etape', 'perdu').limit(6000));
    if (voitChiffres) ch = await fusionnerChiffres(ch, 'chantiers_finances');
    const [evts, msgs, demandes, factures, param, caMensuel, charges, commandes, sav, paiementsRecus, ignores] = await Promise.all([
      q(supabase.from('evenements').select('id, titre, categorie, debut, fin, adresse, chantier_id, statut, responsable_id, equipe, agence_id').gte('debut', debut.toISOString()).lt('debut', ajouterJours(debut, 1).toISOString()).neq('statut', 'annule').order('debut')),
      q(supabase.from('messages_client').select('id, chantier_id, texte, created_at, chantiers(id, agence_id, clients(nom, prenom))').eq('de_client', true).eq('lu', false).order('created_at', { ascending: false }).limit(20)),
      estGestion || voitChiffres ? q(supabase.from('demandes').select('id, statut, agence_id, montant_ht, derniere_activite, created_at, nom, prenom, telephone, commercial_id').in('statut', ['nouvelle', 'devis_envoye']).limit(5000)) : Promise.resolve([]),
      voitChiffres ? q(supabase.from('factures').select('id, chantier_id, numero, montant_ttc, taux_tva, date_echeance, encaissements(montant_ttc, date_encaissement)')) : Promise.resolve([]),
      voitChiffres ? parametresDe() : Promise.resolve(null),
      voitChiffres ? q(supabase.from('compte_resultat').select('agence_id, mois, montant').eq('annee', annee).eq('poste', 'ca')).catch(() => []) : Promise.resolve([]),
      voitChiffres ? q(supabase.from('charges').select('montant, frequence, actif, charge_comptable, agence_id')).catch(() => []) : Promise.resolve([]),
      voitChiffres ? q(supabase.from('commandes').select('montant_ht, taux_tva, statut, date_commande, agence_id').gte('date_commande', isoJour(ajouterJours(new Date(), -95)))).catch(() => []) : Promise.resolve([]),
      q(supabase.from('sav').select('id, numero, client_nom, produit, urgence, statut, agence_id').not('statut', 'in', '(resolu,cloture)').limit(500)).catch(() => []),
      voitChiffres ? q(supabase.from('paiements_recus').select('chantier_id, date_paiement, montant_ttc, nature').limit(20000)).catch(() => []) : Promise.resolve([]),
      voitChiffres ? q(supabase.from('chantiers').select('id, reglements_ignores').limit(20000)).catch(() => []) : Promise.resolve([]),
    ]);
    return { ch, evts, msgs, demandes: demandes.filter((d) => d.statut === 'nouvelle'), devisDemandes: demandes.filter((d) => d.statut === 'devis_envoye'), factures, caMensuel, objectif: Number(param?.objectif_ca_annuel || 0), solde: param?.tresorerie_disponible ?? null, soldeLe: param?.tresorerie_date || null, charges, commandes, sav, paiementsRecus, ignores: Object.fromEntries((ignores || []).map((x) => [x.id, x.reglements_ignores])) };
  }, [voitChiffres, estGestion]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const v = useMemo(() => {
    if (!data) return null;
    const mien = (c) => estGestion || voitChiffres || c.commercial_id === profil.id || c.responsable_id === profil.id;
    const tous = parAgence(data.ch).filter(mien);
    // Dossiers archivés (clôturés) : comptent dans le CA signé et l'argent, pas dans le suivi
    const ch = tous.filter((c) => !c.archive_le);
    const actifs = ch.filter((c) => !['cloture'].includes(c.etape));
    const parId = Object.fromEntries(ch.map((c) => [c.id, c]));
    const phases = PHASES.map((p) => {
      const l = actifs.filter((c) => p.etapes.includes(c.etape));
      return { ...p, nb: l.length, montant: l.reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0), retards: l.filter((c) => retard(c).enRetard).length };
    });
    const total = phases.reduce((s, p) => s + p.nb, 0) || 1;
    // Devis « chauds » : lus récemment ou plusieurs fois, pas encore signés
    const il7j = Date.now() - 7 * 86400000;
    const chauds = actifs.filter((c) => c.etape === 'devis' && (c.devis_vues >= 3 || (c.devis_vu_le && new Date(c.devis_vu_le).getTime() > il7j)))
      .sort((a, b) => new Date(b.devis_vu_le || 0) - new Date(a.devis_vu_le || 0)).slice(0, 6);
    const enRetard = actifs.filter((c) => !['prospect', 'devis', 'encaisse'].includes(c.etape) && retard(c).enRetard)
      .map((c) => ({ c, r: retard(c) })).sort((a, b) => (b.r.jours - b.r.max) - (a.r.jours - a.r.max)).slice(0, 6);
    // Argent : factures LMS, sinon règlements Revel'Home du dossier (acomptes / solde payés)
    const aujourd = isoJour();
    const moisCourant = aujourd.slice(0, 7);
    const ids = new Set(tous.map((c) => c.id));
    const factures = data.factures.filter((f) => ids.has(f.chantier_id));
    const encaissements = factures.flatMap((f) => (f.encaissements || []).map((e) => ({ ...e, facture_id: f.id })));
    const avecIgnores = tous.map((c) => ({ ...c, reglements_ignores: data.ignores?.[c.id] || [] }));
    const paiementsRecus = (data.paiementsRecus || []).filter((p) => ids.has(p.chantier_id));
    const argent = argentDossiers({ chantiers: avecIgnores, factures, encaissements, paiementsRecus });
    const encaisseMois = encaisseDuMois({ chantiers: avecIgnores, factures, encaissements, paiementsRecus }, moisCourant);
    const resteAEncaisser = argent.resteAEncaisser;
    const impayes = [];
    for (const f of factures) {
      const regle = (f.encaissements || []).reduce((s, e) => s + Number(e.montant_ttc), 0);
      const reste = Number(f.montant_ttc) - regle;
      if (reste > 1 && f.date_echeance && f.date_echeance < aujourd) impayes.push({ f, reste, c: parId[f.chantier_id] });
    }
    impayes.sort((a, b) => b.reste - a.reste);
    // CA de l'année : le tableau mensuel saisi (Chiffres > Résultat) fait foi ; à défaut, les dossiers signés dans l'appli
    const caLignes = parAgence(data.caMensuel || []);
    const signeTableau = caLignes.length > 0;
    const signeAn = signeTableau ? caLignes.reduce((s, x) => s + Number(x.montant || 0), 0)
      : tous.filter((c) => c.date_signature?.startsWith(String(annee))).reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0);
    const signeMois = tous.filter((c) => c.date_signature?.startsWith(moisCourant)).reduce((s, c) => s + Number(c.prix_vente_ht || 0), 0);
    const devis = devisEnAttente({ chantiers: actifs, demandes: parAgence(data.devisDemandes || []) });
    const treso = joursSecurite({ solde: data.solde, charges: parAgence(data.charges || []), commandes: parAgence(data.commandes || []) });
    const objectifMois = data.objectif ? data.objectif / 12 : 0;
    return {
      treso, objectifMois, savOuverts: parAgence(data.sav || []),
      phases, total, chauds, enRetard, impayes: impayes.slice(0, 6), nbImpayes: impayes.length, totalImpayes: impayes.reduce((s, x) => s + x.reste, 0),
      encaisseMois, resteAEncaisser, argent, signeAn, signeMois, signeTableau, devis,
      // Une société à la fois : jamais les rendez-vous, messages ou demandes d'une autre agence
      evts: parAgence(data.evts).filter((e) => estGestion || voitChiffres || e.responsable_id === profil.id || (e.equipe || []).includes(profil.id)),
    };
  }, [data, estGestion, voitChiffres, profil.id, parAgence, annee]);

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  const photo = PHOTOS[new Date().getDate() % PHOTOS.length];
  const msgs = data.msgs.filter((m) => !agenceActive || !m.chantiers?.agence_id || m.chantiers.agence_id === agenceActive);
  const demandesNv = parAgence(data.demandes);
  const nbAFaire = v.evts.length + msgs.length + v.enRetard.length + (voitChiffres ? v.nbImpayes : 0) + demandesNv.length;

  const savUrgents = v.savOuverts.filter((x) => x.urgence === 'urgente');
  const aFaire = [
    ...v.enRetard.map(({ c, r }) => ({ cle: 'r' + c.id, ton: 'rouge', lien: `/chantiers/${c.id}`, titre: nomDe(c.clients) || c.intitule, texte: prochaineAction(c), badge: `+${r.jours - r.max} j` })),
    ...savUrgents.map((x) => ({ cle: 's' + x.id, ton: 'rouge', lien: `/sav/${x.id}`, titre: `SAV urgent · ${x.client_nom}`, texte: x.produit, badge: x.numero })),
    ...msgs.slice(0, 5).map((m) => ({ cle: 'm' + m.id, ton: 'info', lien: m.chantier_id ? `/chantiers/${m.chantier_id}` : '/messagerie', titre: `Message de ${nomDe(m.chantiers?.clients) || 'client'}`, texte: m.texte })),
    // Relances de devis : envoyés il y a 3 à 14 jours sans réponse (les plus gros d'abord)
    ...parAgence(data.devisDemandes || []).filter((d) => (estGestion || voitChiffres || d.commercial_id === profil.id))
      .map((d) => ({ d, j: Math.floor((Date.now() - new Date(d.derniere_activite || d.created_at).getTime()) / 86400000) }))
      .filter((x) => x.j >= 3 && x.j <= 14).sort((a, b) => Number(b.d.montant_ht || 0) - Number(a.d.montant_ht || 0)).slice(0, 5)
      .map(({ d, j }) => ({ cle: 'dv' + d.id, ton: 'soleil', lien: '/demandes', titre: `Relancer ${[d.prenom, d.nom].filter(Boolean).join(' ')}`, texte: `devis envoyé il y a ${j} jours${d.telephone ? ` · ${d.telephone}` : ''}`, badge: voitChiffres && d.montant_ht ? euro(d.montant_ht) : `J+${j}` })),
    ...(demandesNv.length ? [{ cle: 'dem', ton: 'soleil', lien: '/demandes', titre: `${demandesNv.length} nouvelle${demandesNv.length > 1 ? 's' : ''} demande${demandesNv.length > 1 ? 's' : ''} de devis`, texte: 'À rappeler et à positionner au planning' }] : []),
    ...(voitChiffres ? v.impayes.map(({ f, reste, c }) => ({ cle: 'f' + f.id, ton: 'rouge', lien: `/chantiers/${f.chantier_id}`, titre: `Paiement en retard · ${nomDe(c?.clients) || f.numero}`, texte: `échéance du ${dateFr(f.date_echeance)}`, badge: euro(reste) })) : []),
  ];
  const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);

  return (
    <div className="accueil cockpit">
      <header className="ck-tete">
        <div>
          <p className="ck-date">{jourLong(new Date())}</p>
          <h1>Bonjour {profil.prenom}</h1>
          <p className="ck-resume">{data.ch.length === 0 ? 'Aucun dossier pour l’instant : commencez par déposer un devis signé.' : aFaire.length ? `${aFaire.length} point${aFaire.length > 1 ? 's' : ''} à traiter · ${v.evts.length} rendez-vous aujourd’hui` : `Tout est à jour · ${v.evts.length} rendez-vous aujourd’hui`}</p>
        </div>
        <div className="ck-actions">
          <button className="btn btn-secondaire" onClick={() => actions.ouvrir('evenement')}><CalendarPlus size={17} /> Rendez-vous</button>
          <button className="btn btn-secondaire" onClick={() => actions.ouvrir('sav')}><Wrench size={17} /> SAV</button>
          {estGestion && <button className="btn btn-secondaire" onClick={() => actions.ouvrir('dossier')}><FolderPlus size={17} /> Dossier</button>}
        </div>
      </header>

      {estGestion && (() => {
        if (connexionRh === undefined) return null;
        const auto = connexionRh?.statut === 'ok';
        const dates = parAgence(data.ch).map((c) => c.revelhome?.synchro).filter(Boolean);
        if (connexionRh?.derniere_synchro) dates.push(connexionRh.derniere_synchro);
        dates.sort();
        const der = dates[dates.length - 1];
        if (!der) return null;
        const h = Math.floor((Date.now() - new Date(der).getTime()) / 3600000);
        // Synchro automatique : on ne prévient que si elle est en panne depuis plus de 3 h
        if (h < (auto ? 3 : 12)) return null;
        return (
          <div className="carte" style={{ borderLeft: '4px solid var(--orange)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
            <div style={{ flex: '1 1 260px' }}>
              <strong>Revel’Home n’a pas été synchronisé depuis {h < 48 ? `${h} h` : `${Math.floor(h / 24)} jours`}</strong>
              <div className="discret">Dernier envoi le {dateHeureFr(der)}. Les devis acceptés et paiements depuis cette date n’apparaissent pas encore dans LMS.</div>
            </div>
            <a className="btn" href="https://pro.revelhome.app/projects/all?d%5BsortBy%5D=updated_at&d%5BsortOrder%5D=desc&f%5BincludeTerminated%5D=1" target="_blank" rel="noreferrer">Ouvrir Revel’Home</a>
          </div>
        );
      })()}

      {voitChiffres && (
        <section className="ck-kpis" aria-label="Indicateurs du mois">
          <Link to="/tableau-de-bord" className="ck-kpi">
            <span className="ck-ico" style={{ '--c': 'var(--bleu)' }}><FileSignature size={18} /></span>
            <span className="ck-lab">Signé ce mois-ci</span>
            <span className="ck-val">{euro(v.signeMois)}</span>
            {v.objectifMois > 0 ? <><span className="ck-jauge"><i style={{ width: `${pct(v.signeMois, v.objectifMois)}%` }} /></span><span className="ck-det">{pct(v.signeMois, v.objectifMois)} % de l’objectif mensuel</span></> : <span className="ck-det">HT, devis acceptés</span>}
          </Link>
          <Link to="/tableau-de-bord" className="ck-kpi">
            <span className="ck-ico" style={{ '--c': 'var(--vert)' }}><Euro size={18} /></span>
            <span className="ck-lab">Encaissé ce mois-ci</span>
            <span className="ck-val">{euro(v.encaisseMois)}</span>
            <span className="ck-det">TTC · acomptes et soldes</span>
          </Link>
          <Link to="/tableau-de-bord" className="ck-kpi">
            <span className="ck-ico" style={{ '--c': 'var(--orange)' }}><Hourglass size={18} /></span>
            <span className="ck-lab">Reste à encaisser</span>
            <span className="ck-val">{euro(v.resteAEncaisser)}</span>
            <span className="ck-det">{v.argent.demandesEnAttente > 0 ? `dont ${euro(v.argent.demandesEnAttente)} déjà demandés` : 'TTC, dossiers signés non soldés'}</span>
          </Link>
          <Link to="/demandes" className="ck-kpi">
            <span className="ck-ico" style={{ '--c': 'var(--info)' }}><TrendingUp size={18} /></span>
            <span className="ck-lab">Devis en attente</span>
            <span className="ck-val">{euro(v.devis.montant)}</span>
            <span className="ck-det">{v.devis.nb} devis HT · 3 derniers mois</span>
          </Link>
          <Link to="/tresorerie" className={`ck-kpi ${v.treso.jours !== null && v.treso.jours < 30 ? 'ck-alerte' : ''}`}>
            <span className="ck-ico" style={{ '--c': 'var(--anthracite)' }}><Wallet size={18} /></span>
            <span className="ck-lab">Trésorerie</span>
            {v.treso.solde === null ? <><span className="ck-val ck-vide">À saisir</span><span className="ck-det">Solde bancaire dans Trésorerie</span></> : <>
              <span className="ck-val">{euro(v.treso.solde)}</span>
              <span className="ck-det">{v.treso.jours !== null ? <><strong>{v.treso.jours} jours de sécurité</strong>{data.soldeLe ? ` · au ${dateFr(data.soldeLe)}` : ''}</> : data.soldeLe ? `au ${dateFr(data.soldeLe)}` : 'solde disponible'}</span>
            </>}
          </Link>
        </section>
      )}

      <section className="ck-carte ck-process" aria-label="Où en sont les dossiers">
        <div className="ck-carte-tete"><h2>Où en sont les dossiers</h2><Link to="/suivi" className="bloc-lien">Ouvrir le suivi</Link></div>
        <div className="ck-etapes" role="list">
          {v.phases.map((p, i) => (
            <Link key={p.cle} to={`/suivi#${p.cle}`} role="listitem" className="ck-etape" style={{ '--c': p.couleur }}>
              <span className="ck-etape-num">{String(i + 1).padStart(2, '0')}</span>
              <span className="ck-etape-nb">{p.nb}</span>
              <span className="ck-etape-nom">{p.nom}</span>
              {voitChiffres && p.montant > 0 && <span className="ck-etape-mt">{euro(p.montant)}</span>}
              {p.retards > 0 && <span className="ck-etape-retard">{p.retards} en retard</span>}
            </Link>
          ))}
        </div>
      </section>

      <div className="ck-grille">
        <section className="ck-carte">
          <div className="ck-carte-tete"><h2>À faire</h2><span className="ck-compte">{aFaire.length}</span></div>
          {aFaire.length === 0 ? <p className="ck-calme"><Check size={18} /> Rien en attente. Bonne journée.</p> : (
            <ul className="ck-liste">
              {aFaire.slice(0, 12).map((x) => (
                <li key={x.cle}><Link to={x.lien} className={`ck-item ck-${x.ton}`}>
                  <span className="ck-coche" aria-hidden="true" />
                  <span className="ck-item-corps"><strong>{x.titre}</strong>{x.texte && <small>{x.texte}</small>}</span>
                  {x.badge && <span className="ck-item-badge">{x.badge}</span>}
                  <ChevronRight size={17} />
                </Link></li>
              ))}
            </ul>
          )}
          {data.ch.length === 0 && <PremiersPas />}
        </section>

        <div className="pile">
          <JourneeTerrain />
          <section className="ck-carte">
            <div className="ck-carte-tete"><h2>Agenda du jour</h2><Link to="/planning" className="bloc-lien">Planning</Link></div>
            {v.evts.length === 0 ? <p className="ck-calme">Aucun rendez-vous aujourd’hui.</p> : (
              <ul className="ck-agenda">
                {[...v.evts].sort((a, b) => a.debut.localeCompare(b.debut)).map((e) => (
                  <li key={e.id} className={e.statut === 'a_confirmer' ? 'hachure' : ''} style={{ '--c': CATEGORIES_EVT[e.categorie]?.couleur || 'var(--bleu)' }}>
                    <span className="ck-heure">{heureFr(e.debut)}</span>
                    <Link to={e.chantier_id ? `/chantiers/${e.chantier_id}` : '/planning'} className="ck-rdv"><strong>{e.titre}</strong><small>{CATEGORIES_EVT[e.categorie]?.label}{e.statut === 'a_confirmer' ? ' · à confirmer' : ''}</small></Link>
                    {e.adresse && <a className="icone-btn" href={lienWaze(e.adresse)} target="_blank" rel="noreferrer" aria-label="Itinéraire Waze"><Navigation size={16} /></a>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {voitChiffres && (
            <section className="ck-carte ck-objectif">
              <span className="ck-lab">Signé en {annee}</span>
              <span className="ck-val">{euro(v.signeAn)}</span>
              {data.objectif > 0 ? <><span className="ck-jauge"><i style={{ width: `${pct(v.signeAn, data.objectif)}%` }} /></span><span className="ck-det">{pct(v.signeAn, data.objectif)} % de l’objectif de {euro(data.objectif)} HT</span></> : <span className="ck-det">HT</span>}
              {v.signeTableau && <span className="ck-det">Selon le tableau mensuel (Chiffres › Résultat)</span>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Bloc({ titre, sous, icone: I, lien, ton, children }) {
  return (
    <section className={`bloc ${ton ? 'bloc-' + ton : ''}`}>
      <header className="bloc-tete">
        <I size={18} aria-hidden="true" />
        <div><h2>{titre}</h2>{sous && <p>{sous}</p>}</div>
        {lien && <Link to={lien} className="bloc-lien">Tout voir</Link>}
      </header>
      <div className="bloc-corps">{children}</div>
    </section>
  );
}
