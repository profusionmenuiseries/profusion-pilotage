// Blocs de la fiche dossier : devis multiples (signature en ligne par devis) et PV de réception signé
import { useEffect, useState } from 'react';
import { FileText, Plus, Trash2, Eye, ShieldCheck, ClipboardCheck, ExternalLink } from 'lucide-react';
import { supabase, q, appelerFonction } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { nomEntreprise } from '../lib/marque.js';
import { useDonnees } from '../lib/hooks.js';
import { euro, dateFr, dateHeureFr } from '../lib/format.js';
import { Bouton, Badge, Champ, Modal, useToast, useConfirm } from './ui.jsx';
import { PadSignature, televerser } from './Partages.jsx';
import { signalerMaj } from './Formulaires.jsx';

const STATUT_DEVIS = { envoye: ['Envoyé', 'info'], signe: ['Signé', 'vert'], refuse: ['Refusé', 'neutre'] };
const nombre = (v) => (v === '' || v === null || v === undefined ? 0 : Number(String(v).replace(/\s/g, '').replace(',', '.')) || 0);

async function ouvrirPj(id) {
  const w = window.open('', '_blank');
  const { data } = await supabase.from('pieces_jointes').select('chemin').eq('id', id).maybeSingle();
  if (!data) { w?.close(); return; }
  const { data: s } = await supabase.storage.from('documents').createSignedUrl(data.chemin, 600);
  if (w && s?.signedUrl) w.location.href = s.signedUrl;
}

/** Devis du dossier : chaque devis (ou variante) est consulté et signé séparément par le client */
export function BlocDevis({ chantier, recharger }) {
  const toast = useToast();
  const confirmer = useConfirm();
  const { voitChiffres, profil } = useAuth();
  const [ajout, setAjout] = useState(false);
  const { data, recharger: rech } = useDonnees(async () => {
    const d = await q(supabase.from('devis_client').select('id, numero, libelle, taux_tva, piece_jointe_id, statut, vues, vu_le, signe_le, signe_nom, source, created_at').eq('chantier_id', chantier.id).order('created_at'));
    if (!voitChiffres || !d.length) return d;
    const m = await q(supabase.from('devis_client_montants').select('id, montant_ht').in('id', d.map((x) => x.id)));
    const par = Object.fromEntries(m.map((x) => [x.id, x.montant_ht]));
    return d.map((x) => ({ ...x, montant_ht: par[x.id] }));
  }, [chantier.id, voitChiffres]);
  const supprimer = async (d) => {
    if (!(await confirmer(`Retirer le devis ${d.numero || ''} de l’espace client ?`, { danger: true, libelle: 'Retirer' }))) return;
    try { await q(supabase.from('devis_client').delete().eq('id', d.id)); rech(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const statut = async (d, s) => { try { await q(supabase.from('devis_client').update({ statut: s }).eq('id', d.id)); rech(); } catch (e) { toast(e.message, 'erreur'); } };
  return (
    <div className="carte">
      <div className="carte-tete"><h2><FileText size={16} /> Devis proposés au client</h2><Bouton taille="petit" icone={Plus} onClick={() => setAjout(true)}>Ajouter un devis</Bouton></div>
      {!(data || []).length ? (
        <p className="discret" style={{ margin: 0 }}>Ajoutez le ou les devis (PDF de ProDevis, variantes a/b…) : le client les consulte et signe celui qu’il retient dans son espace. Les devis importés depuis ProDevis apparaissent ici automatiquement.</p>
      ) : (
        <div className="liste">
          {data.map((d) => (
            <div key={d.id} className="ligne">
              <FileText size={18} />
              <div className="ligne-corps">
                <div className="ligne-titre">{d.numero || 'Devis'}{d.libelle ? ` — ${d.libelle}` : ''}</div>
                <div className="ligne-meta">
                  {voitChiffres && d.montant_ht !== undefined && Number(d.montant_ht) > 0 && <span><b>{euro(d.montant_ht)} HT</b> · <b>{euro(Math.round(Number(d.montant_ht) * (1 + Number(d.taux_tva) / 100) * 100) / 100)} TTC</b> · TVA {String(d.taux_tva).replace('.', ',')} %</span>}
                  {voitChiffres && d.montant_ht !== undefined && !Number(d.montant_ht) && <span className="retard">Montant non lu sur le PDF : <input inputMode="decimal" placeholder="HT" style={{ width: 110, display: 'inline-block', padding: '2px 6px' }} onKeyDown={async (e) => { if (e.key !== 'Enter') return; const v = Number(e.currentTarget.value.replace(/\s/g, '').replace(',', '.')); if (!v) return; try { await q(supabase.from('devis_client').update({ montant_ht: v }).eq('id', d.id)); if (!Number(chantier.prix_vente_ht)) await supabase.from('chantiers').update({ prix_vente_ht: v }).eq('id', chantier.id); rech(); recharger?.(); signalerMaj(); } catch (er) { toast(er.message, 'erreur'); } }} /> € HT puis Entrée</span>}
                  <span><Eye size={12} /> {d.vues ? `${d.vues} vue(s), dernière le ${dateHeureFr(d.vu_le)}` : 'pas encore ouvert'}</span>
                  {d.signe_le && <span><ShieldCheck size={12} /> signé le {dateHeureFr(d.signe_le)} par {d.signe_nom}</span>}
                </div>
              </div>
              <Badge ton={STATUT_DEVIS[d.statut][1]}>{STATUT_DEVIS[d.statut][0]}</Badge>
              {d.piece_jointe_id && <Bouton taille="petit" variante="fantome" icone={ExternalLink} onClick={() => ouvrirPj(d.piece_jointe_id)} aria-label="Ouvrir le PDF" />}
              {d.statut === 'envoye' && <Bouton taille="petit" variante="fantome" onClick={() => statut(d, 'refuse')}>Refusé</Bouton>}
              {d.statut === 'refuse' && <Bouton taille="petit" variante="fantome" onClick={() => statut(d, 'envoye')}>Rouvrir</Bouton>}
              {d.statut !== 'signe' && <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(d)} aria-label="Retirer" />}
            </div>
          ))}
        </div>
      )}
      {ajout && <Modal titre="Ajouter un devis" onClose={() => setAjout(false)}><FormDevis chantier={chantier} auteur={profil.id} onFini={() => { setAjout(false); rech(); recharger?.(); signalerMaj(); }} /></Modal>}
    </div>
  );
}

function FormDevis({ chantier, auteur, onFini }) {
  const toast = useToast();
  const [f, setF] = useState({ numero: '', libelle: chantier.intitule || '', montant_ht: '', taux_tva: chantier.taux_tva || 10 });
  const [fichier, setFichier] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault();
    if (!nombre(f.montant_ht)) return toast('Indiquez le montant HT du devis (il est affiché au client pour la signature).', 'erreur');
    setEnvoi(true);
    try {
      let pj = null;
      if (fichier) {
        const chemin = await televerser(fichier, { entite: 'chantier', id: chantier.id, dossier: 'devis', auteur });
        const { data } = await supabase.from('pieces_jointes').select('id').eq('chemin', chemin).maybeSingle();
        pj = data?.id || null;
        if (pj) await supabase.from('pieces_jointes').update({ partage_client: true }).eq('id', pj);
      }
      await q(supabase.from('devis_client').insert({ chantier_id: chantier.id, numero: f.numero.trim() || null, libelle: f.libelle.trim() || null, montant_ht: nombre(f.montant_ht), taux_tva: nombre(f.taux_tva), piece_jointe_id: pj }));
      toast('Devis ajouté à l’espace client'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="N° du devis (ProDevis)"><input id="dv-num" value={f.numero} onChange={set('numero')} placeholder="102608284a" /></Champ>
      <Champ label="Désignation"><input id="dv-lib" value={f.libelle} onChange={set('libelle')} placeholder="Volets roulants" /></Champ>
      <Champ label="Montant HT *"><input id="dv-ht" inputMode="decimal" value={f.montant_ht} onChange={set('montant_ht')} /></Champ>
      <Champ label="TVA"><select id="dv-tva" value={f.taux_tva} onChange={set('taux_tva')}><option value={5.5}>5,5 %</option><option value={10}>10 %</option><option value={20}>20 %</option></select></Champ>
      <Champ label="PDF du devis" large aide="Le client pourra l’ouvrir ; chaque ouverture est comptée."><input id="dv-pdf" type="file" accept="application/pdf" onChange={(e) => setFichier(e.target.files?.[0] || null)} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>Ajouter</Bouton></div>
    </form>
  );
}

const enDataUrl = (file) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); });

/** PV de réception : points de vérification, réserves, signature du client → PDF dans l'espace client */
export function BlocPv({ c, recharger }) {
  const toast = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [points, setPoints] = useState([]);
  const [reserves, setReserves] = useState('');
  const [nom, setNom] = useState('');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    supabase.rpc('parametres_generaux').then(({ data }) => setPoints((data?.pv_points || []).map((l) => ({ libelle: l, ok: false }))));
  }, []);
  useEffect(() => { setNom([c.clients?.prenom || c.client_prenom, c.clients?.nom || c.client_nom].filter(Boolean).join(' ')); }, [c]);
  if (!['planification', 'pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape)) return null;
  const signer = async (fichier) => {
    setEnvoi(true);
    try {
      const r = await appelerFonction('documents', { action: 'pv', chantier_id: c.id, points, reserves, nom, signature: await enDataUrl(fichier) });
      toast(r.reserves ? `PV signé avec réserves — à lever avant le ${dateFr(r.echeance)} (tâche créée)` : 'PV signé sans réserve, ajouté à l’espace client');
      setOuvert(false); signalerMaj(); recharger?.();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="carte">
      <div className="carte-tete"><h2><ClipboardCheck size={16} /> PV de réception</h2>{c.pv_signe_le ? <Badge ton={c.reserves ? 'orange' : 'vert'}>{c.reserves ? 'Avec réserves' : 'Signé'}</Badge> : <Badge>À faire</Badge>}</div>
      {c.pv_signe_le ? (
        <p style={{ margin: 0 }}>Signé le {dateHeureFr(c.pv_signe_le)}.{c.reserves ? <> Réserves à lever avant le <strong>{dateFr(c.reserves_echeance)}</strong>.</> : ' Sans réserve.'} Le PDF est dans les documents (visible par le client).</p>
      ) : (
        <p className="discret" style={{ margin: 0 }}>À la fin de la pose, faites signer le PV sur la tablette ou le téléphone : le PDF est créé et déposé dans l’espace du client.</p>
      )}
      <Bouton variante={c.pv_signe_le ? 'secondaire' : 'soleil'} icone={ClipboardCheck} onClick={() => setOuvert(true)}>{c.pv_signe_le ? 'Refaire un PV' : 'Faire signer le PV'}</Bouton>
      {ouvert && (
        <Modal titre="Procès-verbal de réception" onClose={() => setOuvert(false)} large>
          <div className="check-liste">
            {points.map((p, i) => <label key={i}><input type="checkbox" checked={p.ok} onChange={() => setPoints(points.map((x, j) => (j === i ? { ...x, ok: !x.ok } : x)))} id={`pv-${i}`} /> <span>{p.libelle}</span></label>)}
          </div>
          <Champ label="Réserves (laisser vide si aucune)" large><textarea id="pv-reserves" rows={3} value={reserves} onChange={(e) => setReserves(e.target.value)} placeholder="Ex. : réglage de la fin de course du volet de la chambre 2" /></Champ>
          <Champ label="Nom du signataire" large><input id="pv-nom" value={nom} onChange={(e) => setNom(e.target.value)} /></Champ>
          <p className="discret">Signature du client :</p>
          {envoi ? <p>Création du PV…</p> : <PadSignature onValider={signer} libelle="Signer le PV" />}
        </Modal>
      )}
    </div>
  );
}

const TON_REGLEMENT = { 'Payé': 'vert', 'Demandé': 'orange', 'En attente': 'orange', 'Préparé': 'info', 'Annulé': 'neutre', 'Remboursé': 'neutre', 'Échoué': 'rouge' };
/** Dossier venu de Revel'Home : statut, règlements et lien direct (mis à jour à chaque synchronisation) */
export function BlocRevelhome({ c }) {
  const { voitChiffres } = useAuth();
  const rh = c.revelhome;
  if (!rh?.id) return null;
  return (
    <div className="carte">
      <div className="carte-tete"><h2><ExternalLink size={16} /> Revel’Home</h2><Badge ton="info">{rh.statut || '—'}</Badge></div>
      {(() => {
        const acomptes = (rh.reglements || []).filter((r) => r.type === 'acompte' && r.statut === 'Payé');
        if (!acomptes.length) return null;
        const total = acomptes.reduce((t, r) => t + (Number(r.ttc) || 0), 0);
        const le = acomptes.map((r) => r.paye_le).filter(Boolean).sort()[0];
        return <p className="info-acompte" style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 8, background: 'var(--vert-pale, #e8f6ec)', color: 'var(--vert, #1e7a3c)', fontWeight: 600 }}>✓ Revel’Home indique l’acompte payé{le ? ` le ${dateFr(le)}` : ''}{voitChiffres && total ? ` (${euro(total)} TTC)` : ''} · si ce n’est pas le cas, cliquez « Pas reçu » dans Paiements du client</p>;
      })()}
      {(rh.reglements || []).length ? (
        <div className="liste">
          {rh.reglements.map((r, i) => (
            <div key={i} className="ligne"><div className="ligne-corps"><div className="ligne-titre">{r.type === 'acompte' ? 'Acompte' : 'Solde'}{r.devis ? ` · devis ${r.devis}` : ''}</div>{(voitChiffres && r.ttc) || r.paye_le ? <div className="ligne-meta">{voitChiffres && r.ttc ? <span>{euro(r.ttc)} TTC</span> : null}{r.paye_le ? <span>payé le {dateFr(r.paye_le)}</span> : null}</div> : null}</div><Badge ton={TON_REGLEMENT[r.statut] || 'neutre'}>{r.statut}</Badge></div>
          ))}
        </div>
      ) : <p className="discret" style={{ margin: 0 }}>Aucun règlement demandé dans Revel’Home.</p>}
      <p className="discret" style={{ margin: '8px 0' }}>Projet n° {rh.id}{rh.synchro ? ` · synchronisé le ${dateHeureFr(rh.synchro)}` : ''}</p>
      <Bouton taille="petit" variante="secondaire" icone={ExternalLink} onClick={() => window.open(rh.url, '_blank', 'noopener')}>Ouvrir dans Revel’Home</Bouton>
    </div>
  );
}

/* ---------- Sur le chantier : faire régler le client ---------- */
const MODES = [['cheque', 'Chèque'], ['carte', 'Carte bancaire'], ['especes', 'Espèces'], ['virement', 'Virement (fait devant moi)']];
const eur = (v) => Number(v || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

/** Ce que le client doit encore, QR code de virement, demande de paiement par SMS / e-mail, règlement reçu sur place */
export function BlocPaiementTerrain({ c, telephone, recharger }) {
  const { identite } = useAuth();
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [qr, setQr] = useState(null);
  const [encaisser, setEncaisser] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const charger = () => supabase.rpc('reglement_terrain', { p_chantier: c.id }).then(({ data, error }) => { if (!error) setInfo(data); });
  useEffect(() => { charger(); }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!info) return null;
  const factures = (info.factures || []).map((f) => ({ ...f, reste: Math.max(0, Math.round((Number(f.ttc) - Number(f.regle)) * 100) / 100) }));
  const reste = factures.reduce((s, f) => s + f.reste, 0);
  const aFacturer = Math.max(0, Math.round((Number(info.total_ttc || 0) - Number(info.deja_facture_ttc || 0)) * 100) / 100);
  const fin = ['pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse'].includes(c.etape);
  if (!factures.length && !(fin && aFacturer > 1)) return null;
  const aRegler = factures.find((f) => f.reste > 0.01);
  const reference = `${c.numero}${aRegler?.numero ? ` ${aRegler.numero}` : ''}`;
  const lienEspace = info.espace ? `${window.location.origin}/espace/${info.espace}#reglement` : null;
  const texte = `Bonjour, voici le règlement de votre ${aRegler?.type === 'acompte' ? 'acompte' : 'solde'} pour ${c.intitule || 'vos travaux'} : ${eur(reste)} TTC.`
    + (lienEspace ? ` Vous pouvez régler depuis votre espace : ${lienEspace}` : '')
    + (info.iban ? ` Virement : ${info.titulaire}, IBAN ${info.iban}${info.bic ? `, BIC ${info.bic}` : ''}, référence ${reference}.` : '')
    + (info.lien_paiement ? ` Paiement par carte : ${info.lien_paiement}` : '')
    + ` Merci, ${nomEntreprise(identite)}.`;
  const ouvrirQr = async () => {
    if (!info.iban) return toast('Renseignez d’abord l’IBAN dans Paramètres > Espace client.', 'erreur');
    const charge = ['BCD', '002', '1', 'SCT', (info.bic || '').replace(/\s/g, ''), (info.titulaire || '').slice(0, 70), info.iban.replace(/\s/g, ''), `EUR${reste.toFixed(2)}`, '', '', reference.slice(0, 140)].join('\n');
    const QRCode = (await import('qrcode')).default;
    setQr(await QRCode.toDataURL(charge, { width: 320, margin: 1 }));
  };
  const preparer = async () => {
    setEnvoi(true);
    const { error } = await supabase.rpc('preparer_solde', { p_chantier: c.id });
    setEnvoi(false);
    if (error) return toast(error.message, 'erreur');
    toast('Facture de solde préparée : le bureau est prévenu.'); charger(); recharger?.();
  };
  return (
    <div className="carte paiement-terrain">
      <div className="carte-tete"><h2>Paiement du client</h2>{reste > 0.01 ? <Badge ton="orange">Reste {eur(reste)}</Badge> : factures.length ? <Badge ton="vert">Tout est réglé</Badge> : null}</div>
      {factures.length > 0 && (
        <div className="liste">
          {factures.map((f) => (
            <div key={f.id} className="ligne">
              <div className="ligne-corps"><div className="ligne-titre">{f.type === 'acompte' ? 'Acompte' : f.type === 'solde' ? 'Solde' : 'Facture'}{f.numero && !String(f.numero).startsWith('RH-') ? ` n° ${f.numero}` : ''}</div><div className="ligne-meta"><span>{eur(f.ttc)} TTC</span>{f.regle > 0 && <span>déjà réglé {eur(f.regle)}</span>}</div></div>
              {f.reste > 0.01 ? <Badge ton="orange">Reste {eur(f.reste)}</Badge> : <Badge ton="vert">Réglée</Badge>}
            </div>
          ))}
        </div>
      )}
      {fin && aFacturer > 1 && (
        <div className="bandeau bandeau-info" style={{ margin: '10px 0 0' }}>
          <span>Le solde ({eur(aFacturer)} TTC) n’est pas encore facturé.</span>
          <Bouton taille="petit" chargement={envoi} onClick={preparer}>Préparer la facture de solde</Bouton>
        </div>
      )}
      {reste > 0.01 && (
        <>
          <p className="reste-gros">{eur(reste)} <small>TTC à régler</small></p>
          <div className="boutons-terrain">
            <Bouton variante="soleil" onClick={ouvrirQr}>QR code de virement</Bouton>
            {telephone && <a className="btn btn-secondaire" href={`sms:${telephone.replace(/\s/g, '')}?&body=${encodeURIComponent(texte)}`}>Demander par SMS</a>}
            {info.email_client && <a className="btn btn-secondaire" href={`mailto:${info.email_client}?subject=${encodeURIComponent(`Règlement — ${c.intitule || c.numero}`)}&body=${encodeURIComponent(texte)}`}>Demander par e-mail</a>}
            <Bouton variante="primaire" onClick={() => setEncaisser({ facture: aRegler.id, montant: String(aRegler.reste).replace('.', ','), mode: 'cheque' })}>Règlement reçu sur place</Bouton>
          </div>
        </>
      )}
      {qr && (
        <Modal titre="Paiement par virement" onClose={() => setQr(null)} petit>
          <div style={{ textAlign: 'center' }}>
            <p style={{ marginTop: 0 }}>Le client scanne ce code avec l’application de sa banque : montant et références sont déjà remplis.</p>
            <img src={qr} alt="QR code de virement" style={{ width: 260, maxWidth: '100%' }} />
            <p className="reste-gros" style={{ justifyContent: 'center' }}>{eur(reste)}</p>
            <p className="discret">{info.titulaire}<br />IBAN {info.iban}{info.bic ? <><br />BIC {info.bic}</> : null}<br />Référence : {reference}</p>
          </div>
        </Modal>
      )}
      {encaisser && (
        <Modal titre="Règlement reçu sur place" onClose={() => setEncaisser(null)} petit>
          <form className="formulaire" onSubmit={async (e) => {
            e.preventDefault();
            const montant = Number(String(encaisser.montant).replace(/\s/g, '').replace(',', '.'));
            const { error } = await supabase.rpc('encaisser_terrain', { p_facture: encaisser.facture, p_montant: montant, p_mode: encaisser.mode });
            if (error) return toast(error.message, 'erreur');
            toast('Règlement enregistré : le bureau est prévenu.'); setEncaisser(null); charger(); recharger?.(); signalerMaj();
          }}>
            <Champ label="Facture" large><select id="enc-t-facture" value={encaisser.facture} onChange={(e) => { const f = factures.find((x) => x.id === e.target.value); setEncaisser({ ...encaisser, facture: f.id, montant: String(f.reste).replace('.', ',') }); }}>{factures.filter((f) => f.reste > 0.01).map((f) => <option key={f.id} value={f.id}>{f.type === 'acompte' ? 'Acompte' : 'Solde'} : reste {eur(f.reste)}</option>)}</select></Champ>
            <Champ label="Montant reçu (TTC)"><input id="enc-t-montant" inputMode="decimal" value={encaisser.montant} onChange={(e) => setEncaisser({ ...encaisser, montant: e.target.value })} required /></Champ>
            <Champ label="Moyen de paiement"><select id="enc-t-mode" value={encaisser.mode} onChange={(e) => setEncaisser({ ...encaisser, mode: e.target.value })}>{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
            <p className="discret champ-large">Pour un chèque, prenez-le en photo dans « Photos et documents ». Le bureau reçoit une notification.</p>
            <div className="actions-bas"><Bouton type="submit">Enregistrer le règlement</Bouton></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** Attestation de fin de travaux signée par le client sur place (PDF ajouté aux documents et visible dans son espace) */
export function BlocFinTravaux({ c, nomClient, recharger }) {
  const toast = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState(nomClient || '');
  const [dateFin, setDateFin] = useState(() => new Date().toISOString().slice(0, 10));
  const [obs, setObs] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [signee, setSignee] = useState(null);
  const charger = () => supabase.from('pieces_jointes').select('id, created_at').eq('entite', 'chantier').eq('entite_id', c.id).eq('dossier', 'attestations').ilike('nom', 'Attestation de fin de travaux%').order('created_at', { ascending: false }).limit(1).then(({ data }) => setSignee(data?.[0] || null));
  useEffect(() => { charger(); }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (nomClient) setNom(nomClient); }, [nomClient]);
  if (!['planification', 'pose_en_cours', 'pose', 'reception', 'facturation', 'encaisse', 'cloture'].includes(c.etape)) return null;
  const signer = async (fichier) => {
    setEnvoi(true);
    try {
      await appelerFonction('documents', { action: 'fin_travaux', chantier_id: c.id, nom, date_fin: dateFin, observations: obs, signature: await enDataUrl(fichier) });
      toast('Attestation signée et ajoutée aux documents du client'); setOuvert(false); charger(); signalerMaj(); recharger?.();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="carte">
      <div className="carte-tete"><h2><ShieldCheck size={16} /> Attestation de fin de travaux</h2>{signee ? <Badge ton="vert">Signée</Badge> : <Badge>À faire signer</Badge>}</div>
      <p className="discret" style={{ marginTop: 0 }}>{signee ? `Signée le ${dateHeureFr(signee.created_at)}. Le PDF est dans les documents (visible par le client).` : 'Le client atteste que les travaux sont terminés. Utile pour les aides (MaPrimeRénov’, CEE) et la TVA réduite.'}</p>
      <div className="boutons-terrain">
        <Bouton variante={signee ? 'secondaire' : 'soleil'} icone={ShieldCheck} onClick={() => setOuvert(true)}>{signee ? 'Refaire signer' : 'Faire signer'}</Bouton>
        {signee && <Bouton variante="secondaire" icone={ExternalLink} onClick={() => ouvrirPj(signee.id)}>Voir le PDF</Bouton>}
      </div>
      {ouvert && (
        <Modal titre="Attestation de fin de travaux" onClose={() => setOuvert(false)} large>
          <Champ label="Nom du client signataire" large><input id="aft-nom" value={nom} onChange={(e) => setNom(e.target.value)} /></Champ>
          <Champ label="Date de fin des travaux"><input id="aft-date" type="date" value={dateFin} onChange={(e) => setDateFin(e.target.value)} /></Champ>
          <Champ label="Observations (facultatif)" large><textarea id="aft-obs" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} /></Champ>
          <p className="discret">« Je soussigné(e) {nom || '…'}, atteste que les travaux ont été réalisés et achevés le {dateFin.split('-').reverse().join('/')}. »</p>
          {envoi ? <p>Création de l’attestation…</p> : <PadSignature onValider={signer} libelle="Signer l’attestation" />}
        </Modal>
      )}
    </div>
  );
}
