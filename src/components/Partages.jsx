import { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Paperclip, Send, Trash2, Eraser, Check } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useDonnees } from '../lib/hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { dateHeureFr, dateFr, nomComplet } from '../lib/format.js';
import { DOSSIERS, ETAPE_LABEL } from '../lib/constantes.js';
import { Bouton, useToast, useConfirm, Avatar, Chargement, BoutonsPhotos } from './ui.jsx';

/* ---------- Commentaires (fil de discussion) ---------- */
export function Commentaires({ entite, id }) {
  const { profil, parId } = useAuth();
  const toast = useToast();
  const [texte, setTexte] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const { data, recharger } = useDonnees(() => q(supabase.from('commentaires').select('*').eq('entite', entite).eq('entite_id', id).order('created_at')), [entite, id]);
  const envoyer = async (e) => {
    e.preventDefault();
    if (!texte.trim()) return;
    setEnvoi(true);
    try {
      await q(supabase.from('commentaires').insert({ entite, entite_id: id, texte: texte.trim(), auteur_id: profil.id }));
      setTexte(''); recharger();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <div className="commentaires">
      {(data || []).length === 0 && <p className="discret">Aucun commentaire pour l'instant.</p>}
      {(data || []).map((c) => (
        <div key={c.id} className="commentaire">
          <Avatar p={parId[c.auteur_id]} taille={26} />
          <div>
            <div className="commentaire-meta"><strong>{nomComplet(parId[c.auteur_id])}</strong> · {dateHeureFr(c.created_at)}</div>
            <div className="commentaire-texte">{c.texte}</div>
          </div>
        </div>
      ))}
      <form onSubmit={envoyer} className="commentaire-form">
        <input id={`com-${entite}-${id}`} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ajouter un commentaire…" />
        <Bouton type="submit" icone={Send} chargement={envoi} aria-label="Envoyer" />
      </form>
    </div>
  );
}

/* ---------- Envoi de fichiers ---------- */
export async function televerser(fichier, { entite, id, dossier = 'photos', auteur }) {
  const ext = (fichier.name?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const chemin = `${entite}/${id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  let corps = fichier;
  if (fichier.type?.startsWith('image/') && fichier.size > 1_500_000) corps = await compresserImage(fichier);
  const { error } = await supabase.storage.from('documents').upload(chemin, corps, { contentType: corps.type || fichier.type, upsert: false });
  if (error) throw new Error("Échec de l'envoi du fichier : " + error.message);
  await q(supabase.from('pieces_jointes').insert({ entite, entite_id: id, chemin, nom: fichier.name || 'photo.jpg', mime: corps.type || fichier.type, taille: corps.size, dossier, auteur_id: auteur }));
  return chemin;
}

async function compresserImage(f) {
  try {
    const img = await createImageBitmap(f);
    const max = 1920, k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
    return new File([blob], (f.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return f; }
}

export function PiecesJointes({ entite, id, dossiers = ['photos', 'photos_avant', 'photos_apres', 'devis', 'plans', 'factures', 'pv_reception', 'autre'], dossierDefaut = 'photos', compact, partageable }) {
  const { profil } = useAuth();
  const toast = useToast();
  const confirmer = useConfirm();
  const [dossier, setDossier] = useState(dossierDefaut);
  const [envoi, setEnvoi] = useState(false);
  const [urls, setUrls] = useState({});
  const [apercu, setApercu] = useState(null);
  const refPhoto = useRef(); const refFichier = useRef();
  const { data, recharger, chargement } = useDonnees(() => q(supabase.from('pieces_jointes').select('*').eq('entite', entite).eq('entite_id', id).order('created_at', { ascending: false })), [entite, id]);

  useEffect(() => {
    const chemins = (data || []).map((d) => d.chemin);
    if (!chemins.length) return;
    supabase.storage.from('documents').createSignedUrls(chemins, 3600).then(({ data: s }) => {
      if (s) setUrls(Object.fromEntries(s.map((x) => [x.path, x.signedUrl])));
    });
  }, [data]);

  const envoyer = async (fichiers) => {
    if (!fichiers?.length) return;
    setEnvoi(true);
    try {
      for (const f of fichiers) await televerser(f, { entite, id, dossier, auteur: profil.id });
      toast(fichiers.length > 1 ? `${fichiers.length} fichiers ajoutés` : 'Fichier ajouté');
      recharger();
    } catch (e) { toast(e.message, 'erreur'); }
    setEnvoi(false);
  };
  const supprimer = async (pj) => {
    if (!(await confirmer(`Supprimer « ${pj.nom} » ?`, { danger: true, libelle: 'Supprimer' }))) return;
    try {
      await q(supabase.from('pieces_jointes').delete().eq('id', pj.id));
      await supabase.storage.from('documents').remove([pj.chemin]);
      recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };

  const groupes = {};
  (data || []).forEach((d) => { (groupes[d.dossier] ||= []).push(d); });

  return (
    <div className="pj">
      <div className="pj-barre">
        {dossiers.length > 1 && (
          <select value={dossier} onChange={(e) => setDossier(e.target.value)} aria-label="Dossier" id={`dossier-${entite}-${id}`}>
            {dossiers.map((d) => <option key={d} value={d}>{DOSSIERS[d]}</option>)}
          </select>
        )}
        <BoutonsPhotos libelle="Photo" disabled={envoi} onFichiers={(f) => envoyer(f)} />
        <Bouton variante="secondaire" icone={Paperclip} onClick={() => refFichier.current.click()} disabled={envoi}>Fichier</Bouton>
        <input ref={refFichier} type="file" accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,video/*" multiple hidden onChange={(e) => { envoyer([...e.target.files]); e.target.value = ''; }} />
      </div>
      {chargement && !data ? <Chargement /> : (data || []).length === 0 ? <p className="discret">Aucun document ni photo.</p> : (
        Object.entries(groupes).map(([g, items]) => (
          <div key={g} className="pj-groupe">
            {!compact && <div className="pj-groupe-titre">{DOSSIERS[g]} <span>({items.length})</span></div>}
            <div className="pj-grille">
              {items.map((pj) => (
                <div key={pj.id} className="pj-item">
                  {pj.mime?.startsWith('image/') && urls[pj.chemin] ? (
                    <button className="pj-vignette" onClick={() => setApercu(pj)} aria-label={`Voir ${pj.nom}`}><img src={urls[pj.chemin]} alt={pj.nom} loading="lazy" /></button>
                  ) : (
                    <a className="pj-fichier" href={urls[pj.chemin]} target="_blank" rel="noreferrer"><FileText size={22} /><span>{pj.nom}</span></a>
                  )}
                  <button className="pj-suppr" onClick={() => supprimer(pj)} aria-label="Supprimer"><Trash2 size={14} /></button>
                  {partageable && (
                    <label className="pj-partage" title="Visible dans l’espace client">
                      <input type="checkbox" checked={!!pj.partage_client} onChange={async (e) => {
                        try { await q(supabase.from('pieces_jointes').update({ partage_client: e.target.checked }).eq('id', pj.id)); recharger(); toast(e.target.checked ? 'Visible par le client' : 'Masqué au client'); }
                        catch (err) { toast(err.message, 'erreur'); }
                      }} /> client
                    </label>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}
      {apercu && (
        <div className="apercu" onClick={() => setApercu(null)}>
          <img src={urls[apercu.chemin]} alt={apercu.nom} />
          <span>{apercu.nom} · {dateHeureFr(apercu.created_at)} — toucher pour fermer</span>
        </div>
      )}
    </div>
  );
}

/* ---------- Signature client ---------- */
export function PadSignature({ onValider, libelle = 'Valider la signature' }) {
  const ref = useRef();
  const dessin = useRef(false);
  const [vide, setVide] = useState(true);
  useEffect(() => {
    const c = ref.current; const r = c.getBoundingClientRect();
    c.width = r.width * 2; c.height = r.height * 2;
    const ctx = c.getContext('2d'); ctx.scale(2, 2); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#1E2125';
  }, []);
  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e) => { dessin.current = true; const ctx = ref.current.getContext('2d'); ctx.beginPath(); ctx.moveTo(...pos(e)); ref.current.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!dessin.current) return; const ctx = ref.current.getContext('2d'); ctx.lineTo(...pos(e)); ctx.stroke(); setVide(false); };
  const up = () => { dessin.current = false; };
  const effacer = () => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); setVide(true); };
  const valider = () => ref.current.toBlob((b) => onValider(new File([b], 'signature.png', { type: 'image/png' })), 'image/png');
  return (
    <div className="signature">
      <canvas ref={ref} className="signature-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <div className="signature-actions">
        <Bouton variante="secondaire" icone={Eraser} onClick={effacer}>Effacer</Bouton>
        <Bouton icone={Check} onClick={valider} disabled={vide}>{libelle}</Bouton>
      </div>
    </div>
  );
}

/** Affiche une image stockée (signature, etc.) */
export function ImageStockee({ chemin, alt }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { if (chemin) supabase.storage.from('documents').createSignedUrl(chemin, 3600).then(({ data }) => setUrl(data?.signedUrl)); }, [chemin]);
  if (!chemin) return null;
  return url ? <img src={url} alt={alt} className="image-stockee" /> : <span className="discret">Chargement…</span>;
}

/** Historique des modifications (journal) — visible direction */
const LIBELLES_CHAMPS = {
  etape: 'Étape', prix_vente_ht: 'Prix de vente HT', taux_tva: 'TVA', achats_ht: 'Achats prévus', commercial_id: 'Commercial', responsable_id: 'Responsable',
  date_signature: 'Signature', date_devis: 'Date du devis', date_pose_prevue: 'Pose prévue', date_fin_reelle: 'Fin réelle', intitule: 'Intitulé', adresse: 'Adresse',
  code_postal: 'Code postal', ville: 'Ville', famille_produit: 'Produit', heures_prevues: 'Heures prévues', heures_reelles: 'Heures réelles', reserves: 'Réserves',
  nom: 'Nom', prenom: 'Prénom', telephone: 'Téléphone', email: 'E-mail', civilite: 'Civilité', societe: 'Société', code_externe: 'Code client ProDevis',
  titre: 'Titre', statut: 'Statut', echeance: 'Échéance', priorite: 'Priorité', description: 'Description', motif_perte: 'Motif de perte',
};
const TECHNIQUES = ['updated_at', 'etape_depuis', 'created_at', 'revelhome', 'devis_vues', 'devis_envoye_le', 'checklist_avant', 'checklist_apres', 'signature_client', 'est_demo'];
export function Historique({ table, id, ouvertParDefaut = false }) {
  const { parId, estReseau: estDirection } = useAuth();
  const [ouvert, setOuvert] = useState(ouvertParDefaut);
  const { data } = useDonnees(() => (estDirection && ouvert ? q(supabase.from('journal').select('*').eq('table_nom', table).eq('enregistrement_id', id).order('le', { ascending: false }).limit(50)) : Promise.resolve(null)), [table, id, estDirection, ouvert]);
  if (!estDirection) return null;
  const fmt = (k, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (/_id$/.test(k) && parId[v]) return nomComplet(parId[v]);
    if (k === 'etape') return ETAPE_LABEL[v] || v;
    if (/^date_/.test(k)) return dateFr(v);
    if (typeof v === 'number' && /_ht$|prix|montant/.test(k)) return `${v.toLocaleString('fr-FR')} €`;
    if (typeof v === 'object') return '…';
    return String(v).slice(0, 60);
  };
  const changements = (a, b) => (!a || !b ? [] : Object.keys(b).filter((k) => !TECHNIQUES.includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => ({ k, l: LIBELLES_CHAMPS[k] || k.replace(/_/g, ' '), av: fmt(k, a[k]), ap: fmt(k, b[k]) })));
  const lignes = (data || []).map((j) => ({ ...j, ch: j.action === 'modification' ? changements(j.avant, j.apres) : [] })).filter((j) => j.action !== 'modification' || j.ch.length);
  return (
    <details className="carte historique-repliable" open={ouvertParDefaut || undefined} onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary style={{ cursor: 'pointer', listStyle: 'revert' }}><h2 style={{ display: 'inline', fontSize: 'inherit' }}>Historique des modifications</h2> <span className="discret">(cliquer pour afficher)</span></summary>
      {ouvert && (
        <ul className="historique" style={{ marginTop: 10 }}>
          {data === null && <li className="discret">Chargement…</li>}
          {lignes.map((j) => (
            <li key={j.id} style={{ marginBottom: 8 }}>
              <span className="discret">{dateHeureFr(j.le)}</span> — <strong>{j.user_id ? nomComplet(parId[j.user_id]) : 'Synchronisation automatique'}</strong> : {j.action === 'modification' ? 'a modifié' : j.action}
              {j.ch.length > 0 && <ul style={{ margin: '4px 0 0 18px' }}>{j.ch.map((c) => <li key={c.k}>{c.l} : <span className="discret">{c.av}</span> → <strong>{c.ap}</strong></li>)}</ul>}
            </li>
          ))}
          {data && lignes.length === 0 && <li className="discret">Aucune modification enregistrée.</li>}
        </ul>
      )}
    </details>
  );
}
