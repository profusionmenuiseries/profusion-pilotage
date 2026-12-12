// Propositions de pose : dossiers dont le matériel est commandé (ARC reçus), créneaux libres des équipes, proximité des chantiers
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, MapPin, Truck, Clock, AlertTriangle } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { ajouterJours, dateFr, semaineDe } from '../lib/format.js';
import { ETAPES_AVANT_POSE } from '../lib/constantes.js';
import { proposerPoses, equipesDePose, memePersonne } from '../lib/propositionsPose.js';
import { Bouton, Badge, Chargement, Erreur, useToast } from './ui.jsx';
import { signalerMaj } from './Formulaires.jsx';
import { useEquipesPose, membresEquipe } from './Intervenants.jsx';

const jourCourt = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const enLots = async (ids, f) => { const out = []; for (let i = 0; i < ids.length; i += 150) out.push(...(await f(ids.slice(i, i + 150)))); return out; };

async function charger(parAgence) {
  const maintenant = new Date();
  const chs = parAgence(await q(supabase.from('chantiers').select('id, numero, intitule, etape, adresse, code_postal, ville, lat, lng, client_id, agence_id, clients(nom, prenom)').in('etape', ETAPES_AVANT_POSE).is('archive_le', null).limit(1000)));
  const ids = chs.map((c) => c.id);
  const [cmds, metres, evts] = await Promise.all([
    enLots(ids, (l) => q(supabase.from('commandes').select('id, chantier_id, statut, objet, date_commande, date_ar, date_livraison_prevue, date_livraison_reelle, fournisseurs(nom)').in('chantier_id', l))),
    enLots(ids, (l) => q(supabase.from('metres').select('chantier_id, entete').in('chantier_id', l))),
    q(supabase.from('evenements').select('id, titre, categorie, debut, fin, statut, intervenants, responsable_id, equipe, chantier_id, agence_id').neq('statut', 'annule').gte('fin', ajouterJours(maintenant, -120).toISOString()).lte('debut', ajouterJours(maintenant, 120).toISOString()).limit(5000)),
  ]);
  const evtsAg = parAgence(evts);
  // Coordonnées des chantiers du planning (proximité)
  const coords = new Map(chs.map((c) => [c.id, c.lat != null ? { lat: Number(c.lat), lng: Number(c.lng) } : null]));
  const manquants = [...new Set(evtsAg.map((e) => e.chantier_id).filter((id) => id && !coords.has(id)))];
  (await enLots(manquants, (l) => q(supabase.from('chantiers').select('id, lat, lng').in('id', l)))).forEach((c) => coords.set(c.id, c.lat != null ? { lat: Number(c.lat), lng: Number(c.lng) } : null));
  const posesAVenir = new Set(evtsAg.filter((e) => e.categorie === 'pose' && new Date(e.fin) >= maintenant && e.chantier_id).map((e) => e.chantier_id));
  const dossiers = chs.filter((c) => !posesAVenir.has(c.id)).map((c) => {
    const t = metres.find((m) => m.chantier_id === c.id)?.entete?.temps || {};
    return { id: c.id, chantier: c, nom: [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(' ') || c.intitule, coords: coords.get(c.id), commandes: cmds.filter((x) => x.chantier_id === c.id), jours: Number(t.jours) || null, poseurs: Number(t.poseurs) || null };
  }).filter((d) => d.commandes.length);
  const passees = evtsAg.filter((e) => e.categorie === 'pose' && new Date(e.debut) < maintenant);
  return { dossiers, evts: evtsAg.map((e) => ({ ...e, coords: e.chantier_id ? coords.get(e.chantier_id) : null })), equipesConnues: equipesDePose(passees) };
}

export default function PropositionsPose() {
  const { actifs, parAgence } = useAuth();
  const toast = useToast();
  const [faits, setFaits] = useState({});
  const { data, erreur, chargement, recharger } = useDonnees(() => charger(parAgence), []);
  const [equipesPose] = useEquipesPose();
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  if (chargement || !data) return <Chargement />;
  const poseurs = actifs.filter((u) => ['poseur', 'sous_traitant'].includes(u.role));
  const parIdA = Object.fromEntries(actifs.map((u) => [u.id, u]));
  // Équipes de pose définies (Paramètres > Équipe), sinon celles qui ont posé ensemble ces derniers mois
  const equipes = equipesPose.length ? equipesPose.map((x) => membresEquipe(x, parIdA)).filter((l) => l.length) : data.equipesConnues.length ? data.equipesConnues : poseurs.map((u) => [`${(u.prenom || '').trim()} ${(u.nom || '').trim()}`]);
  const resultats = proposerPoses({ dossiers: data.dossiers, evts: data.evts, equipes, profils: actifs });
  const prets = resultats.filter((r) => r.pret), attente = resultats.filter((r) => !r.pret);

  const positionner = async (r, p) => {
    const d = r.dossier, c = d.chantier;
    const ids = p.equipe.map((nom) => actifs.find((u) => memePersonne(`${u.prenom || ''} ${u.nom || ''}`, nom))?.id).filter(Boolean);
    const externesP = p.equipe.filter((nom) => !actifs.some((u) => memePersonne(`${u.prenom || ''} ${u.nom || ''}`, nom)));
    const debut = new Date(p.debut); debut.setHours(8, 0, 0, 0);
    const fin = new Date(p.fin); fin.setHours(17, 0, 0, 0);
    try {
      await q(supabase.from('evenements').insert({
        titre: `${d.nom} - Pose`, categorie: 'pose', statut: 'a_confirmer', debut: debut.toISOString(), fin: fin.toISOString(),
        chantier_id: c.id, client_id: c.client_id, adresse: [c.adresse, c.code_postal, c.ville].filter(Boolean).join(' ') || null,
        intervenants: externesP, responsable_id: ids[0] || null, equipe: ids.slice(1), agence_id: c.agence_id,
      }));
      setFaits((f) => ({ ...f, [d.id]: p })); signalerMaj();
      toast(`Pose positionnée (à confirmer) le ${dateFr(debut)}`);
    } catch (e) { toast(e.message, 'erreur'); }
  };

  return (
    <div className="pile">
      <p className="discret" style={{ margin: 0 }}>Dossiers dont le matériel est commandé, sans pose au planning. La date au plus tôt suit la livraison annoncée dans l’ARC (semaine de livraison : fin de semaine), puis le premier créneau libre de chaque équipe, en privilégiant celle qui travaille déjà près du chantier. Le rendez-vous est posé « à confirmer » (hachuré), à confirmer avec le client.</p>
      {prets.length === 0 && <p className="discret">Aucun dossier prêt à planifier.</p>}
      {prets.map((r) => {
        const d = r.dossier, fait = faits[d.id];
        const derniere = d.commandes.filter((x) => x.date_livraison_prevue || x.date_livraison_reelle).map((x) => ({ f: x.fournisseurs?.nom, le: x.date_livraison_reelle || x.date_livraison_prevue, reelle: !!x.date_livraison_reelle }));
        return (
          <div key={d.id} className="carte pp-carte">
            <div className="pp-tete">
              <div><strong>{d.nom}</strong> <span className="discret">{d.chantier.numero}</span><div className="discret"><MapPin size={12} /> {[d.chantier.code_postal, d.chantier.ville].filter(Boolean).join(' ') || 'Adresse ?'}</div></div>
              <Link to={`/chantiers/${d.id}`} className="lien">Voir le dossier</Link>
            </div>
            <div className="pp-infos">
              {derniere.map((x, i) => <span key={i}><Truck size={13} /> {x.f || 'Fournisseur'} : {x.reelle ? `livré le ${dateFr(x.le)}` : `semaine ${semaineDe(new Date(x.le + 'T00:00'))} (${dateFr(x.le)})`}</span>)}
              <span><Clock size={13} /> {d.jours ? `${String(d.jours).replace('.', ',')} j${d.poseurs ? ` × ${d.poseurs} poseur${d.poseurs > 1 ? 's' : ''}` : ''}` : <>1 j <Badge ton="orange">temps à estimer au métré</Badge></>}</span>
              <span>Pose possible dès le <strong>{dateFr(r.pret)}</strong></span>
            </div>
            {fait ? <Badge ton="vert">Positionnée le {dateFr(fait.debut)} · {fait.equipe.join(' + ')} (à confirmer)</Badge> : r.propositions.length === 0 ? <p className="discret">Pas de créneau libre trouvé sur 8 semaines.</p> : (
              <div className="pp-props">{r.propositions.map((p, i) => (
                <button key={i} className={`pp-prop ${i === 0 ? 'pp-meilleure' : ''}`} onClick={() => positionner(r, p)}>
                  <CalendarPlus size={15} />
                  <span><b>{jourCourt(p.debut)}{p.jours > 1 ? ` → ${jourCourt(p.fin)}` : ''}</b> · {p.equipe.join(' + ')}
                    {p.proche && <em> · à {Math.round(p.proche.km)} km de « {p.proche.titre} » le {dateFr(p.proche.le)}</em>}</span>
                </button>
              ))}</div>
            )}
          </div>
        );
      })}
      {attente.length > 0 && (
        <details className="carte">
          <summary><AlertTriangle size={14} /> {attente.length} dossier{attente.length > 1 ? 's' : ''} en attente d’ARC ou de date de livraison</summary>
          <ul className="pp-attente">{attente.map((r) => (
            <li key={r.dossier.id}><Link to={`/chantiers/${r.dossier.id}`}>{r.dossier.nom}</Link> <span className="discret">{r.dossier.chantier.numero}</span> — {r.attente.map((x) => `${x.fournisseurs?.nom || 'Fournisseur'} (${x.date_ar ? 'date de livraison manquante' : 'ARC non reçu'}${x.date_commande ? `, commandé le ${dateFr(x.date_commande)}` : ''})`).join(', ')}</li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
