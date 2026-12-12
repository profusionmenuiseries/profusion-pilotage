import { TYPES_NC } from '../components/NonConformites.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ClipboardCheck, RotateCcw, Camera } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, dateHeureFr, isoJour, nomComplet } from '../lib/format.js';
import { Bouton, Badge, Modal, Chargement, Erreur, EnTete, Onglets, Vide, Champ, useToast, BoutonsPhotos, useConfirm } from '../components/ui.jsx';
import { PiecesJointes, PadSignature, ImageStockee, televerser } from '../components/Partages.jsx';
import { signalerMaj } from '../components/Formulaires.jsx';

/** Points de contrôle de fin de chantier : tous cochés pour déclarer le chantier terminé */
export const CONTROLES_FIN = [
  ['nettoye', 'Chantier nettoyé, déchets et anciennes menuiseries évacués'],
  ['finitions', 'Habillages, joints et finitions faits'],
  ['reglages', 'Ouvertures, moteurs et télécommandes testés et réglés'],
  ['explications', 'Fonctionnement et entretien expliqués au client'],
  ['photos', 'Photos du chantier fini prises'],
  ['pv', 'Fin de chantier (PV) signée par le client'],
];
export const CONTROLES_SAV = [
  ['nettoye', 'Lieu d’intervention propre'],
  ['reglages', 'Fonctionnement testé avec le client'],
  ['photos', 'Photos prises'],
  ['pv', 'Intervention signée par le client'],
];
const SOLDES = [['recupere', 'Solde récupéré (chèque, virement ou espèces)'], ['non_recupere', 'Solde non récupéré : le bureau doit relancer'], ['sans', 'Pas de solde à encaisser sur place']];
export const NOM_SOLDE = Object.fromEntries(SOLDES);

const STATUT_CR = { soumis: ['À valider', 'orange'], valide: ['Validé', 'vert'], a_corriger: ['À corriger', 'rouge'] };

/** Formulaire de compte rendu d'intervention (terrain) */
export function CompteRenduForm({ evenement, chantierId, savId, onFini }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const { profil } = useAuth();
  const [f, setF] = useState({ date_intervention: isoJour(), travaux_realises: '', termine: true, reste_a_faire: '', materiel_utilise: '', materiel_manquant: '', reserves: '', remarques_client: '', heures: '', satisfaction_client: 0 });
  const [signature, setSignature] = useState(null);
  const [signer, setSigner] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const estSav = !!(savId || evenement?.sav_id);
  const controles = estSav ? CONTROLES_SAV : CONTROLES_FIN;
  const [coches, setCoches] = useState({});
  const [solde, setSolde] = useState('');
  // Photos et signature cochées automatiquement dès qu'elles sont faites
  // Client absent à la fin : le poseur valide avec des photos, le bureau fera signer la fin de chantier
  const [clientAbsent, setClientAbsent] = useState(false);
  // Non-conformité (pièce défectueuse, problème fournisseur) : le chantier ne se termine pas, le bureau est prévenu
  const idChantier = chantierId || evenement?.chantier_id || null;
  const [nc, setNc] = useState(false);
  const [ncF, setNcF] = useState({ type: 'piece_defectueuse', produit: '', description: '' });
  const etat = { ...coches, ...(photos.length ? { photos: true } : {}), ...(signature ? { pv: true } : {}) };
  const pvOk = (k) => k === 'pv' && clientAbsent && !signature;
  const manquants = f.termine ? [
    ...controles.filter(([k]) => !etat[k] && !pvOk(k)).map(([, l]) => l),
    ...(clientAbsent && !signature && !photos.length ? ['Client absent : ajoutez les photos du chantier fini'] : []),
    ...(!estSav && !solde ? ['Solde : indiquez s’il a été récupéré'] : []),
  ] : [];
  const valider = async (e) => {
    e.preventDefault();
    if (!f.travaux_realises.trim()) return toast('Écrivez en quelques mots ce qui a été fait.', 'erreur');
    if (nc && !ncF.description.trim()) return toast('Non-conformité : décrivez le problème (pièce, défaut…).', 'erreur');
    // Jamais bloquant : le client n'est pas toujours là. Les points restants sont signalés au bureau, qui s'en occupe.
    if (manquants.length && !(await confirmer(`Points non faits : ${manquants.join(' · ')}.\n\nEnvoyer quand même ? Le bureau est prévenu et s’en occupe (signature du client, solde…).`, { titre: 'Envoyer le rapport', libelle: 'Envoyer quand même' }))) return;
    setEnvoi(true);
    try {
      const ligneCr = {
        evenement_id: evenement?.id || null, chantier_id: chantierId || evenement?.chantier_id || null, sav_id: savId || evenement?.sav_id || null, auteur_id: profil.id,
        date_intervention: f.date_intervention, travaux_realises: f.travaux_realises.trim(), termine: f.termine, reste_a_faire: f.reste_a_faire || null,
        materiel_utilise: f.materiel_utilise || null, materiel_manquant: f.materiel_manquant || null, reserves: f.reserves || null, remarques_client: f.remarques_client || null,
        heures: f.heures === '' ? null : Number(String(f.heures).replace(',', '.')), satisfaction_client: f.satisfaction_client || null,
        checklist: { ...Object.fromEntries(controles.map(([k]) => [k, !!etat[k]])), ...((clientAbsent || f.termine) && !signature ? { client_absent: true } : {}), ...(manquants.length ? { points_restants: manquants } : {}) }, solde: solde || null,
      };
      // Base pas encore à jour (colonnes contrôles / solde) : le rapport part quand même, contrôles repris dans le texte
      let ins = await supabase.from('comptes_rendus').insert(ligneCr).select('id').single();
      if (ins.error && /checklist|solde/i.test(ins.error.message)) {
        const { checklist, solde: sl, ...reste } = ligneCr;
        const txt = [checklist && `Contrôles : ${controles.filter(([k]) => checklist[k]).map(([, l]) => l).join(' ; ')}`, sl && `Solde : ${NOM_SOLDE[sl]}`].filter(Boolean).join('\n');
        ins = await supabase.from('comptes_rendus').insert({ ...reste, reserves: [reste.reserves, txt].filter(Boolean).join('\n') || null }).select('id').single();
      }
      if (ins.error) throw new Error(ins.error.message);
      const cr = ins.data;
      for (const p of photos) await televerser(p, { entite: 'compte_rendu', id: cr.id, dossier: 'photos_apres', auteur: profil.id });
      if (signature) {
        const chemin = await televerser(signature, { entite: 'compte_rendu', id: cr.id, dossier: 'signature', auteur: profil.id });
        await q(supabase.from('comptes_rendus').update({ signature_client: chemin }).eq('id', cr.id));
      }
      if (nc && idChantier) {
        const n = await q(supabase.from('non_conformites').insert({ chantier_id: idChantier, type: ncF.type, produit: ncF.produit.trim() || null, description: ncF.description.trim(), bloquant: true, declare_par: profil.id }).select('id, numero').single());
        for (const p of photos) await televerser(p, { entite: 'non_conformite', id: n.id, dossier: 'photos', auteur: profil.id });
        toast(`Rapport envoyé et non-conformité ${n.numero} déclarée : le client est classé non conforme, le bureau est prévenu`);
      } else
      toast(f.termine ? 'Rapport envoyé : le bureau est prévenu, le chantier passe à « Pose effectuée »' : 'Rapport envoyé au bureau');
      signalerMaj(); onFini?.();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Rapport : ce qui a été fait *" large><textarea id="cr-travaux" rows={4} value={f.travaux_realises} onChange={set('travaux_realises')} placeholder="Ex. : dépose de 3 fenêtres bois, pose de 3 fenêtres PVC, finitions intérieures faites" required /></Champ>
      <div className="champ champ-large">
        <span className="champ-label">Photos du chantier fini</span>
        <BoutonsPhotos grand nombre={photos.length} onFichiers={(f) => setPhotos((p) => [...p, ...f])} />
      </div>
      {!estSav && idChantier && (
        <div className={`champ champ-large nc-cr ${nc ? 'actif' : ''}`}>
          <label className="champ-case"><input type="checkbox" id="cr-nc" checked={nc} onChange={(e) => { setNc(e.target.checked); if (e.target.checked) setF((x) => ({ ...x, termine: false })); }} /> <span><strong>Non-conformité</strong> : pièce défectueuse ou problème fournisseur, le chantier ne peut pas être terminé</span></label>
          {nc && <>
            <div className="puces-choix" style={{ margin: '8px 0' }}>{Object.entries(TYPES_NC).map(([k, l]) => <button type="button" key={k} className={ncF.type === k ? 'choisi' : ''} onClick={() => setNcF({ ...ncF, type: k })}>{l}</button>)}</div>
            <input id="cr-nc-prod" placeholder="Produit concerné (ex. : fenêtre cuisine)" value={ncF.produit} onChange={(e) => setNcF({ ...ncF, produit: e.target.value })} style={{ marginBottom: 6 }} />
            <textarea id="cr-nc-desc" rows={2} placeholder="Ce qui ne va pas * (les photos ci-dessus sont jointes)" value={ncF.description} onChange={(e) => setNcF({ ...ncF, description: e.target.value })} />
          </>}
        </div>
      )}
      <label className="champ champ-large champ-case"><input type="checkbox" id="cr-termine" checked={f.termine} disabled={nc} onChange={set('termine')} /> <span><strong>{estSav ? 'Intervention terminée' : 'Chantier terminé'}</strong>{nc && <em className="discret"> — impossible tant que la non-conformité n’est pas réglée</em>}</span></label>
      {f.termine && (
        <div className="champ champ-large controles-fin">
          <span className="champ-label">Avant de partir, tout est fait ?</span>
          {controles.map(([k, l]) => (
            <label key={k} className={`controle ${etat[k] ? 'ok' : ''}`}>
              <input type="checkbox" checked={!!etat[k]} disabled={(k === 'photos' && photos.length > 0) || (k === 'pv' && !!signature)} onChange={(e) => setCoches({ ...coches, [k]: e.target.checked })} />
              <span>{l}{k === 'pv' && !signature && !clientAbsent && <button type="button" className="lien" onClick={(e) => { e.preventDefault(); setSigner(true); }}> — faire signer maintenant</button>}{k === 'pv' && signature && <em className="discret"> (signé sur ce rapport)</em>}</span>
            </label>
          ))}
          {controles.some(([k]) => k === 'pv') && !signature && (
            <label className={`controle controle-absent ${clientAbsent ? 'ok' : ''}`}>
              <input type="checkbox" checked={clientAbsent} onChange={(e) => { setClientAbsent(e.target.checked); if (e.target.checked) setCoches({ ...coches, pv: false }); }} />
              <span><strong>Client absent</strong> : je valide {estSav ? 'l’intervention' : 'le chantier'} avec les photos, le bureau fera signer la fin {estSav ? 'd’intervention' : 'de chantier'}{clientAbsent && !photos.length && <em className="manque"> — ajoutez au moins une photo ci-dessus</em>}</span>
            </label>
          )}
          {!estSav && (
            <div className="controle-solde">
              <span className="champ-label" style={{ marginTop: 8 }}>Solde du chantier</span>
              {SOLDES.map(([k, l]) => <label key={k} className={`controle ${solde === k ? 'ok' : ''}`}><input type="radio" name="cr-solde" checked={solde === k} onChange={() => setSolde(k)} /> <span>{l}</span></label>)}
            </div>
          )}
        </div>
      )}
      {signer && (
        <Modal titre="Signature du client" onClose={() => setSigner(false)}>
          <p className="discret" style={{ marginTop: 0 }}>Le client confirme la fin {estSav ? 'de l’intervention' : 'du chantier'} et le bon fonctionnement.</p>
          <PadSignature libelle="Valider la signature" onValider={(fichier) => { setSignature(fichier); setSigner(false); }} />
        </Modal>
      )}
      {!f.termine && <Champ label="Ce qu’il reste à faire" large><textarea id="cr-reste" rows={2} value={f.reste_a_faire} onChange={set('reste_a_faire')} /></Champ>}
      <Champ label="Réserves ou problème" large><input id="cr-res" value={f.reserves} onChange={set('reserves')} placeholder="Aucune" /></Champ>
      <Champ label="Temps passé sur place (heures)"><input id="cr-h" inputMode="decimal" value={f.heures} onChange={set('heures')} placeholder="Ex. : 6,5" /></Champ>
      <Champ label="Matériel manquant" aide="Prévient le bureau automatiquement."><input id="cr-manq" value={f.materiel_manquant} onChange={set('materiel_manquant')} /></Champ>
      {manquants.length > 0 && <div className="metre-manquants champ-large" role="status"><b>Pas encore fait :</b> {manquants.join(' · ')}. <span className="discret">Vous pouvez quand même envoyer le rapport : le bureau sera prévenu.</span></div>}
      <div className="actions-bas"><Bouton type="submit" chargement={envoi} icone={ClipboardCheck}>Envoyer le rapport</Bouton></div>
    </form>
  );
}

/** Nom du client du rapport (plus parlant que le n° de dossier) */
const nomClientCr = (c) => {
  const nom = (x) => [x?.prenom, x?.nom].filter(Boolean).join(' ');
  return nom(c.chantiers?.clients) || c.sav?.client_nom || nom(c.evenements?.clients) || c.chantiers?.intitule || c.evenements?.titre || '—';
};

export default function ComptesRendus() {
  const toast = useToast();
  const { parId, estGestion, parAgence, profil } = useAuth();
  const [vue, setVue] = useState(estGestion ? 'soumis' : 'tous');
  const [fiche, setFiche] = useState(null);
  const { data, erreur, chargement, recharger } = useDonnees(() => q(supabase.from('comptes_rendus').select('*, chantiers(id, numero, intitule, clients(nom, prenom)), sav(id, numero, client_nom), evenements(titre, clients(nom, prenom))').order('created_at', { ascending: false }).limit(1000)), []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  const liste = parAgence(data || []);
  const groupes = { soumis: liste.filter((c) => c.statut === 'soumis'), a_corriger: liste.filter((c) => c.statut === 'a_corriger'), valide: liste.filter((c) => c.statut === 'valide'), tous: liste };
  const decider = async (cr, statut, commentaire) => {
    try { await q(supabase.from('comptes_rendus').update({ statut, valide_par: profil.id, valide_le: new Date().toISOString(), commentaire_validation: commentaire || null }).eq('id', cr.id)); toast(statut === 'valide' ? 'Compte rendu validé' : 'Renvoyé pour correction'); setFiche(null); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  return (
    <div>
      <EnTete titre="Rapports de chantier" sousTitre="Écrits par les poseurs en fin de chantier, avec photos. Ils apparaissent aussi dans chaque dossier." />
      <Onglets valeur={vue} onChange={setVue} options={[['soumis', 'À valider', groupes.soumis.length], ['a_corriger', 'À corriger', groupes.a_corriger.length], ['valide', 'Validés', groupes.valide.length], ['tous', 'Tous', groupes.tous.length]]} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : groupes[vue].length === 0 ? <div className="carte"><Vide icone={ClipboardCheck} titre="Aucun compte rendu" texte="Les poseurs rédigent leur compte rendu depuis « Ma journée » ou depuis l’intervention dans le planning." /></div> : (
        <div className="table-zone">
          <table>
            <thead><tr><th>Date</th><th>Intervenant</th><th>Client</th><th>Travaux</th><th>Terminé</th><th>Satisfaction</th><th>Statut</th></tr></thead>
            <tbody>{groupes[vue].map((c) => (
              <tr key={c.id} className="cliquable" onClick={() => setFiche(c)}>
                <td>{dateFr(c.date_intervention)}</td><td>{nomComplet(parId[c.auteur_id])}</td>
                <td title={c.chantiers?.numero || c.sav?.numero || ''}>{nomClientCr(c)}</td>
                <td style={{ maxWidth: 320, whiteSpace: 'normal' }}>{c.travaux_realises.slice(0, 100)}{c.materiel_manquant && <div><Badge ton="orange">Matériel manquant</Badge></div>}</td>
                <td>{c.termine ? 'Oui' : <Badge ton="orange">Non</Badge>}</td>
                <td>{c.satisfaction_client ? '★'.repeat(c.satisfaction_client) : '—'}</td>
                <td><Badge ton={STATUT_CR[c.statut][1]}>{STATUT_CR[c.statut][0]}</Badge></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {fiche && <FicheCR cr={fiche} parId={parId} peutValider={estGestion} onClose={() => setFiche(null)} onDecider={decider} />}
    </div>
  );
}

export function FicheCR({ cr, parId, peutValider, onClose, onDecider }) {
  const [com, setCom] = useState('');
  return (
    <Modal titre={`Compte rendu du ${dateFr(cr.date_intervention)}`} onClose={onClose} large>
      <div className="pile">
        <div className="ligne-meta"><Badge ton={STATUT_CR[cr.statut][1]}>{STATUT_CR[cr.statut][0]}</Badge><span>par {nomComplet(parId[cr.auteur_id])} · envoyé le {dateHeureFr(cr.created_at)}</span></div>
        <dl className="infos">
          {cr.chantiers && <><dt>Chantier</dt><dd><Link to={`/chantiers/${cr.chantiers.id}`}>{nomClientCr(cr)} — {cr.chantiers.intitule} <span className="discret">({cr.chantiers.numero})</span></Link></dd></>}
          {cr.sav && <><dt>SAV</dt><dd><Link to={`/sav/${cr.sav.id}`}>{cr.sav.numero}</Link></dd></>}
          <dt>Travaux réalisés</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{cr.travaux_realises}</dd>
          <dt>Terminé</dt><dd>{cr.termine ? 'Oui' : `Non — reste : ${cr.reste_a_faire || '—'}`}</dd>
          {cr.checklist?.client_absent && <><dt>Signature</dt><dd><Badge ton="orange">Client absent : fin de chantier à faire signer</Badge></dd></>}
          {cr.checklist?.points_restants?.length > 0 && <><dt>Reste à faire</dt><dd style={{ color: 'var(--orange)' }}>{cr.checklist.points_restants.join(' · ')}</dd></>}
          {cr.checklist && <><dt>Contrôles</dt><dd>{[...CONTROLES_FIN, ...CONTROLES_SAV].filter(([k], i, t) => k in cr.checklist && k !== 'points_restants' && !(k === 'pv' && cr.checklist.client_absent) && t.findIndex(([x]) => x === k) === i).map(([k, l]) => <div key={k}>{cr.checklist[k] ? '✓' : '✗'} {l}</div>)}</dd></>}
          {cr.solde && <><dt>Solde</dt><dd>{cr.solde === 'non_recupere' ? <Badge ton="orange">{NOM_SOLDE[cr.solde]}</Badge> : NOM_SOLDE[cr.solde]}</dd></>}
          {cr.heures && <><dt>Heures</dt><dd>{cr.heures} h</dd></>}
          {cr.materiel_utilise && <><dt>Matériel utilisé</dt><dd>{cr.materiel_utilise}</dd></>}
          {cr.materiel_manquant && <><dt>Matériel manquant</dt><dd>{cr.materiel_manquant} <span className="discret">(tâche créée)</span></dd></>}
          {cr.reserves && <><dt>Réserves</dt><dd>{cr.reserves}</dd></>}
          {cr.remarques_client && <><dt>Remarques client</dt><dd>{cr.remarques_client}</dd></>}
          {cr.satisfaction_client && <><dt>Satisfaction</dt><dd>{'★'.repeat(cr.satisfaction_client)}{'☆'.repeat(5 - cr.satisfaction_client)}</dd></>}
          {cr.commentaire_validation && <><dt>Commentaire</dt><dd>{cr.commentaire_validation}</dd></>}
        </dl>
        {cr.signature_client && <div><h3 style={{ marginBottom: 6 }}>Signature du client</h3><ImageStockee chemin={cr.signature_client} alt="Signature" /></div>}
        <div><h3 style={{ marginBottom: 6 }}>Photos</h3><PiecesJointes entite="compte_rendu" id={cr.id} dossiers={['photos_apres']} dossierDefaut="photos_apres" compact /></div>
        {peutValider && cr.statut !== 'valide' && (
          <div className="pile">
            <Champ label="Commentaire (facultatif)"><input id="crv-com" value={com} onChange={(e) => setCom(e.target.value)} /></Champ>
            <div className="page-actions"><Bouton className="btn-valider" icone={Check} onClick={() => onDecider(cr, 'valide', com)}>Valider</Bouton><Bouton variante="secondaire" icone={RotateCcw} onClick={() => onDecider(cr, 'a_corriger', com)}>À corriger</Bouton></div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Rapports de fin de chantier des poseurs, affichés dans le dossier (texte et photos) */
export function RapportsChantier({ chantierId }) {
  const { parId } = useAuth();
  const { data, recharger } = useDonnees(() => q(supabase.from('comptes_rendus').select('*').eq('chantier_id', chantierId).order('created_at', { ascending: false })), [chantierId]);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  if (!data?.length) return null;
  return (
    <div className="carte">
      <div className="carte-tete"><h2>Rapports de chantier</h2><span className="discret">{data.length} rapport{data.length > 1 ? 's' : ''}</span></div>
      <div className="pile">
        {data.map((cr) => (
          <div key={cr.id} className="pile" style={{ gap: 6, borderTop: '1px solid var(--ligne)', paddingTop: 10 }}>
            <div className="ligne-meta"><strong>{nomComplet(parId[cr.auteur_id])}</strong><span>{dateHeureFr(cr.created_at)}</span>{cr.termine ? <Badge ton="vert">Chantier terminé</Badge> : <Badge ton="orange">Pas terminé</Badge>}{cr.heures && <span>{cr.heures} h sur place</span>}</div>
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{cr.travaux_realises}</p>
            {!cr.termine && cr.reste_a_faire && <p style={{ margin: 0 }}><strong>Reste à faire :</strong> {cr.reste_a_faire}</p>}
            {cr.reserves && <p style={{ margin: 0 }}><strong>Réserves :</strong> {cr.reserves}</p>}
            {cr.materiel_manquant && <p style={{ margin: 0 }}><strong>Matériel manquant :</strong> {cr.materiel_manquant}</p>}
            <PiecesJointes entite="compte_rendu" id={cr.id} dossiers={['photos_apres']} dossierDefaut="photos_apres" compact />
          </div>
        ))}
      </div>
    </div>
  );
}
