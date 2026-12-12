import { useEffect, useMemo, useState } from 'react';
import { Play, Coffee, Square, RotateCcw, Download, Check, X, PenLine } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { calculerJournee, heuresSup } from '../lib/calculs.js';
import { heures, heureFr, dateFr, isoJour, debutSemaine, ajouterJours, nomComplet, dateHeureFr, versLocalInput } from '../lib/format.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Champ, useToast } from '../components/ui.jsx';
import { exporterCsv } from '../lib/donnees.js';

const LIB = { debut_journee: 'Début de journée', debut_pause: 'Début de pause', fin_pause: 'Fin de pause', fin_journee: 'Fin de journée' };

export function usePointageDuJour() {
  const { profil } = useAuth();
  const [maintenant, setMaintenant] = useState(new Date());
  const debut = new Date(); debut.setHours(0, 0, 0, 0);
  const d = useDonnees(() => q(supabase.from('pointages').select('*').eq('user_id', profil.id).gte('horodatage', debut.toISOString()).order('horodatage')), [profil.id]);
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 30000); return () => clearInterval(t); }, []);
  const jour = calculerJournee(d.data || [], maintenant);
  return { ...d, jour };
}

export function BoutonsPointage({ jour, onFait }) {
  const { profil } = useAuth();
  const toast = useToast();
  const [envoi, setEnvoi] = useState(null);
  const pointer = async (type) => {
    setEnvoi(type);
    try { await q(supabase.from('pointages').insert({ type, user_id: profil.id })); toast(`${LIB[type]} enregistré à ${heureFr(new Date())}`); onFait?.(); }
    catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(null);
  };
  const e = jour.etat;
  return (
    <div className="pointage-gros">
      <Bouton variante="soleil" icone={Play} onClick={() => pointer('debut_journee')} disabled={e === 'en_service' || e === 'en_pause'} chargement={envoi === 'debut_journee'}>DÉBUT DE JOURNÉE</Bouton>
      <Bouton variante="secondaire" icone={Coffee} onClick={() => pointer('debut_pause')} disabled={e !== 'en_service'} chargement={envoi === 'debut_pause'}>DÉBUT DE PAUSE</Bouton>
      <Bouton variante="secondaire" icone={RotateCcw} onClick={() => pointer('fin_pause')} disabled={e !== 'en_pause'} chargement={envoi === 'fin_pause'}>FIN DE PAUSE</Bouton>
      <Bouton variante="primaire" icone={Square} onClick={() => pointer('fin_journee')} disabled={e !== 'en_service' && e !== 'en_pause'} chargement={envoi === 'fin_journee'}>FIN DE JOURNÉE</Bouton>
    </div>
  );
}

const ETATS = { hors_service: ['Pas encore pointé', 'neutre'], en_service: ['En service', 'vert'], en_pause: ['En pause', 'orange'], termine: ['Journée terminée', 'info'] };

export default function Pointage() {
  const { estGestion, voitTout } = useAuth();
  const [onglet, setOnglet] = useState('moi');
  return (
    <div>
      <EnTete titre="Pointage" sousTitre="Suivi simple du temps de travail. Aucune géolocalisation." />
      {voitTout && <Onglets valeur={onglet} onChange={setOnglet} options={[['moi', 'Mon pointage'], ['equipe', 'Équipe et paie']]} />}
      {onglet === 'moi' ? <MonPointage /> : <PointageEquipe peutValider={estGestion} />}
    </div>
  );
}

function MonPointage() {
  const { profil } = useAuth();
  const toast = useToast();
  const { data, jour, recharger } = usePointageDuJour();
  const [correction, setCorrection] = useState(false);
  const [f, setF] = useState({ type: 'debut_journee', horodatage: versLocalInput(new Date()), justification: '' });
  const debut30 = isoJour(ajouterJours(new Date(), -35));
  const hist = useDonnees(() => q(supabase.from('v_pointage_jours').select('*').eq('user_id', profil.id).gte('jour', debut30).order('jour', { ascending: false })), [profil.id]);
  const corrections = useDonnees(() => q(supabase.from('pointages').select('*').eq('user_id', profil.id).eq('manuel', true).order('created_at', { ascending: false }).limit(20)), [profil.id]);
  const lundi = isoJour(debutSemaine(new Date()));
  const semaine = (hist.data || []).filter((j) => j.jour >= lundi && j.jour < isoJour()).reduce((t, j) => t + (j.minutes_travail || 0), 0) + jour.minutesTravail;
  const hs = heuresSup(semaine, Number(profil.contrat_heures) || 35);
  const [etatLib, etatTon] = ETATS[jour.etat];

  const envoyerCorrection = async (e) => {
    e.preventDefault();
    if (!f.justification.trim()) return toast('Indiquez la raison de la correction.', 'erreur');
    try {
      await q(supabase.from('pointages').insert({ type: f.type, horodatage: new Date(f.horodatage).toISOString(), manuel: true, statut: 'en_attente', justification: f.justification.trim(), user_id: profil.id }));
      toast('Correction envoyée pour validation'); setCorrection(false); corrections.recharger();
    } catch (err) { toast(err.message, 'erreur'); }
  };

  return (
    <div className="grille g2">
      <div className="pile">
        <div className="carte">
          <div className="carte-tete"><h2>Aujourd’hui</h2><Badge ton={etatTon}>{etatLib}</Badge></div>
          <div className="pointage-etat">{heures(jour.minutesTravail)}</div>
          <p className="discret" style={{ marginTop: 0 }}>travaillées · pauses {heures(jour.minutesPause)}{jour.debut ? ` · arrivée ${heureFr(jour.debut)}` : ''}</p>
          <BoutonsPointage jour={jour} onFait={() => { recharger(); hist.recharger(); }} />
          <div className="liste" style={{ marginTop: 12 }}>
            {(data || []).map((p) => <div key={p.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{LIB[p.type]}</div></div><span className="num">{heureFr(p.horodatage)}</span>{p.manuel && <Badge ton={p.statut === 'valide' ? 'vert' : p.statut === 'refuse' ? 'rouge' : 'orange'}>{p.statut === 'en_attente' ? 'À valider' : p.statut === 'valide' ? 'Corrigé' : 'Refusé'}</Badge>}</div>)}
          </div>
          <Bouton variante="fantome" icone={PenLine} onClick={() => setCorrection(true)}>J’ai oublié de pointer</Bouton>
        </div>
        <div className="carte">
          <div className="carte-tete"><h2>Cette semaine</h2><span className="discret">Contrat {profil.contrat_heures} h</span></div>
          <dl className="infos">
            <dt>Heures travaillées</dt><dd className="num"><strong>{heures(semaine)}</strong></dd>
            <dt>Au-delà du contrat</dt><dd className="num">{hs.au_dela_contrat > 0 ? `${hs.au_dela_contrat} h` : '—'}</dd>
            <dt>Au-delà de 35 h</dt><dd className="num">{hs.au_dela_35 > 0 ? `${hs.au_dela_35} h` : '—'}</dd>
          </dl>
        </div>
      </div>
      <div className="pile">
        <div className="carte">
          <div className="carte-tete"><h2>Mon historique</h2></div>
          <div className="table-zone">
            <table><thead><tr><th>Jour</th><th>Arrivée</th><th>Départ</th><th className="num">Pauses</th><th className="num">Travail</th></tr></thead>
              <tbody>{(hist.data || []).map((j) => <tr key={j.jour}><td>{dateFr(j.jour)}</td><td>{heureFr(j.debut)}</td><td>{heureFr(j.fin)}</td><td className="num">{heures(j.minutes_pause)}</td><td className="num">{j.minutes_travail === null ? 'En cours' : heures(j.minutes_travail)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
        {(corrections.data || []).length > 0 && (
          <div className="carte"><div className="carte-tete"><h2>Mes corrections</h2></div>
            {corrections.data.map((p) => <div key={p.id} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{LIB[p.type]} — {dateHeureFr(p.horodatage)}</div><div className="ligne-meta"><span>{p.justification}</span></div></div><Badge ton={p.statut === 'valide' ? 'vert' : p.statut === 'refuse' ? 'rouge' : 'orange'}>{p.statut === 'en_attente' ? 'En attente' : p.statut === 'valide' ? 'Validée' : 'Refusée'}</Badge></div>)}
          </div>
        )}
      </div>
      {correction && (
        <Modal titre="Saisie manuelle" onClose={() => setCorrection(false)}>
          <form className="formulaire" onSubmit={envoyerCorrection}>
            <Champ label="Type"><select id="pc-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(LIB).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
            <Champ label="Date et heure réelles"><input id="pc-h" type="datetime-local" value={f.horodatage} onChange={(e) => setF({ ...f, horodatage: e.target.value })} /></Champ>
            <Champ label="Justification *" large aide="La correction sera prise en compte après validation par un responsable."><textarea id="pc-j" rows={2} value={f.justification} onChange={(e) => setF({ ...f, justification: e.target.value })} required /></Champ>
            <div className="actions-bas"><Bouton type="submit">Envoyer pour validation</Bouton></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function PointageEquipe({ peutValider }) {
  const { actifs, parId, profil } = useAuth();
  const toast = useToast();
  const [lundi, setLundi] = useState(() => debutSemaine(new Date()));
  const fin = ajouterJours(lundi, 7);
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [jours, attente, temps, absences] = await Promise.all([
      q(supabase.from('v_pointage_jours').select('*').gte('jour', isoJour(lundi)).lt('jour', isoJour(fin))),
      q(supabase.from('pointages').select('*').eq('statut', 'en_attente').order('horodatage')),
      q(supabase.from('temps_chantier').select('user_id, chantier_id, sav_id, minutes, chantiers(numero)').gte('debut', lundi.toISOString()).lt('debut', fin.toISOString())),
      q(supabase.from('evenements').select('responsable_id, categorie, debut, fin').in('categorie', ['conge', 'absence', 'formation']).lt('debut', fin.toISOString()).gt('fin', lundi.toISOString())),
    ]);
    return { jours, attente, temps, absences };
  }, [lundi.getTime()]);

  const lignes = useMemo(() => {
    if (!data) return [];
    return actifs.map((u) => {
      const j = data.jours.filter((x) => x.user_id === u.id);
      const min = j.reduce((t, x) => t + (x.minutes_travail || 0), 0);
      const pauses = j.reduce((t, x) => t + (x.minutes_pause || 0), 0);
      const t = data.temps.filter((x) => x.user_id === u.id);
      const hs = heuresSup(min, Number(u.contrat_heures) || 35);
      const abs = data.absences.filter((a) => a.responsable_id === u.id);
      return { u, min, pauses, jours: j.length, hs, chantier: t.filter((x) => x.chantier_id).reduce((s, x) => s + (x.minutes || 0), 0), sav: t.filter((x) => x.sav_id).reduce((s, x) => s + (x.minutes || 0), 0), absences: abs.map((a) => a.categorie).join(', ') };
    });
  }, [data, actifs]);

  const decider = async (p, statut) => {
    try { await q(supabase.from('pointages').update({ statut, valide_par: profil.id, valide_le: new Date().toISOString() }).eq('id', p.id)); toast(statut === 'valide' ? 'Correction validée' : 'Correction refusée'); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const exporter = async () => {
    const jours = await q(supabase.from('v_pointage_jours').select('*').gte('jour', isoJour(lundi)).lt('jour', isoJour(fin)).order('jour'));
    exporterCsv(`pointage-semaine-${isoJour(lundi)}.csv`, [['Collaborateur', (r) => nomComplet(parId[r.user_id])], ['Jour', (r) => dateFr(r.jour)], ['Arrivée', (r) => heureFr(r.debut)], ['Départ', (r) => heureFr(r.fin)], ['Pauses (min)', 'minutes_pause'], ['Travail (h)', (r) => (r.minutes_travail === null ? '' : Math.round(r.minutes_travail / 6) / 10)]], jours);
  };

  if (chargement && !data) return <Chargement />;
  if (erreur) return <Erreur message={erreur} onReessayer={recharger} />;
  return (
    <div className="pile">
      {data.attente.length > 0 && (
        <div className="carte">
          <div className="carte-tete"><h2>Corrections à valider</h2><Badge ton="orange">{data.attente.length}</Badge></div>
          {data.attente.map((p) => (
            <div key={p.id} className="ligne">
              <div className="ligne-corps"><div className="ligne-titre">{nomComplet(parId[p.user_id])} — {LIB[p.type]} le {dateHeureFr(p.horodatage)}</div><div className="ligne-meta"><span>« {p.justification} »</span><span>demandé le {dateHeureFr(p.created_at)}</span></div></div>
              {peutValider ? <><Bouton taille="petit" className="btn-valider" icone={Check} onClick={() => decider(p, 'valide')}>Valider</Bouton><Bouton taille="petit" variante="secondaire" icone={X} onClick={() => decider(p, 'refuse')}>Refuser</Bouton></> : <Badge ton="orange">En attente</Badge>}
            </div>
          ))}
        </div>
      )}
      <div className="filtres">
        <Bouton variante="secondaire" taille="petit" onClick={() => setLundi(ajouterJours(lundi, -7))}>‹</Bouton>
        <strong>Semaine du {dateFr(lundi)} au {dateFr(ajouterJours(fin, -1))}</strong>
        <Bouton variante="secondaire" taille="petit" onClick={() => setLundi(ajouterJours(lundi, 7))}>›</Bouton>
        <Bouton variante="secondaire" icone={Download} onClick={exporter}>Export paie (Excel / CSV)</Bouton>
      </div>
      <div className="table-zone">
        <table>
          <thead><tr><th>Collaborateur</th><th>Contrat</th><th className="num">Jours</th><th className="num">Heures</th><th className="num">Pauses</th><th className="num">Au-delà contrat</th><th className="num">Sur chantiers</th><th className="num">Sur SAV</th><th>Absences</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.u.id}>
                <td><strong>{nomComplet(l.u)}</strong></td><td>{l.u.contrat_heures} h</td><td className="num">{l.jours}</td><td className="num">{heures(l.min)}</td><td className="num">{heures(l.pauses)}</td>
                <td className="num">{l.hs.au_dela_contrat > 0 ? <Badge ton="orange">{l.hs.au_dela_contrat} h</Badge> : '—'}</td>
                <td className="num">{heures(l.chantier)}</td><td className="num">{heures(l.sav)}</td><td>{l.absences || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="discret">Seuls les pointages validés sont comptés. Les corrections manuelles sont prises en compte après validation par la direction ou un responsable. Toutes les modifications sont historisées.</p>
    </div>
  );
}
