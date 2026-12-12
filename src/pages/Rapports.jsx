import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, CalendarDays, Wrench, ListChecks, Truck, Receipt, UserX } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, pct, dateFr, heureFr, isoJour, ajouterJours, debutSemaine, nomComplet, jourLong, nombre } from '../lib/format.js';
import { CATEGORIES_EVT, PRIORITES } from '../lib/constantes.js';
import { Bouton, Badge, Chargement, Erreur, EnTete, Onglets } from '../components/ui.jsx';

export default function Rapports() {
  const { voitTout } = useAuth();
  const [onglet, setOnglet] = useState(new Date().getDay() === 1 && voitTout ? 'hebdo' : 'jour');
  return (
    <div>
      <EnTete titre="Rapports" sousTitre="La synthèse du jour chaque matin, et celle de la semaine écoulée chaque lundi.">
        <Bouton variante="secondaire" icone={Printer} onClick={() => window.print()}>Imprimer / PDF</Bouton>
      </EnTete>
      {voitTout && <Onglets valeur={onglet} onChange={setOnglet} options={[['jour', 'Rapport du jour'], ['hebdo', 'Rapport hebdomadaire']]} />}
      {onglet === 'jour' || !voitTout ? <RapportJour /> : <RapportHebdo />}
    </div>
  );
}

function Bloc({ icone: I, titre, nb, children }) {
  return (
    <div className="carte">
      <div className="carte-tete"><h2><I size={16} /> {titre}</h2>{nb !== undefined && <Badge ton={nb ? 'soleil' : 'neutre'}>{nb}</Badge>}</div>
      {children}
    </div>
  );
}

function RapportJour() {
  const { parId, voitTout, parAgence, agenceActive } = useAuth();
  const debut = new Date(); debut.setHours(0, 0, 0, 0);
  const today = isoJour();
  const { data, erreur, chargement } = useDonnees(async () => {
    const [evts, sav, taches, commandes, factures, encaissements] = await Promise.all([
      q(supabase.from('evenements').select('*').lt('debut', ajouterJours(debut, 1).toISOString()).gt('fin', debut.toISOString()).neq('statut', 'annule').order('debut')),
      q(supabase.from('sav').select('id, numero, client_nom, produit, urgence, statut, agence_id').not('statut', 'in', '(resolu,cloture)')),
      q(supabase.from('taches').select('id, titre, echeance, priorite, responsable_id, agence_id').neq('statut', 'termine')),
      voitTout ? q(supabase.from('commandes').select('id, numero, objet, date_livraison_prevue, statut, agence_id, fournisseurs(nom)').not('statut', 'in', '(livree,a_passer)').lte('date_livraison_prevue', isoJour(ajouterJours(new Date(), 2)))) : Promise.resolve([]),
      voitTout ? q(supabase.from('factures').select('id, numero, montant_ttc, date_echeance, chantiers(numero, agence_id, clients(nom))').lte('date_echeance', isoJour(ajouterJours(new Date(), 7)))) : Promise.resolve([]),
      voitTout ? q(supabase.from('encaissements').select('facture_id, montant_ttc')) : Promise.resolve([]),
    ]);
    const enc = {}; encaissements.forEach((e) => { enc[e.facture_id] = (enc[e.facture_id] || 0) + Number(e.montant_ttc); });
    // Une société à la fois (sélecteur d'agence)
    return { evts: parAgence(evts), sav: parAgence(sav), taches: parAgence(taches), commandes: parAgence(commandes), factures: factures.filter((f) => !agenceActive || !f.chantiers?.agence_id || f.chantiers.agence_id === agenceActive).map((f) => ({ ...f, reste: Number(f.montant_ttc) - (enc[f.id] || 0) })).filter((f) => f.reste > 0.01) };
  }, [agenceActive]);
  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} />;
  const rdv = data.evts.filter((e) => ['rdv_commercial', 'metrage', 'reunion', 'formation'].includes(e.categorie));
  const chantiers = data.evts.filter((e) => ['pose', 'depannage', 'sav', 'livraison'].includes(e.categorie));
  const absences = data.evts.filter((e) => ['conge', 'absence'].includes(e.categorie));
  const urgentes = data.taches.filter((t) => t.priorite === 'urgente' || (t.echeance && t.echeance <= today)).sort((a, b) => (a.echeance || '').localeCompare(b.echeance || ''));
  const savATraiter = data.sav.filter((s) => s.urgence === 'urgente' || ['nouveau', 'a_analyser', 'a_programmer'].includes(s.statut));
  const ligneEvt = (e) => (
    <div key={e.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{heureFr(e.debut)} · {e.titre}</div><div className="ligne-meta"><span>{CATEGORIES_EVT[e.categorie].label}</span><span>{[e.responsable_id, ...(e.equipe || [])].map((u) => parId[u]?.prenom).filter(Boolean).join(', ')}</span>{e.adresse && <span>{e.adresse}</span>}</div></div></div>
  );
  return (
    <div>
      <p className="discret" style={{ textTransform: 'capitalize', marginTop: 0 }}>{jourLong(new Date())}</p>
      <div className="grille g2">
        <Bloc icone={CalendarDays} titre="Rendez-vous du jour" nb={rdv.length}>{rdv.length ? rdv.map(ligneEvt) : <p className="discret">Aucun rendez-vous.</p>}</Bloc>
        <Bloc icone={CalendarDays} titre="Chantiers et interventions prévus" nb={chantiers.length}>{chantiers.length ? chantiers.map(ligneEvt) : <p className="discret">Aucune intervention.</p>}</Bloc>
        <Bloc icone={Wrench} titre="SAV à traiter" nb={savATraiter.length}>{savATraiter.length ? savATraiter.map((s) => <Link key={s.id} to={`/sav/${s.id}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{s.numero} · {s.client_nom} — {s.produit}</div></div>{s.urgence === 'urgente' && <Badge ton="rouge">Urgent</Badge>}</Link>) : <p className="discret">Aucun SAV en attente.</p>}</Bloc>
        <Bloc icone={ListChecks} titre="Tâches urgentes ou du jour" nb={urgentes.length}>{urgentes.length ? urgentes.slice(0, 12).map((t) => <Link key={t.id} to={`/taches/${t.id}`} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{t.titre}</div><div className="ligne-meta"><span>{nomComplet(parId[t.responsable_id])}</span><span className={t.echeance < today ? 'retard' : ''}>{dateFr(t.echeance)}</span></div></div><Badge ton={PRIORITES[t.priorite].ton}>{PRIORITES[t.priorite].label}</Badge></Link>) : <p className="discret">Rien d’urgent.</p>}</Bloc>
        {voitTout && <Bloc icone={Truck} titre="Livraisons attendues (48 h) ou en retard" nb={data.commandes.length}>{data.commandes.length ? data.commandes.map((c) => <Link key={c.id} to="/commandes" className="ligne"><div className="ligne-corps"><div className="ligne-titre">{c.fournisseurs?.nom} — {c.objet}</div><div className="ligne-meta"><span className={c.date_livraison_prevue < today ? 'retard' : ''}>{dateFr(c.date_livraison_prevue)}</span><span>{c.numero}</span></div></div></Link>) : <p className="discret">Aucune livraison attendue.</p>}</Bloc>}
        <Bloc icone={UserX} titre="Absences" nb={absences.length}>{absences.length ? absences.map((e) => <div key={e.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{nomComplet(parId[e.responsable_id])}</div><div className="ligne-meta"><span>{CATEGORIES_EVT[e.categorie].label}</span><span>jusqu’au {dateFr(e.fin)}</span></div></div></div>) : <p className="discret">Toute l’équipe est présente.</p>}</Bloc>
        {voitTout && <Bloc icone={Receipt} titre="Factures et règlements à suivre" nb={data.factures.length}>{data.factures.length ? data.factures.sort((a, b) => a.date_echeance.localeCompare(b.date_echeance)).map((f) => <div key={f.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{f.numero || 'Facture'} — {f.chantiers?.clients?.nom}</div><div className="ligne-meta"><span className={f.date_echeance < today ? 'retard' : ''}>échéance {dateFr(f.date_echeance)}</span><span>reste {euro(f.reste, true)} TTC</span></div></div></div>) : <p className="discret">Aucune échéance proche.</p>}</Bloc>}
      </div>
    </div>
  );
}

function RapportHebdo() {
  const [lundi, setLundi] = useState(() => isoJour(ajouterJours(debutSemaine(new Date()), -7)));
  const { agenceActive, profil, estReseau } = useAuth();
  // Hors administrateur réseau : toujours le rapport de SA société
  const agenceRapport = agenceActive || (estReseau ? null : profil?.agence_id) || null;
  const { data: r, erreur, chargement, recharger } = useDonnees(() => q(supabase.rpc('rapport_hebdo', { p_lundi: lundi, p_agence: agenceRapport })), [lundi, agenceRapport]);
  if (chargement && !r) return <Chargement />;
  if (erreur) return <Erreur message={erreur} />;
  const k = (l, v, d, ton) => <div className={`kpi ${ton ? 'kpi-' + ton : ''}`}><span className="kpi-label">{l}</span><span className="kpi-valeur">{v}</span>{d && <span className="kpi-detail">{d}</span>}</div>;
  return (
    <div>
      <div className="filtres">
        <Bouton variante="secondaire" taille="petit" onClick={() => setLundi(isoJour(ajouterJours(lundi, -7)))}>‹</Bouton>
        <strong>Semaine du {dateFr(r.du)} au {dateFr(r.au)}</strong>
        <Bouton variante="secondaire" taille="petit" onClick={() => setLundi(isoJour(ajouterJours(lundi, 7)))} disabled={lundi >= isoJour(debutSemaine(new Date()))}>›</Bouton>
      </div>
      <div className="kpis">
        {k('CA signé', euro(r.ca_signe), `${r.nb_signes} devis signé(s)`)}
        {k('CA facturé', euro(r.ca_facture), `${r.nb_factures} facture(s) HT`)}
        {k('CA encaissé', euro(r.ca_encaisse), 'ramené en HT')}
        {k('Nouveaux devis', r.nouveaux_devis, euro(r.montant_devis))}
        {k('Taux de transformation', pct(r.taux_transformation), `signés / (signés + perdus) · ${r.devis_perdus} perdu(s)`)}
        {k('Chantiers terminés', r.chantiers_termines)}
        {k('Marge réalisée', euro(r.marge_realisee), `taux ${pct(r.taux_marge)}`)}
        {k('SAV ouverts / clôturés', `${r.sav_ouverts_semaine} / ${r.sav_resolus_semaine}`, `${r.sav_en_cours} en cours dont ${r.sav_urgents} urgent(s)`, r.sav_urgents ? 'rouge' : null)}
        {k('Heures enregistrées', `${nombre(r.heures)} h`, 'pointages validés')}
        {k('CA signé depuis janvier', euro(r.ca_signe_annee), `objectif ${euro(r.objectif)} · ${pct(r.objectif ? (r.ca_signe_annee / r.objectif) * 100 : null)}`)}
      </div>
      <div className="carte">
        <div className="carte-tete"><h2>Priorités de la semaine</h2></div>
        {(r.priorites || []).length === 0 ? <p className="discret">Aucune tâche urgente ou en retard.</p> : r.priorites.map((t, i) => <div key={i} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{t.titre}</div><div className="ligne-meta"><span>{dateFr(t.echeance)}</span></div></div><Badge ton={PRIORITES[t.priorite]?.ton}>{PRIORITES[t.priorite]?.label}</Badge></div>)}
      </div>
      <p className="discret">Chaque lundi à 7 h, ce rapport est envoyé en notification à la direction (et par e-mail une fois le service d’envoi configuré dans Paramètres → Rapports).</p>
    </div>
  );
}
