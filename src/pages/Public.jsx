// Pages publiques (sans connexion) : espace client et formulaire de demande de travaux
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, FileText, Send, Star, CalendarDays, Phone, Mail, Eraser, Loader2, Landmark, CreditCard, Copy } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabase.js';
import { euro, dateFr, heureFr, dateHeureFr } from '../lib/format.js';
import { FAMILLES, CATEGORIES_EVT, DOSSIERS } from '../lib/constantes.js';
import { nomEntreprise, logoEntreprise, piedEntreprise } from '../lib/marque.js';

// Agence (adhérent) concernée par une page publique : ?agence=<identifiant>
const agenceUrl = () => { const a = new URLSearchParams(window.location.search).get('agence'); return a && /^[0-9a-f-]{36}$/.test(a) ? a : undefined; };

const ETAPES_CLIENT = [
  ['Devis', [0, 1]], ['Commande validée', [2]], ['Métrage', [3]], ['Fabrication', [4, 5]], ['Pose planifiée', [6]], ['Pose', [7]], ['Réception', [8]], ['Terminé', [9, 10, 11]],
];

async function appeler(nom, corps) {
  const { data, error } = await supabase.functions.invoke(nom, { body: corps });
  if (error) {
    let m = error.message;
    try { const j = await error.context.json(); if (j?.error) m = j.error; } catch { /* */ }
    throw new Error(m);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function Cadre({ children, identite }) {
  return (
    <div className="public">
      <header className="public-tete">
        <img src={logoEntreprise(identite)} alt={nomEntreprise(identite)} />
      </header>
      <main className="public-corps">{children}</main>
      <footer className="public-pied">{piedEntreprise(identite)}</footer>
    </div>
  );
}

/* ===================== ESPACE CLIENT ===================== */
export function EspaceClient() {
  const { jeton } = useParams();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [msg, setMsg] = useState('');
  const [info, setInfo] = useState(null);
  const apercu = new URLSearchParams(window.location.search).has('apercu');
  const charger = () => appeler('espace-client', { jeton, action: 'lire', apercu }).then(setD).catch((e) => setErreur(e.message));
  const ouvrirDoc = async (doc) => {
    const w = window.open('', '_blank');
    try { const r = await appeler('espace-client', { jeton, action: 'document', id: doc.id, apercu }); if (w) w.location.href = r.url; else window.location.href = r.url; }
    catch (e) { if (w) w.close(); setInfo({ ok: false, t: e.message }); }
  };
  useEffect(() => { charger(); }, [jeton]); // eslint-disable-line
  if (erreur) return <Cadre><div className="public-carte"><h1>Lien indisponible</h1><p>{erreur}</p></div></Cadre>;
  if (!d) return <Cadre><div className="public-carte"><Loader2 className="spin" /> Chargement de votre dossier…</div></Cadre>;
  const c = d.chantier;
  const idxClient = ETAPES_CLIENT.findIndex(([, l]) => l.includes(c.etape_index));
  const envoyer = async (e) => {
    e.preventDefault();
    if (!msg.trim()) return;
    try { await appeler('espace-client', { jeton, action: 'message', texte: msg }); setMsg(''); charger(); }
    catch (err) { setInfo({ ok: false, t: err.message }); }
  };
  const ident = { raison_sociale: d.societe?.nom, logo_url: d.societe?.logo_url, adresse: d.societe?.adresse };
  return (
    <Cadre identite={ident}>
      <section className="public-hero">
        <img src="/visuels/baie-salon.jpg" alt="" />
        <div>
          <span>Votre projet · {c.numero}</span>
          <h1>Bonjour {[d.client?.civilite, d.client?.nom].filter(Boolean).join(' ')}</h1>
          <p>{c.intitule}{c.adresse ? ` — ${c.adresse}` : ''}</p>
        </div>
      </section>
      {info && <div className={`public-info ${info.ok ? 'ok' : 'ko'}`}>{info.t}</div>}

      <div className="public-carte">
        <h2>Avancement de votre projet</h2>
        <ol className="public-etapes">
          {ETAPES_CLIENT.map(([l], i) => <li key={l} className={i < idxClient ? 'fait' : i === idxClient ? 'encours' : ''}><span>{i < idxClient ? <Check size={14} /> : i + 1}</span>{l}</li>)}
        </ol>
        {c.date_pose_prevue && c.etape_index < 8 && <p>Date de pose prévue : <strong>{dateFr(c.date_pose_prevue)}</strong></p>}
      </div>

      {(d.devis || []).length > 0 && <DevisListe d={d} jeton={jeton} apercu={apercu} onInfo={setInfo} onFait={(r) => { setInfo({ ok: true, t: `Merci ! Votre accord est enregistré${r?.acompte ? ` : un acompte de ${euro(r.acompte, true)} vous est demandé ci-dessous` : ''}. Votre document signé est dans « Vos documents ».` }); charger(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />}
      {c.peut_accepter && <AccepterDevis d={d} jeton={jeton} onFait={(r) => { setInfo({ ok: true, t: `Merci ! Votre accord est enregistré${r?.acompte ? ` : un acompte de ${euro(r.acompte, true)} vous est demandé ci-dessous` : ''}.` }); charger(); }} />}
      {c.devis_accepte_le && <div className="public-carte public-ok"><Check size={18} /> Devis accepté le {dateHeureFr(c.devis_accepte_le)} par {c.devis_accepte_nom}.</div>}

      {d.rendez_vous.length > 0 && (
        <div className="public-carte">
          <h2><CalendarDays size={18} /> Vos rendez-vous</h2>
          {d.rendez_vous.map((r, i) => (
            <div key={i} className="public-ligne"><strong>{dateFr(r.debut)} · {heureFr(r.debut)}–{heureFr(r.fin)}</strong><span>{CATEGORIES_EVT[r.categorie]?.label}{r.statut === 'termine' ? ' · réalisé' : ''}</span></div>
          ))}
        </div>
      )}

      <div className="public-carte">
        <h2><FileText size={18} /> Vos documents</h2>
        {d.documents.length === 0 ? <p className="discret">Vos devis, plans, factures et photos apparaîtront ici.</p> : d.documents.map((doc) => (
          <button key={doc.id} type="button" onClick={() => ouvrirDoc(doc)} className="public-ligne lien-doc"><strong>{doc.nom}</strong><span>{DOSSIERS[doc.dossier] || ''} · {dateFr(doc.date)}</span></button>
        ))}
      </div>

      {d.factures.length > 0 && <Reglement d={d} />}

      <div className="public-carte" id="messages">
        <h2>Messages</h2>
        <div className="public-messages">
          {d.messages.length === 0 && <p className="discret">Une question ? Écrivez-nous ici, nous vous répondons rapidement.</p>}
          {d.messages.map((m) => <div key={m.id} className={`bulle ${m.de_client ? 'moi' : ''}`}><p>{m.texte}</p><span>{m.de_client ? 'Vous' : nomEntreprise({ raison_sociale: d.societe?.nom })} · {dateHeureFr(m.date)}</span></div>)}
        </div>
        <form onSubmit={envoyer} className="public-form-msg"><textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Votre message…" id="pc-msg" /><button className="btn btn-primaire" type="submit"><Send size={16} /> Envoyer</button></form>
        {d.contact && <p className="discret">Votre conseiller : <strong>{d.contact.prenom} {d.contact.nom}</strong>{d.contact.telephone && <> · <Phone size={12} /> <span style={{ userSelect: 'all' }}>{d.contact.telephone}</span></>}{d.contact.email && <> · <Mail size={12} /> {d.contact.email}</>}</p>}
      </div>

      {c.peut_noter && <Avis d={d} jeton={jeton} onFait={() => { setInfo({ ok: true, t: 'Merci pour votre avis !' }); charger(); }} />}
    </Cadre>
  );
}

/** Factures et paiement en ligne : virement (IBAN + QR code bancaire) ou lien de paiement par carte */
function Reglement({ d }) {
  const c = d.chantier;
  const r = d.reglement || {};
  const dues = d.factures.filter((f) => f.regle < f.montant_ttc - 0.01);
  const [choix, setChoix] = useState(dues[0]?.id || null);
  const [qr, setQr] = useState(null);
  const [copie, setCopie] = useState(null);
  const f = dues.find((x) => x.id === choix);
  const reste = f ? Math.round((f.montant_ttc - f.regle) * 100) / 100 : 0;
  const reference = f ? `${f.numero || c.numero}` : c.numero;
  useEffect(() => {
    if (!f || !r.iban) { setQr(null); return; }
    // QR code virement européen (norme EPC) : lisible par la plupart des applications bancaires
    const charge = ['BCD', '002', '1', 'SCT', (r.bic || '').replace(/\s/g, ''), (r.titulaire || '').slice(0, 70), r.iban.replace(/\s/g, ''), `EUR${reste.toFixed(2)}`, '', '', reference.slice(0, 140)].join('\n');
    QRCode.toDataURL(charge, { margin: 1, width: 220, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(null));
  }, [choix, r.iban]); // eslint-disable-line
  const copier = async (v, k) => { try { await navigator.clipboard.writeText(v); setCopie(k); setTimeout(() => setCopie(null), 1500); } catch { /* */ } };
  return (
    <div className="public-carte" id="reglement">
      <h2>Factures et règlements</h2>
      {d.factures.map((x) => (
        <div key={x.id} className="public-ligne"><strong>{x.numero || 'Facture'} · {euro(x.montant_ttc, true)} TTC</strong><span>{x.regle >= x.montant_ttc - 0.01 ? '✓ Réglée' : `Reste à régler ${euro(x.montant_ttc - x.regle, true)}${x.echeance ? ` avant le ${dateFr(x.echeance)}` : ''}`}</span></div>
      ))}
      {dues.length > 0 && (r.iban || r.lien_paiement) && (
        <div className="paiement">
          <h3>Régler en ligne</h3>
          {dues.length > 1 && <select value={choix} onChange={(e) => setChoix(e.target.value)} id="pay-facture">{dues.map((x) => <option key={x.id} value={x.id}>{x.numero || 'Facture'} — {euro(x.montant_ttc - x.regle, true)}</option>)}</select>}
          <p className="paiement-montant">{euro(reste, true)} <span>à régler{f?.echeance ? ` avant le ${dateFr(f.echeance)}` : ''}</span></p>
          <div className="paiement-grille">
            {r.iban && (
              <div className="paiement-bloc">
                <strong><Landmark size={16} /> Par virement</strong>
                {qr && <><img src={qr} alt="QR code de virement" width={170} height={170} /><span className="discret">Scannez avec l’application de votre banque : le virement est prérempli.</span></>}
                <dl>
                  <dt>Bénéficiaire</dt><dd>{r.titulaire}</dd>
                  <dt>IBAN</dt><dd><code>{r.iban}</code> <button type="button" className="lien" onClick={() => copier(r.iban.replace(/\s/g, ''), 'iban')}><Copy size={12} /> {copie === 'iban' ? 'copié' : 'copier'}</button></dd>
                  {r.bic && <><dt>BIC</dt><dd><code>{r.bic}</code></dd></>}
                  <dt>Montant</dt><dd>{euro(reste, true)}</dd>
                  <dt>Référence</dt><dd><code>{reference}</code> <button type="button" className="lien" onClick={() => copier(reference, 'ref')}><Copy size={12} /> {copie === 'ref' ? 'copié' : 'copier'}</button></dd>
                </dl>
              </div>
            )}
            {r.lien_paiement && (
              <div className="paiement-bloc">
                <strong><CreditCard size={16} /> Par carte bancaire</strong>
                <span className="discret">Paiement sécurisé par notre prestataire. Indiquez la référence {reference}.</span>
                <a className="btn btn-soleil btn-xl" href={r.lien_paiement} target="_blank" rel="noreferrer"><CreditCard size={18} /> Payer {euro(reste, true)}</a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Liste des devis du projet : consultation du PDF (comptée) et signature de celui retenu */
function DevisListe({ d, jeton, apercu, onFait, onInfo }) {
  const [signe, setSigne] = useState(null);
  const ouvrir = async (dv) => {
    const w = window.open('', '_blank');
    try { const r = await appeler('espace-client', { jeton, action: 'devis_pdf', id: dv.id, apercu }); if (w) w.location.href = r.url; else window.location.href = r.url; }
    catch (e) { w?.close(); onInfo({ ok: false, t: e.message }); }
  };
  return (
    <div className="public-carte" id="devis">
      <h2><FileText size={18} /> {d.devis.length > 1 ? 'Vos devis' : 'Votre devis'}</h2>
      {d.devis.map((dv) => (
        <div key={dv.id} className="devis-ligne">
          <div>
            <strong>{dv.libelle || 'Devis'}{dv.numero ? ` · n° ${dv.numero}` : ''}</strong>
            <span>{euro(dv.montant_ttc, true)} TTC <em>({euro(dv.montant_ht, true)} HT, TVA {String(dv.taux_tva).replace('.', ',')} %)</em></span>
          </div>
          <div className="devis-actions">
            {dv.pdf && <button className="btn btn-secondaire" type="button" onClick={() => ouvrir(dv)}><FileText size={16} /> Voir le devis</button>}
            {dv.statut === 'envoye' && <button className="btn btn-soleil" type="button" onClick={() => setSigne(dv)}><Check size={16} /> Signer</button>}
            {dv.statut === 'signe' && <span className="devis-signe"><Check size={14} /> Signé le {dateFr(dv.signe_le)}</span>}
            {dv.statut === 'refuse' && <span className="discret">Non retenu</span>}
          </div>
        </div>
      ))}
      {signe && <AccepterDevis d={d} devis={signe} jeton={jeton} onAnnuler={() => setSigne(null)} onFait={(r) => { setSigne(null); onFait(r); }} />}
    </div>
  );
}

function AccepterDevis({ d, devis, jeton, onFait, onAnnuler }) {
  const ref = useRef();
  const dessin = useRef(false);
  const [vide, setVide] = useState(true);
  const [nom, setNom] = useState([d.client?.prenom, d.client?.nom].filter(Boolean).join(' '));
  const [bpa, setBpa] = useState(false);
  const [cgv, setCgv] = useState(false);
  const [att, setAtt] = useState({ nature_locaux: 'maison', plus_de_2_ans: false, usage_habitation: false, pas_neuf: false });
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    const cv = ref.current; const r = cv.getBoundingClientRect();
    cv.width = r.width * 2; cv.height = r.height * 2;
    const ctx = cv.getContext('2d'); ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#1F2226';
  }, []);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const valider = async () => {
    setErr(null);
    if (!bpa) return setErr('Cochez « Bon pour accord ».');
    if (d.cgv && !cgv) return setErr('Merci d’accepter les conditions générales de vente.');
    if (attestation && !(att.plus_de_2_ans && att.usage_habitation && att.pas_neuf)) return setErr('Merci de cocher les trois points de l’attestation de TVA (ils conditionnent le taux réduit).');
    setEnvoi(true);
    try { const r = await appeler('espace-client', { jeton, action: 'accepter', devis_id: devis?.id, nom, bon_pour_accord: true, cgv, attestation: attestation ? att : undefined, signature: ref.current.toDataURL('image/png') }); onFait(r); }
    catch (e) { setErr(e.message); }
    setEnvoi(false);
  };
  const c = d.chantier;
  const m = devis ? { ttc: devis.montant_ttc, ht: devis.montant_ht, tva: devis.taux_tva, lib: devis.libelle || c.intitule, num: devis.numero } : { ttc: c.prix_vente_ttc, ht: c.prix_vente_ht, tva: c.taux_tva, lib: c.intitule };
  const attestation = d.attestation_tva && Number(m.tva) < 20;
  return (
    <div className={devis ? 'public-devis signature-devis' : 'public-carte public-devis'}>
      <h2>{devis ? `Signer le devis${m.num ? ` n° ${m.num}` : ''}` : 'Votre devis'} : {euro(m.ttc, true)} TTC</h2>
      <p>{m.lib} — {euro(m.ht, true)} HT, TVA {String(m.tva).replace('.', ',')} %.{d.acompte_pct > 0 ? ` Un acompte de ${String(d.acompte_pct).replace('.', ',')} % (${euro(Math.round(m.ttc * d.acompte_pct) / 100, true)}) vous sera demandé à la signature.` : ''}</p>
      {attestation && (
        <fieldset className="attestation">
          <legend>Attestation de TVA à taux réduit ({String(m.tva).replace('.', ',')} %)</legend>
          <p className="discret">Le taux réduit s’applique aux travaux dans un logement de plus de 2 ans. Merci de le confirmer :</p>
          <label className="public-check"><input type="radio" name="nature" checked={att.nature_locaux === 'maison'} onChange={() => setAtt({ ...att, nature_locaux: 'maison' })} /> Maison ou immeuble individuel</label>
          <label className="public-check"><input type="radio" name="nature" checked={att.nature_locaux === 'appartement'} onChange={() => setAtt({ ...att, nature_locaux: 'appartement' })} /> Appartement individuel</label>
          <label className="public-check"><input type="checkbox" id="att-2ans" checked={att.plus_de_2_ans} onChange={(e) => setAtt({ ...att, plus_de_2_ans: e.target.checked })} /> Le logement est achevé depuis plus de 2 ans.</label>
          <label className="public-check"><input type="checkbox" id="att-hab" checked={att.usage_habitation} onChange={(e) => setAtt({ ...att, usage_habitation: e.target.checked })} /> Il est affecté à l’habitation.</label>
          <label className="public-check"><input type="checkbox" id="att-neuf" checked={att.pas_neuf} onChange={(e) => setAtt({ ...att, pas_neuf: e.target.checked })} /> Les travaux ne créent pas un logement neuf et n’augmentent pas la surface de plus de 10 %.</label>
        </fieldset>
      )}
      <label className="champ"><span className="champ-label">Nom et prénom du signataire</span><input id="sg-nom" value={nom} onChange={(e) => setNom(e.target.value)} /></label>
      <span className="champ-label">Signature</span>
      <canvas ref={ref} className="signature-zone" onPointerDown={(e) => { dessin.current = true; const ctx = ref.current.getContext('2d'); ctx.beginPath(); ctx.moveTo(...pos(e)); ref.current.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!dessin.current) return; const ctx = ref.current.getContext('2d'); ctx.lineTo(...pos(e)); ctx.stroke(); setVide(false); }} onPointerUp={() => { dessin.current = false; }} />
      <button className="lien" type="button" onClick={() => { const cv = ref.current; cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); setVide(true); }}><Eraser size={14} /> Effacer</button>
      <label className="public-check"><input type="checkbox" checked={bpa} onChange={(e) => setBpa(e.target.checked)} id="sg-bpa" /> Bon pour accord : j’accepte ce devis d’un montant de {euro(m.ttc, true)} TTC.</label>
      {d.cgv && <label className="public-check"><input type="checkbox" checked={cgv} onChange={(e) => setCgv(e.target.checked)} id="sg-cgv" /> J’ai lu et j’accepte les <details style={{ display: 'inline' }}><summary style={{ display: 'inline', textDecoration: 'underline', cursor: 'pointer' }}>conditions générales de vente</summary><div style={{ whiteSpace: 'pre-wrap', fontSize: '.85rem', marginTop: 6 }}>{d.cgv}</div></details>.</label>}
      {err && <div className="public-info ko">{err}</div>}
      <button className="btn btn-soleil btn-xl" onClick={valider} disabled={vide || envoi}>{envoi ? <Loader2 className="spin" size={18} /> : <Check size={18} />} Signer et accepter le devis</button>
      {onAnnuler && <button className="lien" type="button" onClick={onAnnuler}>Annuler</button>}
      <p className="discret">Votre signature électronique est horodatée et enregistrée avec votre nom, la date, l’heure et l’adresse de connexion. Un document signé (PDF) est ajouté à « Vos documents ».</p>
    </div>
  );
}

function Avis({ d, jeton, onFait }) {
  const [note, setNote] = useState(0);
  const [com, setCom] = useState('');
  const [err, setErr] = useState(null);
  if (d.avis) return <div className="public-carte"><h2>Votre avis</h2><p>{'★'.repeat(d.avis.note)}{'☆'.repeat(5 - d.avis.note)} — merci !</p>{d.avis.commentaire && <p>« {d.avis.commentaire} »</p>}</div>;
  return (
    <div className="public-carte">
      <h2><Star size={18} /> Votre avis sur notre intervention</h2>
      <div className="etoiles">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={n <= note ? 'on' : ''} onClick={() => setNote(n)} aria-label={`${n} étoile(s)`}>★</button>)}</div>
      <textarea rows={3} value={com} onChange={(e) => setCom(e.target.value)} placeholder="Votre commentaire (facultatif)" id="avis-com" />
      {err && <div className="public-info ko">{err}</div>}
      <button className="btn btn-primaire" disabled={!note} onClick={async () => { try { await appeler('espace-client', { jeton, action: 'avis', note, commentaire: com }); onFait(); } catch (e) { setErr(e.message); } }}>Envoyer mon avis</button>
    </div>
  );
}

/* ===================== DEMANDE DE TRAVAUX ===================== */
export function DemandePublique() {
  const params = new URLSearchParams(window.location.search);
  const [f, setF] = useState({ nom: '', prenom: '', telephone: '', email: '', adresse: '', code_postal: '', ville: '', projet: '', familles: [], delai: '', site_web: '', consentement_rgpd: false });
  const [etat, setEtat] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [ident, setIdent] = useState(null);
  useEffect(() => { if (agenceUrl()) appeler('demande-publique', { action: 'identite', agence: agenceUrl() }).then((r) => setIdent(r.entreprise || null), () => null); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const basculer = (k) => setF({ ...f, familles: f.familles.includes(k) ? f.familles.filter((x) => x !== k) : [...f.familles, k] });
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    try { await appeler('demande-publique', { ...f, source: params.get('source') || 'site', agence: agenceUrl() }); setEtat({ ok: true }); }
    catch (err) { setEtat({ ok: false, t: err.message }); }
    setEnvoi(false);
  };
  const familles = ['menuiserie_pvc', 'menuiserie_alu', 'baie_coulissante', 'porte_entree', 'porte_garage', 'volets_roulants', 'volets_battants', 'pergola', 'store_banne', 'bso', 'moustiquaire', 'portail'];
  return (
    <Cadre identite={ident}>
      <section className="public-hero">
        <img src="/visuels/pergola.jpg" alt="" />
        <div><span>Demande de devis gratuite</span><h1>Parlez-nous de votre projet</h1><p>Fenêtres, portes, volets, stores, pergolas, portails : un conseiller vous rappelle rapidement.</p></div>
      </section>
      {etat?.ok ? <div className="public-carte public-ok"><Check size={20} /> Merci, votre demande est bien enregistrée. Nous vous recontactons très vite.</div> : (
        <form className="public-carte formulaire" onSubmit={valider}>
          <label className="champ"><span className="champ-label">Nom *</span><input id="d-nom" value={f.nom} onChange={set('nom')} required /></label>
          <label className="champ"><span className="champ-label">Prénom</span><input id="d-prenom" value={f.prenom} onChange={set('prenom')} /></label>
          <label className="champ"><span className="champ-label">Téléphone *</span><input id="d-tel" type="tel" value={f.telephone} onChange={set('telephone')} required /></label>
          <label className="champ"><span className="champ-label">E-mail</span><input id="d-mail" type="email" value={f.email} onChange={set('email')} /></label>
          <label className="champ champ-large"><span className="champ-label">Adresse du chantier</span><input id="d-adr" value={f.adresse} onChange={set('adresse')} /></label>
          <label className="champ"><span className="champ-label">Code postal</span><input id="d-cp" value={f.code_postal} onChange={set('code_postal')} inputMode="numeric" /></label>
          <label className="champ"><span className="champ-label">Ville</span><input id="d-ville" value={f.ville} onChange={set('ville')} /></label>
          <div className="champ champ-large"><span className="champ-label">Votre projet concerne</span><div className="puces-choix">{familles.map((k) => <button type="button" key={k} className={f.familles.includes(k) ? 'choisi' : ''} onClick={() => basculer(k)}>{FAMILLES[k]}</button>)}</div></div>
          <label className="champ champ-large"><span className="champ-label">Décrivez votre projet</span><textarea id="d-projet" rows={4} value={f.projet} onChange={set('projet')} placeholder="Nombre de fenêtres, dimensions approximatives, matériau souhaité…" /></label>
          <label className="champ"><span className="champ-label">Délai souhaité</span><select id="d-delai" value={f.delai} onChange={set('delai')}><option value="">—</option><option>Dès que possible</option><option>Sous 3 mois</option><option>Sous 6 mois</option><option>Je me renseigne</option></select></label>
          <input type="text" name="site_web" value={f.site_web} onChange={set('site_web')} tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true" />
          <label className="public-check champ-large"><input type="checkbox" id="d-rgpd" checked={f.consentement_rgpd} onChange={set('consentement_rgpd')} required /> J’accepte d’être recontacté(e) par {nomEntreprise(ident)} au sujet de ma demande. Mes données ne sont utilisées que pour ce projet.</label>
          {etat && !etat.ok && <div className="public-info ko champ-large">{etat.t}</div>}
          <div className="actions-bas"><button className="btn btn-soleil btn-xl" type="submit" disabled={envoi}>{envoi ? <Loader2 className="spin" size={18} /> : <Send size={18} />} Envoyer ma demande</button></div>
        </form>
      )}
    </Cadre>
  );
}

/* ===================== PRISE DE RENDEZ-VOUS EN LIGNE ===================== */
export function RendezVousPublic() {
  const [conf, setConf] = useState(null);
  const [jour, setJour] = useState(null);
  const [creneau, setCreneau] = useState(null);
  const [f, setF] = useState({ nom: '', prenom: '', telephone: '', email: '', adresse: '', code_postal: '', ville: '', projet: '', familles: [], site_web: '', consentement_rgpd: false });
  const [etat, setEtat] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const charger = () => appeler('rdv-public', { action: 'creneaux', agence: agenceUrl() }).then((r) => { setConf(r); setJour((j) => j || r.creneaux?.[0]?.debut?.slice(0, 10) || null); }).catch((e) => setEtat({ ok: false, t: e.message }));
  useEffect(() => { charger(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const jourParis = (iso) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso));
  const jours = [...new Set((conf?.creneaux || []).map((c) => jourParis(c.debut)))];
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    try { const r = await appeler('rdv-public', { action: 'reserver', agence: agenceUrl(), debut: creneau.debut, ...f }); setEtat({ ok: true, t: r.quand }); }
    catch (err) { setEtat({ ok: false, t: err.message }); if (/créneau/.test(err.message)) { setCreneau(null); charger(); } }
    setEnvoi(false);
  };
  const familles = ['menuiserie_pvc', 'menuiserie_alu', 'baie_coulissante', 'porte_entree', 'porte_garage', 'volets_roulants', 'pergola', 'store_banne', 'portail'];
  if (!conf) return <Cadre identite={null}><div className="public-carte">{etat ? etat.t : <><Loader2 className="spin" /> Chargement des disponibilités…</>}</div></Cadre>;
  if (!conf.actif) return <Cadre identite={conf.entreprise}><div className="public-carte"><h1>Prise de rendez-vous</h1><p>La prise de rendez-vous en ligne n’est pas ouverte pour le moment. Appelez-nous ou laissez-nous vos coordonnées : <a href={`/demande${agenceUrl() ? `?agence=${agenceUrl()}` : ''}`}>demande de devis</a>.</p></div></Cadre>;
  const ident = conf.entreprise;
  return (
    <Cadre identite={ident}>
      <section className="public-hero">
        <img src="/visuels/facade-volets.jpg" alt="" />
        <div><span>Rendez-vous gratuit à domicile</span><h1>Choisissez votre créneau</h1><p>Un conseiller vient chez vous pour étudier votre projet et prendre les mesures. Durée : environ {conf.duree} minutes.</p></div>
      </section>
      {etat?.ok ? (
        <div className="public-carte public-ok"><Check size={20} /> C’est noté ! Votre rendez-vous est fixé le <strong>{etat.t}</strong>. Nous vous appelons la veille pour le confirmer.</div>
      ) : (
        <>
          <div className="public-carte">
            <h2><CalendarDays size={18} /> 1. Choisissez un jour et une heure</h2>
            {jours.length === 0 ? <p>Aucun créneau libre dans les 3 prochaines semaines. <a href={`/demande${agenceUrl() ? `?agence=${agenceUrl()}` : ''}`}>Laissez-nous vos coordonnées</a>, nous vous rappelons.</p> : (
              <>
                <div className="rdv-jours">{jours.map((j) => <button key={j} type="button" className={j === jour ? 'choisi' : ''} onClick={() => { setJour(j); setCreneau(null); }}>{new Date(`${j}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</button>)}</div>
                <div className="rdv-heures">{(conf.creneaux || []).filter((c) => jourParis(c.debut) === jour).map((c) => <button key={c.debut} type="button" className={creneau?.debut === c.debut ? 'choisi' : ''} onClick={() => setCreneau(c)}>{heureFr(c.debut)}</button>)}</div>
              </>
            )}
          </div>
          {creneau && (
            <form className="public-carte formulaire" onSubmit={valider}>
              <h2 className="champ-large">2. Vos coordonnées — {new Date(creneau.debut).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}</h2>
              <label className="champ"><span className="champ-label">Nom *</span><input id="r-nom" value={f.nom} onChange={set('nom')} required /></label>
              <label className="champ"><span className="champ-label">Prénom</span><input id="r-prenom" value={f.prenom} onChange={set('prenom')} /></label>
              <label className="champ"><span className="champ-label">Téléphone *</span><input id="r-tel" type="tel" value={f.telephone} onChange={set('telephone')} required /></label>
              <label className="champ"><span className="champ-label">E-mail</span><input id="r-mail" type="email" value={f.email} onChange={set('email')} /></label>
              <label className="champ champ-large"><span className="champ-label">Adresse du rendez-vous *</span><input id="r-adr" value={f.adresse} onChange={set('adresse')} required /></label>
              <label className="champ"><span className="champ-label">Code postal *</span><input id="r-cp" value={f.code_postal} onChange={set('code_postal')} inputMode="numeric" required /></label>
              <label className="champ"><span className="champ-label">Ville *</span><input id="r-ville" value={f.ville} onChange={set('ville')} required /></label>
              <div className="champ champ-large"><span className="champ-label">Votre projet concerne</span><div className="puces-choix">{familles.map((k) => <button type="button" key={k} className={f.familles.includes(k) ? 'choisi' : ''} onClick={() => setF({ ...f, familles: f.familles.includes(k) ? f.familles.filter((x) => x !== k) : [...f.familles, k] })}>{FAMILLES[k]}</button>)}</div></div>
              <label className="champ champ-large"><span className="champ-label">Précisions (facultatif)</span><textarea id="r-projet" rows={3} value={f.projet} onChange={set('projet')} /></label>
              <input type="text" name="site_web" value={f.site_web} onChange={set('site_web')} tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true" />
              <label className="public-check champ-large"><input type="checkbox" id="r-rgpd" checked={f.consentement_rgpd} onChange={set('consentement_rgpd')} required /> J’accepte d’être recontacté(e) par {nomEntreprise(conf?.entreprise)} au sujet de ce rendez-vous.</label>
              {etat && !etat.ok && <div className="public-info ko champ-large">{etat.t}</div>}
              <div className="actions-bas"><button className="btn btn-soleil btn-xl" type="submit" disabled={envoi}>{envoi ? <Loader2 className="spin" size={18} /> : <Check size={18} />} Confirmer le rendez-vous</button></div>
            </form>
          )}
        </>
      )}
    </Cadre>
  );
}
