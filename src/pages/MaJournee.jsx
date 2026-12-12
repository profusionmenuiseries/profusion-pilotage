import BoutonArrivee from '../components/BoutonArrivee.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navigation, Phone, Wrench, ChevronRight, ClipboardCheck, CheckCircle2, Ruler } from 'lucide-react';
import { supabase, q, COLS_SAV } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { heureFr, isoJour, lienGps, lienWaze, jourLong, ajouterJours } from '../lib/format.js';
import { CATEGORIES_EVT, STATUT_SAV, SAV_OUVERT } from '../lib/constantes.js';
import { Badge, Chargement, Erreur, Modal } from '../components/ui.jsx';
import { CompteRenduForm } from './ComptesRendus.jsx';
import { LienAgenda } from '../components/LienAgenda.jsx';
import { memoriser, relire, erreurReseau, ROLES_HORS_LIGNE } from '../lib/horsLigne.js';

/**
 * Écran du poseur : le matin, ses chantiers du jour ; un bouton pour y aller (Maps), un pour appeler le client,
 * et en fin de chantier, le rapport écrit avec photos.
 */
export default function MaJournee() {
  const { profil } = useAuth();
  const [rapportPour, setRapportPour] = useState(null);
  const debut = new Date(); debut.setHours(0, 0, 0, 0);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    try {
      const r = await chargerJournee();
      if (ROLES_HORS_LIGNE.includes(profil.role)) memoriser('majournee', profil.id, r);
      return r;
    } catch (e) {
      // Pas de réseau sur le chantier : on montre la dernière version gardée sur l'appareil
      const copie = erreurReseau(e) ? relire('majournee', profil.id) : null;
      if (copie) return { ...copie.donnees, copieDu: copie.date };
      throw e;
    }
  }, [profil.id]);
  async function chargerJournee() {
    const moi = profil.id;
    const [evts, sav] = await Promise.all([
      q(supabase.from('evenements').select('*, chantiers(id, numero, intitule, adresse, code_postal, ville, lat, lng, clients(civilite, nom, prenom, telephone)), sav(telephone, client_nom, adresse)')
        .or(`responsable_id.eq.${moi},equipe.cs.{${moi}}`).gte('fin', debut.toISOString()).lt('debut', ajouterJours(debut, 2).toISOString())
        .neq('statut', 'annule').not('categorie', 'in', '(conge,absence,reunion,formation)').order('debut')),
      q(supabase.from('sav').select(COLS_SAV).eq('assigne_a', moi).order('date_declaration', { ascending: false })),
    ]);
    const { data: rapports } = await supabase.from('comptes_rendus').select('evenement_id').in('evenement_id', evts.map((e) => e.id).concat('00000000-0000-0000-0000-000000000000'));
    const faits = new Set((rapports || []).map((r) => r.evenement_id));
    return { evts: evts.map((e) => ({ ...e, rapport: faits.has(e.id) })), sav: sav.filter((s) => SAV_OUVERT(s.statut)) };
  }
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const today = isoJour();
  const jour = (data?.evts || []).filter((e) => isoJour(e.debut) <= today);
  const demain = (data?.evts || []).filter((e) => isoJour(e.debut) > today);

  return (
    <div>
      <div className="terrain-bonjour">
        <div><h1>Bonjour {profil.prenom}</h1><p><span className="date">{jourLong(new Date())}</span> · {jour.length ? `${jour.length} chantier${jour.length > 1 ? 's' : ''} aujourd’hui` : 'aucun chantier aujourd’hui'}</p></div>
        <LienAgenda className="btn btn-secondaire" libelle="Mon agenda sur le téléphone" />
      </div>
      {data?.copieDu && <div className="bandeau bandeau-alerte" role="status"><span><b>Hors connexion</b> : voici vos interventions telles qu’enregistrées le {new Date(data.copieDu).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}. Elles se mettront à jour au retour du réseau.</span></div>}
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {rapportPour && (
        <Modal titre={`Rapport de fin de chantier — ${rapportPour.titre}`} onClose={() => setRapportPour(null)} large>
          <CompteRenduForm evenement={rapportPour} onFini={() => { setRapportPour(null); recharger(); }} />
        </Modal>
      )}
      {chargement && !data ? <Chargement /> : (
        <div className="pile">
          <h2 className="section-titre" style={{ margin: 0 }}>Mes chantiers du jour</h2>
          {jour.length === 0 && <div className="carte"><p className="discret" style={{ margin: 0 }}>Rien de prévu aujourd’hui. Votre planning complet est dans « Planning ».</p></div>}
          {jour.map((e) => <CarteChantier key={e.id} e={e} onRapport={() => setRapportPour(e)} />)}

          {demain.length > 0 && (
            <>
              <h2 className="section-titre" style={{ margin: 0 }}>Demain</h2>
              <div className="carte" style={{ padding: '4px 14px' }}>
                {demain.map((e) => <div key={e.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{heureFr(e.debut)} · {e.titre}</div>{adresseDe(e) && <div className="ligne-meta"><span>{adresseDe(e)}</span></div>}</div></div>)}
              </div>
            </>
          )}

          {(data?.sav || []).length > 0 && (
            <>
              <h2 className="section-titre" style={{ margin: 0 }}>Mes SAV</h2>
              <div className="carte" style={{ padding: '4px 14px' }}>
                {data.sav.map((s) => (
                  <Link key={s.id} to={`/sav/${s.id}`} className="ligne">
                    <Wrench size={18} />
                    <div className="ligne-corps"><div className="ligne-titre">{s.client_nom} · {s.produit}</div><div className="ligne-meta"><span>{s.numero}</span>{s.adresse && <span>{s.adresse}</span>}</div></div>
                    <Badge ton={s.urgence === 'urgente' ? 'rouge' : STATUT_SAV[s.statut].ton}>{s.urgence === 'urgente' ? 'Urgent' : STATUT_SAV[s.statut].label}</Badge>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const adresseDe = (e) => e.adresse || [e.chantiers?.adresse, e.chantiers?.code_postal, e.chantiers?.ville].filter(Boolean).join(' ');

function CarteChantier({ e, onRapport }) {
  const cl = e.chantiers?.clients;
  const client = [cl?.civilite, cl?.prenom, cl?.nom].filter(Boolean).join(' ');
  const adresse = adresseDe(e) || e.sav?.adresse || '';
  const fait = e.rapport || e.statut === 'termine';
  return (
    <div className="carte carte-chantier" style={{ borderLeftColor: CATEGORIES_EVT[e.categorie]?.couleur }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <span className="heure">{heureFr(e.debut)} – {heureFr(e.fin)}</span>
        {fait ? <Badge ton="vert">Rapport envoyé</Badge> : <Badge>{CATEGORIES_EVT[e.categorie]?.label}</Badge>}
      </div>
      <strong style={{ fontSize: '1.1rem' }}>{client || e.titre}</strong>
      {client && e.chantiers?.intitule && <span>{e.chantiers.intitule}</span>}
      {adresse && <span className="discret">{adresse}</span>}
      {e.instructions && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{e.instructions}</p>}
      <div className="boutons-terrain">
        {adresse && <a className="btn btn-secondaire" href={lienWaze(adresse)} target="_blank" rel="noreferrer"><Navigation size={16} /> Waze</a>}
        {adresse && <a className="btn btn-secondaire" href={lienGps(adresse)} target="_blank" rel="noreferrer">Maps</a>}
        {!fait && <BoutonArrivee telephone={cl?.telephone || e.sav?.telephone} adresse={adresse} lat={e.lat || e.chantiers?.lat} lng={e.lng || e.chantiers?.lng} agenceId={e.agence_id} />}
        {cl?.telephone && <a className="btn btn-secondaire" href={`tel:${cl.telephone.replace(/\s/g, '')}`}><Phone size={16} /> Appeler le client</a>}
        {e.chantier_id && <Link className="btn btn-secondaire" to={`/chantiers/${e.chantier_id}`}>Le dossier <ChevronRight size={16} /></Link>}
        {e.sav_id && <Link className="btn btn-secondaire" to={`/sav/${e.sav_id}`}>Le SAV <ChevronRight size={16} /></Link>}
      </div>
      {e.categorie === 'metrage' && e.chantier_id
        ? <Link className="btn btn-primaire" style={{ padding: 14 }} to={`/metre/${e.chantier_id}`}><Ruler size={18} /> {fait ? 'Revoir le métré' : 'Faire le métré'}</Link>
        : fait
          ? <span className="discret"><CheckCircle2 size={14} /> Rapport de fin de chantier envoyé au bureau</span>
          : <button className="btn btn-primaire" style={{ padding: 14 }} onClick={onRapport}><ClipboardCheck size={18} /> Rapport de fin de chantier</button>}
    </div>
  );
}
