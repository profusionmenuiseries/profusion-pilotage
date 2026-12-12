import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileSpreadsheet, FileText, UploadCloud, CheckCircle2, History, Info } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { euro, dateFr } from '../lib/format.js';
import { ETAPE_LABEL, FAMILLES } from '../lib/constantes.js';
import {
  CHAMPS, detecterColonnes, lignesVersDevis, analyserTextePdf, analyserClientPdf, contactDevis, familleDepuisTexte, etapeApresImport, cleTel, cleNom,
} from '../lib/importDevis.js';
import { EnTete, Onglets, Bouton, Badge, Champ, Vide, useToast, Chargement } from '../components/ui.jsx';
import { televerser } from '../components/Partages.jsx';
import { textePdf } from '../lib/lirePdf.js';

const SOURCE = 'prodevis';

export default function ImportDevis() {
  const [onglet, setOnglet] = useState('pdf');
  const [historique, setHistorique] = useState([]);
  const chargerHisto = () => supabase.from('imports').select('*').order('created_at', { ascending: false }).limit(10).then(({ data }) => setHistorique(data || []));
  useEffect(() => { chargerHisto(); }, []);
  return (
    <>
      <EnTete titre="Import ProDevis" sousTitre="Récupérez vos devis ELCIA ProDevis sans ressaisie : liste Excel/CSV ou PDF de devis." />
      <div className="bandeau bandeau-info" style={{ marginBottom: 16 }}>
        <Info size={18} />
        <span>
          Déposez un ou plusieurs PDF de devis ProDevis signés, même « imprimés » en image : chaque devis bien lu devient un dossier, avec son client et ses montants, sans rien ressaisir. Seuls les devis incomplets vous sont présentés pour vérification.
          Un devis déjà importé (même numéro) est mis à jour, jamais dupliqué, et un chantier n’est jamais ramené à une étape antérieure.
        </span>
      </div>
      <Onglets valeur={onglet} onChange={setOnglet} options={[['pdf', 'Devis PDF'], ['tableau', 'Liste de devis (Excel / CSV)']]} />
      {onglet === 'tableau' ? <ImportTableau onFini={chargerHisto} /> : <ImportPdf onFini={chargerHisto} />}
      <section className="carte" style={{ marginTop: 20 }}>
        <div className="carte-tete"><h2><History size={16} /> Derniers imports</h2></div>
        {historique.length === 0 ? <p className="muted">Aucun import pour l’instant.</p> : (
          <div className="table-zone"><table>
            <thead><tr><th>Date</th><th>Fichier</th><th>Créés</th><th>Mis à jour</th><th>Ignorés</th></tr></thead>
            <tbody>{historique.map((h) => (
              <tr key={h.id}><td>{dateFr(h.created_at)}</td><td>{h.fichier}</td><td>{h.crees}</td><td>{h.mis_a_jour}</td><td>{h.ignores}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function ZoneDepot({ accept, onFichier, onFichiers, multiple = false, texte, icone: Icone }) {
  const recevoir = (liste) => { const fs = [...(liste || [])]; if (!fs.length) return; if (onFichiers) onFichiers(multiple ? fs : fs.slice(0, 1)); else onFichier(fs[0]); };
  const input = useRef();
  const [survol, setSurvol] = useState(false);
  return (
    <div
      className={`zone-depot ${survol ? 'survol' : ''}`}
      onClick={() => input.current.click()}
      onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
      onDragLeave={() => setSurvol(false)}
      onDrop={(e) => { e.preventDefault(); setSurvol(false); recevoir(e.dataTransfer.files); }}
      role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && input.current.click()}
    >
      <Icone size={34} />
      <strong>{texte}</strong>
      <span className="muted">{multiple ? 'Glissez-déposez les fichiers (plusieurs à la fois si vous voulez) ou cliquez pour les choisir' : 'Glissez-déposez le fichier ou cliquez pour le choisir'}</span>
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { recevoir(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

/* ============ Liste de devis Excel / CSV ============ */
function ImportTableau({ onFini }) {
  const { profil, equipe, agences, multiAgences, agenceActive } = useAuth();
  const toast = useToast();
  const [fichier, setFichier] = useState(null);
  const [lignes, setLignes] = useState(null);
  const [col, setCol] = useState(null);
  const [existants, setExistants] = useState({});
  const [agence, setAgence] = useState(agenceActive || profil.agence_id || '');
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null);

  const lire = async (f) => {
    setResultat(null);
    try {
      const XLSX = await import('xlsx');
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false, codepage: 65001 });
      const feuille = wb.Sheets[wb.SheetNames[0]];
      const l = XLSX.utils.sheet_to_json(feuille, { header: 1, raw: true, defval: null }).filter((x) => x.some((c) => c !== null && c !== ''));
      if (l.length < 2) throw new Error('Le fichier ne contient pas de lignes exploitables.');
      setFichier(f); setLignes(l); setCol(detecterColonnes(l));
      const { data } = await supabase.from('chantiers').select('id, numero, ref_externe, etape').eq('source_externe', SOURCE).not('ref_externe', 'is', null);
      setExistants(Object.fromEntries((data || []).map((c) => [c.ref_externe, c])));
    } catch (e) { toast('Lecture impossible : ' + e.message, 'erreur'); }
  };

  const devis = useMemo(() => (lignes && col ? lignesVersDevis(lignes, col) : []), [lignes, col]);
  const changerCol = (cle, v) => setCol((c) => {
    const map = { ...c.map };
    if (v === '') delete map[cle]; else map[cle] = Number(v);
    return { ...c, map };
  });

  const commercialId = (nom) => {
    if (!nom) return profil.role === 'commercial' ? profil.id : null;
    const n = cleNom(nom);
    const u = equipe.find((p) => [cleNom(p.prenom, p.nom), cleNom(p.nom, p.prenom), cleNom(p.prenom)].includes(n) || cleNom(p.prenom, p.nom).startsWith(n));
    return u?.id || null;
  };

  const importer = async () => {
    setEnvoi(true);
    const bilan = { crees: 0, mis_a_jour: 0, ignores: 0, erreurs: [] };
    try {
      const clients = await q(supabase.from('clients').select('id, nom, prenom, email, telephone'));
      const parMail = new Map(), parTel = new Map(), parNom = new Map();
      const indexer = (c) => {
        if (c.email) parMail.set(c.email.toLowerCase(), c.id);
        if (c.telephone) parTel.set(cleTel(c.telephone), c.id);
        parNom.set(cleNom(c.nom, c.prenom), c.id);
      };
      clients.forEach(indexer);
      for (const d of devis) {
        try {
          const ex = d.ref ? existants[d.ref] : null;
          if (ex) {
            const etape = etapeApresImport(ex.etape, d.etape);
            const maj = { ...(d.ht ? { prix_vente_ht: d.ht } : {}), taux_tva: d.tva, etape };
            if (etape === 'devis_signe' && ex.etape !== 'devis_signe') maj.date_signature = d.date || new Date().toISOString().slice(0, 10);
            await q(supabase.from('chantiers').update(maj).eq('id', ex.id));
            bilan.mis_a_jour++;
            continue;
          }
          let clientId = (d.email && parMail.get(d.email.toLowerCase())) || (d.telephone && parTel.get(cleTel(d.telephone))) || parNom.get(cleNom(d.nom, d.prenom));
          if (!clientId) {
            const c = await q(supabase.from('clients').insert({
              type: 'particulier', civilite: d.civilite, nom: d.nom, prenom: d.prenom, email: d.email, telephone: d.telephone, adresse: d.adresse,
              code_postal: d.code_postal, ville: d.ville, origine: 'ProDevis', created_by: profil.id,
            }).select('id, nom, prenom, email, telephone').single());
            indexer(c); clientId = c.id;
          }
          const signe = d.etape === 'devis_signe';
          const ch = await q(supabase.from('chantiers').insert({
            client_id: clientId, intitule: d.intitule || `Devis ${d.ref || ''}`.trim(), famille_produit: familleDepuisTexte(d.intitule),
            adresse: d.adresse, code_postal: d.code_postal, ville: d.ville, etape: d.etape, date_devis: d.date,
            date_signature: signe ? d.date : null, prix_vente_ht: d.ht || 0, taux_tva: d.tva, achats_ht: d.achat || 0,
            commercial_id: commercialId(d.commercial), source_externe: SOURCE, ref_externe: d.ref, created_by: profil.id,
            ...(agence ? { agence_id: agence } : {}),
          }).select('id, numero, ref_externe, etape').single());
          if (d.ref) existants[d.ref] = ch;
          if (d.ht) await supabase.from('devis_client').insert({ chantier_id: ch.id, numero: d.ref, libelle: d.intitule, montant_ht: d.ht, taux_tva: d.tva, source: SOURCE, statut: d.etape === 'devis_signe' ? 'signe' : d.etape === 'perdu' ? 'refuse' : 'envoye' });
          bilan.crees++;
        } catch (e) { bilan.ignores++; bilan.erreurs.push(`${d.ref || d.nom} : ${e.message}`); }
      }
      bilan.ignores += Math.max(0, lignes.length - col.iEntete - 1 - devis.length);
      await supabase.from('imports').insert({ source: SOURCE, fichier: fichier.name, crees: bilan.crees, mis_a_jour: bilan.mis_a_jour, ignores: bilan.ignores });
      setResultat(bilan);
      toast(`${bilan.crees} devis créés, ${bilan.mis_a_jour} mis à jour`);
      onFini?.();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };

  if (resultat) {
    return (
      <section className="carte">
        <div className="carte-tete"><h2><CheckCircle2 size={18} /> Import terminé</h2></div>
        <p><strong>{resultat.crees}</strong> chantier(s) créé(s), <strong>{resultat.mis_a_jour}</strong> mis à jour, <strong>{resultat.ignores}</strong> ligne(s) ignorée(s).</p>
        {resultat.erreurs.length > 0 && <ul className="muted">{resultat.erreurs.slice(0, 10).map((e) => <li key={e}>{e}</li>)}</ul>}
        <div className="actions-bas">
          <Bouton variante="secondaire" onClick={() => { setResultat(null); setLignes(null); setFichier(null); }}>Importer un autre fichier</Bouton>
          <Link className="btn btn-primaire" to="/chantiers"><span>Voir les chantiers</span></Link>
        </div>
      </section>
    );
  }

  if (!lignes) return <ZoneDepot accept=".xlsx,.xls,.csv,.ods" onFichier={lire} texte="Déposez l’export de vos devis (Excel ou CSV)" icone={FileSpreadsheet} />;

  const nbNouveaux = devis.filter((d) => !(d.ref && existants[d.ref])).length;
  const total = devis.reduce((s, d) => s + (d.ht || 0), 0);
  return (
    <>
      <section className="carte">
        <div className="carte-tete"><h2><FileSpreadsheet size={18} /> {fichier.name}</h2></div>
        <p className="muted">Vérifiez la correspondance des colonnes. Les champs obligatoires sont le nom du client et le montant HT ou le numéro de devis.</p>
        <div className="formulaire">
          {CHAMPS.map(([cle, label]) => (
            <Champ key={cle} label={label}>
              <select id={`col-${cle}`} value={col.map[cle] ?? ''} onChange={(e) => changerCol(cle, e.target.value)}>
                <option value="">— Ne pas importer —</option>
                {col.entetes.map((h, i) => <option key={i} value={i}>{h || `Colonne ${i + 1}`}</option>)}
              </select>
            </Champ>
          ))}
          {multiAgences && (
            <Champ label="Agence des nouveaux chantiers">
              <select id="imp-agence" value={agence} onChange={(e) => setAgence(e.target.value)}>
                <option value="">— Agence par défaut —</option>
                {agences.map((a) => <option key={a.id} value={a.id}>{a.nom}</option>)}
              </select>
            </Champ>
          )}
        </div>
      </section>
      <section className="carte" style={{ marginTop: 16 }}>
        <div className="carte-tete"><h2>Aperçu — {devis.length} devis, {euro(total)} HT</h2></div>
        {devis.length === 0 ? <Vide icone={FileSpreadsheet} titre="Aucun devis reconnu" texte="Indiquez au moins la colonne du nom du client et celle du montant HT." /> : (
          <div className="table-zone">
            <table>
              <thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Objet</th><th>Famille</th><th className="num">HT</th><th>TVA</th><th>Étape</th><th>Action</th></tr></thead>
              <tbody>{devis.slice(0, 200).map((d, i) => {
                const ex = d.ref && existants[d.ref];
                return (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{d.ref || '—'}</td><td>{d.date ? dateFr(d.date) : '—'}</td>
                    <td>{[d.nom, d.prenom].filter(Boolean).join(' ')}{d.ville ? <span className="muted"> · {d.ville}</span> : null}</td>
                    <td>{d.intitule || '—'}</td><td>{FAMILLES[familleDepuisTexte(d.intitule)]}</td>
                    <td className="num">{d.ht ? euro(d.ht) : '—'}</td><td style={{ whiteSpace: 'nowrap' }}>{d.tva} %</td>
                    <td>{ETAPE_LABEL[ex ? etapeApresImport(ex.etape, d.etape) : d.etape]}</td>
                    <td>{ex ? <Badge ton="info">Mise à jour {ex.numero}</Badge> : <Badge ton="vert">Nouveau</Badge>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        <div className="actions-bas">
          <Bouton variante="secondaire" onClick={() => { setLignes(null); setFichier(null); }}>Changer de fichier</Bouton>
          <Bouton icone={UploadCloud} chargement={envoi} disabled={!devis.length} onClick={importer}>
            Importer {nbNouveaux} nouveau(x) et mettre à jour {devis.length - nbNouveaux}
          </Bouton>
        </div>
      </section>
    </>
  );
}

/* ============ Devis PDF ============ */
const CHAMPS_CLIENT = [['civilite', 'Civilité'], ['nom', 'Nom *'], ['prenom', 'Prénom'], ['societe', 'Société'], ['telephone', 'Téléphone'], ['email', 'E-mail'], ['adresse', 'Adresse'], ['code_postal', 'Code postal'], ['ville', 'Ville']];

function ImportPdf({ onFini }) {
  const { profil, equipe, agenceActive } = useAuth();
  const toast = useToast();
  const [fichier, setFichier] = useState(null);
  const [infos, setInfos] = useState(null);
  const [client, setClient] = useState(null);
  const [objet, setObjet] = useState('');
  const [clientExistant, setClientExistant] = useState(null);
  const [chantiers, setChantiers] = useState([]);
  const [chantierId, setChantierId] = useState('');
  const [mode, setMode] = useState('nouveau');
  const [majPrix, setMajPrix] = useState(true);
  const [partage, setPartage] = useState(true);
  const signe = true; // l'appli ne suit que les clients signés
  const [lecture, setLecture] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [fini, setFini] = useState(null);

  useEffect(() => {
    supabase.from('chantiers').select('id, numero, intitule, ref_externe, clients(nom, prenom)').order('numero', { ascending: false }).limit(500)
      .then(({ data }) => setChantiers(data || []));
  }, [fini]);

  const reinit = () => { setFichier(null); setInfos(null); setClient(null); setClientExistant(null); setChantierId(''); setObjet(''); };
  const [lot, setLot] = useState([]); // résultats du dernier dépôt : créé, déjà connu, à compléter
  const [auto, setAuto] = useState(true);

  /** Lit et analyse un devis, sans rien enregistrer */
  const analyser = async (f) => {
    let t = '';
    let erreur = null;
    try { t = await textePdf(f, setLecture); } catch (e) {
      const msg = String(e?.message || e);
      if (/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(msg)) throw new Error('MISE_A_JOUR');
      erreur = /password/i.test(msg) ? 'PDF protégé par un mot de passe' : /invalid pdf|structure/i.test(msg) ? 'fichier PDF invalide' : msg;
      supabase.from('imports').insert({ source: SOURCE, fichier: `${f.name} — lecture impossible : ${msg}`.slice(0, 300), crees: 0, mis_a_jour: 0, ignores: 1 }).then(() => {});
    }
    let r = { ref: null, ht: null, ttc: null, date: null };
    let c = {};
    try {
      r = analyserTextePdf(t);
      // Commercial du dossier : le « Votre contact » du devis, retrouvé dans l'équipe
      r.commercialId = contactDevis(t, (equipe || []).filter((u) => u.actif !== false))?.id || null;
      c = analyserClientPdf(t, { exclure: (equipe || []).flatMap((u) => [u.email, u.telephone]) });
      r.code_client = c.code_client || null;
    } catch (e) { console.error('Analyse du devis', e); }
    let ex = null;
    try {
      const { data } = await supabase.from('clients').select('id, nom, prenom, email, telephone, ville, code_externe');
      // Rapprochement : code client ProDevis d'abord, puis e-mail, téléphone, nom
      ex = (data || []).find((x) => c.code_client && x.code_externe === c.code_client) || (data || []).find((x) => (c.email && x.email && x.email.toLowerCase() === c.email.toLowerCase())
        || (c.telephone && x.telephone && cleTel(x.telephone) === cleTel(c.telephone))
        || (c.nom && cleNom(x.nom, x.prenom) === cleNom(c.nom, c.prenom))) || null;
    } catch { /* recherche facultative */ }
    const { data: dejaCh } = r.ref ? await supabase.from('chantiers').select('id, numero').eq('ref_externe', r.ref).limit(1) : { data: [] };
    return { f, t, r, c, ex, erreur, deja: dejaCh?.[0] || null };
  };

  /** Ouvre la fiche de vérification pour un devis analysé */
  const ouvrirFiche = (a) => {
    setFichier(a.f); setInfos(a.r); setObjet(a.c.objet || ''); setClient(Object.fromEntries(CHAMPS_CLIENT.map(([k]) => [k, a.c[k] || ''])));
    setClientExistant(a.ex); setChantierId(a.deja?.id || ''); setMode(a.deja ? 'existant' : 'nouveau');
    setTimeout(() => document.getElementById('import-pdf-fiche')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  };

  /** Enregistre client + dossier + devis joint */
  const enregistrer = async ({ f, r, cl, obj, clientId, existantId, signeDevis }) => {
    let id = existantId;
    let numero;
    if (existantId) {
      const maj = {};
      if (majPrix && r?.ht) maj.prix_vente_ht = r.ht;
      if (signeDevis) maj.etape = 'devis_signe';
      if (r?.ref) { maj.ref_externe = r.ref; maj.source_externe = SOURCE; }
      if (Object.keys(maj).length) await q(supabase.from('chantiers').update(maj).eq('id', existantId));
      if (r?.commercialId) await supabase.from('chantiers').update({ commercial_id: r.commercialId }).eq('id', existantId).is('commercial_id', null);
      if (r?.commercialId) await supabase.from('chantiers').update({ responsable_id: r.commercialId }).eq('id', existantId).is('responsable_id', null);
      numero = chantiers.find((c) => c.id === existantId)?.numero;
    } else {
      if (!cl.nom?.trim()) throw new Error('Le nom du client est obligatoire.');
      let cid = clientId;
      if (!cid) {
        const ligne = Object.fromEntries(CHAMPS_CLIENT.map(([k]) => [k, cl[k]?.trim() || null]));
        cid = (await q(supabase.from('clients').insert({ ...ligne, code_externe: r?.code_client || null, type: cl.societe ? 'professionnel' : 'particulier', origine: 'ProDevis', created_by: profil.id }).select('id').single())).id;
      }
      const intitule = (obj || '').trim() || (r?.ref ? `Devis ${r.ref}` : 'Devis ProDevis');
      const ch = await q(supabase.from('chantiers').insert({
        client_id: cid, intitule, famille_produit: familleDepuisTexte(intitule),
        adresse: cl.adresse || null, code_postal: cl.code_postal || null, ville: cl.ville || null,
        etape: signeDevis ? 'devis_signe' : 'devis', ...(signeDevis ? { date_signature: new Date().toISOString().slice(0, 10) } : {}),
        date_devis: r?.date || new Date().toISOString().slice(0, 10), prix_vente_ht: r?.ht || 0, taux_tva: tvaDepuis(r),
        commercial_id: r?.commercialId || (profil.role === 'commercial' ? profil.id : null), responsable_id: r?.commercialId || (profil.role === 'commercial' ? profil.id : null), source_externe: SOURCE, ref_externe: r?.ref || null,
        created_by: profil.id, ...(agenceActive ? { agence_id: agenceActive } : {}),
      }).select('id, numero').single());
      id = ch.id; numero = ch.numero;
    }
    // Client existant : compléter les coordonnées manquantes avec celles du devis
    try {
      const { data: ch2 } = await supabase.from('chantiers').select('client_id').eq('id', id).maybeSingle();
      if (ch2?.client_id) {
        const { data: x } = await supabase.from('clients').select('telephone, email, code_externe').eq('id', ch2.client_id).maybeSingle();
        const complement = {};
        if (x && !x.telephone && cl?.telephone) complement.telephone = cl.telephone.trim();
        if (x && !x.email && cl?.email) complement.email = cl.email.trim();
        if (x && !x.code_externe && r?.code_client) complement.code_externe = r.code_client;
        if (Object.keys(complement).length) await supabase.from('clients').update(complement).eq('id', ch2.client_id);
      }
    } catch { /* complément facultatif */ }
    // PDF joint au dossier, et proposé dans l'espace client
    const chemin = await televerser(f, { entite: 'chantier', id, dossier: 'devis', auteur: profil.id });
    const { data: pj } = await supabase.from('pieces_jointes').select('id').eq('chemin', chemin).maybeSingle();
    if (partage && pj) await supabase.from('pieces_jointes').update({ partage_client: true }).eq('id', pj.id);
    // Le devis est toujours rangé dans « Devis proposés au client », avec son PDF et ses montants (à compléter si illisibles)
    const ligneDevis = { chantier_id: id, numero: r?.ref || null, libelle: obj || null, montant_ht: r?.ht || 0, taux_tva: tvaDepuis(r), piece_jointe_id: pj?.id || null, source: SOURCE, statut: signeDevis ? 'signe' : 'envoye', ...(signeDevis ? { signe_le: new Date().toISOString() } : {}) };
    const { data: dejaDevis } = r?.ref ? await supabase.from('devis_client').select('id').eq('chantier_id', id).eq('numero', r.ref).maybeSingle() : { data: null };
    if (dejaDevis) await supabase.from('devis_client').update({ montant_ht: ligneDevis.montant_ht, taux_tva: ligneDevis.taux_tva, piece_jointe_id: ligneDevis.piece_jointe_id }).eq('id', dejaDevis.id);
    else await supabase.from('devis_client').insert(ligneDevis);
    await supabase.from('imports').insert({ source: SOURCE, fichier: f.name, crees: existantId ? 0 : 1, mis_a_jour: existantId ? 1 : 0, ignores: 0 });
    return { id, numero };
  };

  /** Dépôt d'un ou plusieurs devis : ceux qui sont bien lus deviennent des dossiers sans aucune saisie */
  const deposer = async (fichiers) => {
    setFini(null); setLot([]);
    const resultats = [];
    try {
      for (const [i, f] of fichiers.entries()) {
        setLecture(fichiers.length > 1 ? `Devis ${i + 1} sur ${fichiers.length} : ${f.name}…` : 'Lecture du devis…');
        const a = await analyser(f);
        const complet = !a.erreur && a.c.nom && a.r.ht;
        if (a.deja) { resultats.push({ ...a, statut: 'deja' }); continue; }
        if (auto && complet) {
          try {
            const res = await enregistrer({ f, r: a.r, cl: a.c, obj: a.c.objet, clientId: a.ex?.id, signeDevis: signe });
            resultats.push({ ...a, statut: 'cree', res });
          } catch (e) { resultats.push({ ...a, statut: 'a_completer', motif: e.message }); }
        } else resultats.push({ ...a, statut: 'a_completer', motif: a.erreur || (!a.c.nom ? 'nom du client non trouvé' : !a.r.ht ? 'montant non trouvé' : 'à vérifier') });
      }
    } catch (e) {
      if (e.message === 'MISE_A_JOUR') {
        toast('L’application vient d’être mise à jour : la page se recharge, déposez à nouveau les devis.', 'erreur');
        setTimeout(() => window.location.reload(), 1500);
        return;
      }
      toast(e.message, 'erreur');
    }
    setLecture('');
    const crees = resultats.filter((x) => x.statut === 'cree').length;
    if (crees) { toast(`${crees} dossier${crees > 1 ? 's' : ''} créé${crees > 1 ? 's' : ''} sans ressaisie`); onFini?.(); }
    // Un seul devis à compléter : on ouvre directement sa fiche
    if (fichiers.length === 1 && resultats[0]?.statut === 'a_completer') { ouvrirFiche(resultats[0]); toast(`Devis lu, mais ${resultats[0].motif} : complétez la fiche puis validez.`, 'erreur'); }
    else setLot(resultats);
  };

  const valider = async () => {
    setEnvoi(true);
    try {
      if (mode === 'existant' && !chantierId) throw new Error('Choisissez le dossier.');
      const res = await enregistrer({ f: fichier, r: infos, cl: client, obj: objet, clientId: clientExistant?.id, existantId: mode === 'existant' ? chantierId : null, signeDevis: signe });
      setFini({ id: res.id, numero: res.numero, nouveauClient: mode === 'nouveau' && !clientExistant });
      setLot((l) => l.filter((x) => x.f !== fichier));
      toast(mode === 'nouveau' ? `Dossier ${res.numero || ''} créé` : 'Devis joint au dossier');
      reinit(); onFini?.();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };

  if (!fichier) {
    return (
      <>
        {fini && (
          <div className="bandeau bandeau-info" style={{ marginBottom: 12 }}>
            <CheckCircle2 size={18} />
            <span>{fini.nouveauClient ? 'Client créé, ' : ''}dossier {fini.numero} {fini.nouveauClient ? 'créé' : 'mis à jour'} avec le devis joint. <Link to={`/chantiers/${fini.id}`}>Ouvrir le dossier</Link></span>
          </div>
        )}
        {lecture ? <div className="carte"><Chargement texte={lecture} /></div> : (
          <>
            <div className="options-depot">
              <span className="discret">Déposez uniquement des devis <strong>signés</strong> : chacun devient un dossier à l’étape « Devis signé ».</span>
              <label className="champ-case"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} id="depot-auto" /> <span>Créer le dossier tout seul quand le devis est bien lu</span></label>
            </div>
            <ZoneDepot accept="application/pdf,.pdf" multiple onFichiers={deposer} texte="Déposez ici un ou plusieurs PDF de devis ProDevis" icone={FileText} />
          </>
        )}
        {lot.length > 0 && (
          <section className="carte" style={{ marginTop: 14 }}>
            <div className="carte-tete"><h2>Résultat du dépôt</h2><span className="discret">{lot.filter((x) => x.statut === 'cree').length} créé(s), {lot.filter((x) => x.statut === 'a_completer').length} à compléter</span></div>
            <div className="liste">
              {lot.map((x, i) => (
                <div key={i} className="ligne">
                  <div className="ligne-corps">
                    <div className="ligne-titre">{x.c.societe || [x.c.prenom, x.c.nom].filter(Boolean).join(' ') || x.f.name}</div>
                    <div className="ligne-meta"><span>{x.f.name}</span>{x.r.ref && <span>devis {x.r.ref}</span>}{x.r.ht && <span>{euro(x.r.ht)} HT</span>}{x.c.ville && <span>{x.c.ville}</span>}</div>
                  </div>
                  {x.statut === 'cree' && <><Badge ton="vert">Dossier {x.res.numero} créé</Badge><Link className="btn btn-secondaire btn-petit" to={`/chantiers/${x.res.id}`}>Ouvrir</Link></>}
                  {x.statut === 'deja' && <><Badge>Déjà dans l’appli</Badge><Link className="btn btn-secondaire btn-petit" to={`/chantiers/${x.deja.id}`}>Ouvrir</Link></>}
                  {x.statut === 'a_completer' && <><Badge ton="orange">{x.motif}</Badge><Bouton taille="petit" onClick={() => ouvrirFiche(x)}>Compléter</Bouton></>}
                </div>
              ))}
            </div>
          </section>
        )}
      </>
    );
  }

  const setC = (k) => (e) => setClient((x) => ({ ...x, [k]: e.target.value }));
  return (
    <section className="carte" id="import-pdf-fiche">
      <div className="carte-tete"><h2><FileText size={18} /> {fichier.name}</h2><span className="discret">Étape 2 sur 2 : vérifiez, puis validez en bas</span></div>
      <div className="tuiles-mini">
        <div><span className="muted">N° de devis</span><strong>{infos?.ref || 'non trouvé'}</strong></div>
        <div><span className="muted">Date</span><strong>{infos?.date ? dateFr(infos.date) : '—'}</strong></div>
        <div><span className="muted">Total HT</span><strong>{infos?.ht ? euro(infos.ht) : '—'}</strong></div>
        <div><span className="muted">Total TTC</span><strong>{infos?.ttc ? euro(infos.ttc) : '—'}</strong></div>
      </div>

      <div style={{ marginTop: 14 }}>
        <Onglets valeur={mode} onChange={setMode} options={[['nouveau', 'Nouveau client / nouveau chantier'], ['existant', 'Chantier déjà dans l’appli']]} />
      </div>

      {mode === 'nouveau' ? (
        <>
          {clientExistant ? (
            <div className="bandeau bandeau-info" style={{ margin: '10px 0' }}>
              <Info size={18} />
              <span>Ce client existe déjà : <strong>{clientExistant.nom} {clientExistant.prenom || ''}</strong>{clientExistant.ville ? ` (${clientExistant.ville})` : ''}. Le chantier lui sera rattaché, sans doublon.
                {' '}<button className="lien" onClick={() => setClientExistant(null)}>Créer quand même un nouveau client</button></span>
            </div>
          ) : (
            <p className="muted" style={{ margin: '10px 0' }}>Fiche client lue dans le devis — vérifiez et complétez si besoin, elle sera créée automatiquement.</p>
          )}
          {!clientExistant && (
            <div className="formulaire">
              {CHAMPS_CLIENT.map(([k, label]) => (
                <Champ key={k} label={label} large={k === 'adresse'}>
                  {k === 'civilite' ? (
                    <select id="pc-civilite" value={client.civilite} onChange={setC('civilite')}><option value="">—</option><option>M.</option><option>Mme</option><option>M. et Mme</option></select>
                  ) : <input id={`pc-${k}`} value={client[k]} onChange={setC(k)} />}
                </Champ>
              ))}
            </div>
          )}
          <div className="formulaire" style={{ marginTop: 8 }}>
            <Champ label="Intitulé du chantier" large aide={`Famille détectée : ${FAMILLES[familleDepuisTexte(objet)]}`}>
              <input id="pc-objet" value={objet} onChange={(e) => setObjet(e.target.value)} placeholder={infos?.ref ? `Devis ${infos.ref}` : 'Objet du devis'} />
            </Champ>
          </div>
        </>
      ) : (
        <div className="formulaire" style={{ marginTop: 10 }}>
          <Champ label="Chantier concerné" large>
            <select id="pdf-chantier" value={chantierId} onChange={(e) => setChantierId(e.target.value)}>
              <option value="">— Choisir un chantier —</option>
              {chantiers.map((c) => <option key={c.id} value={c.id}>{c.numero} · {c.clients?.nom} {c.clients?.prenom || ''} · {c.intitule}</option>)}
            </select>
          </Champ>
          {infos?.ht ? <label className="champ champ-case"><input type="checkbox" checked={majPrix} onChange={(e) => setMajPrix(e.target.checked)} /> Reporter le montant HT ({euro(infos.ht)}) sur le chantier</label> : null}
        </div>
      )}
      <label className="champ champ-case" style={{ marginTop: 8 }}><input type="checkbox" checked={partage} onChange={(e) => setPartage(e.target.checked)} /> Rendre le PDF visible dans l’espace client </label>

      <div className="actions-bas">
        <Bouton variante="secondaire" onClick={reinit}>Annuler</Bouton>
        <Bouton icone={UploadCloud} chargement={envoi} disabled={mode === 'existant' && !chantierId} onClick={valider}>
          {mode === 'existant' ? 'Joindre au dossier' : clientExistant ? 'Créer le dossier' : 'Créer le client et le dossier'}
        </Bouton>
      </div>
    </section>
  );
}

function tvaDepuis(i) {
  if (!i?.ht || !i?.ttc) return 10;
  const t = Math.round(((i.ttc / i.ht) - 1) * 1000) / 10;
  return [5.5, 10, 20].reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), 10);
}
