// Accueil : les rapports et photos du jour (une vingtaine), chacun s'ouvre en fenêtre
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, ClipboardCheck, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { heureFr, dateFr, nomComplet, ajouterJours } from '../lib/format.js';
import { Badge, useToast } from './ui.jsx';
import { FicheCR } from '../pages/ComptesRendus.jsx';

const estImage = (p) => /^image\//.test(p.mime || '') || /\.(jpe?g|png|webp|heic|gif)$/i.test(p.nom || '');
const auteur = (u) => (u ? nomComplet(u) : 'Équipe');
const initiales = (u) => `${u?.prenom?.[0] || ''}${u?.nom?.[0] || ''}`.toUpperCase() || '?';

export default function JourneeTerrain() {
  const { parId, estGestion, profil } = useAuth();
  const toast = useToast();
  const [fiche, setFiche] = useState(null);
  const [vue, setVue] = useState(null); // index de la photo ouverte
  const [urls, setUrls] = useState({});
  const { data, recharger } = useDonnees(async () => {
    const charger = async (depuis) => {
      const [crs, pjs] = await Promise.all([
        q(supabase.from('comptes_rendus').select('*, chantiers(id, numero, intitule, clients(nom, prenom)), sav(id, numero), evenements(titre)').gte('created_at', depuis.toISOString()).order('created_at', { ascending: false }).limit(20)),
        q(supabase.from('pieces_jointes').select('id, entite, entite_id, chemin, nom, mime, auteur_id, created_at').in('entite', ['chantier', 'compte_rendu', 'sav']).gte('created_at', depuis.toISOString()).order('created_at', { ascending: false }).limit(80)),
      ]);
      return { crs, photos: pjs.filter(estImage).slice(0, 20) };
    };
    const auj = new Date(); auj.setHours(0, 0, 0, 0);
    let r = await charger(auj); let periode = 'du jour';
    if (!r.crs.length && !r.photos.length) { r = await charger(ajouterJours(auj, -3)); periode = 'des derniers jours'; }
    // Dossier de chaque photo (une photo de rapport renvoie au dossier du rapport)
    const idsCr = [...new Set(r.photos.filter((p) => p.entite === 'compte_rendu').map((p) => p.entite_id))].filter((id) => !r.crs.some((c) => c.id === id));
    const autresCr = idsCr.length ? await q(supabase.from('comptes_rendus').select('id, chantier_id, sav_id, chantiers(id, numero, clients(nom, prenom))').in('id', idsCr)) : [];
    const idsCh = [...new Set(r.photos.filter((p) => p.entite === 'chantier').map((p) => p.entite_id))];
    const chs = idsCh.length ? await q(supabase.from('chantiers').select('id, numero, clients(nom, prenom)').in('id', idsCh)) : [];
    return { ...r, periode, crParId: Object.fromEntries([...r.crs, ...autresCr].map((c) => [c.id, c])), chParId: Object.fromEntries(chs.map((c) => [c.id, c])) };
  }, []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);
  useEffect(() => {
    const chemins = (data?.photos || []).map((p) => p.chemin);
    if (!chemins.length) return;
    supabase.storage.from('documents').createSignedUrls(chemins, 3600).then(({ data: s }) => { if (s) setUrls(Object.fromEntries(s.map((x) => [x.path, x.signedUrl]))); });
  }, [data]);
  // Flèches du clavier dans la visionneuse
  useEffect(() => {
    if (vue === null) return;
    const n = data?.photos.length || 0;
    const f = (e) => { if (e.key === 'ArrowRight') setVue((v) => (v + 1) % n); else if (e.key === 'ArrowLeft') setVue((v) => (v - 1 + n) % n); else if (e.key === 'Escape') setVue(null); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [vue, data]);

  const dossierDe = useMemo(() => (p) => {
    if (!data) return null;
    if (p.entite === 'chantier') return data.chParId[p.entite_id];
    if (p.entite === 'compte_rendu') return data.crParId[p.entite_id]?.chantiers || null;
    return null;
  }, [data]);
  if (!data || (!data.crs.length && !data.photos.length)) return null;
  const nomClient = (c) => [c?.clients?.prenom, c?.clients?.nom].filter(Boolean).join(' ');
  const decider = async (cr, statut, commentaire) => {
    try { await q(supabase.from('comptes_rendus').update({ statut, valide_par: profil.id, valide_le: new Date().toISOString(), commentaire_validation: commentaire || null }).eq('id', cr.id)); toast(statut === 'valide' ? 'Compte rendu validé' : 'Renvoyé pour correction'); setFiche(null); recharger(); }
    catch (e) { toast(e.message, 'erreur'); }
  };
  const p = vue !== null ? data.photos[vue] : null;
  const dp = p ? dossierDe(p) : null;

  return (
    <section className="bloc jt">
      <header className="bloc-tete">
        <ClipboardCheck size={18} aria-hidden="true" />
        <div><h2>Rapports et photos {data.periode}</h2><p>{data.crs.length} rapport{data.crs.length > 1 ? 's' : ''}, {data.photos.length} photo{data.photos.length > 1 ? 's' : ''} : cliquez pour ouvrir.</p></div>
        <Link to="/comptes-rendus" className="bloc-lien">Tout voir</Link>
      </header>
      <div className="bloc-corps">
      {data.crs.length > 0 && (
        <div className="jt-rapports">
          {data.crs.map((c) => (
            <button key={c.id} type="button" className="jt-rapport" onClick={() => setFiche(c)}>
              <span className="jt-av">{initiales(parId[c.auteur_id])}</span>
              <span className="jt-corps">
                <strong>{c.chantiers ? `${nomClient(c.chantiers) || c.chantiers.intitule} · ${c.chantiers.numero}` : c.sav ? `SAV ${c.sav.numero}` : c.evenements?.titre || 'Intervention'}</strong>
                <small>{auteur(parId[c.auteur_id])} · {data.periode === 'du jour' ? heureFr(c.created_at) : dateFr(c.created_at)} — {c.travaux_realises.slice(0, 90)}</small>
              </span>
              <span className="jt-badges">
                {c.termine ? <Badge ton="vert">Terminé</Badge> : <Badge ton="orange">Reste à faire</Badge>}
                {c.checklist?.client_absent && <Badge ton="orange">PV à signer</Badge>}
                {c.solde === 'non_recupere' && <Badge ton="rouge">Solde à relancer</Badge>}
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      )}
      {data.photos.length > 0 && (
        <div className="jt-photos" aria-label="Photos">
          {data.photos.map((ph, i) => (
            <button key={ph.id} type="button" className="jt-photo" onClick={() => setVue(i)} title={nomClient(dossierDe(ph)) || ph.nom}>
              {urls[ph.chemin] ? <img src={urls[ph.chemin]} alt={ph.nom} loading="lazy" /> : <Camera size={20} />}
              <span>{nomClient(dossierDe(ph)) || dossierDe(ph)?.numero || '—'}</span>
            </button>
          ))}
        </div>
      )}

      </div>
      {fiche && <FicheCR cr={fiche} parId={parId} peutValider={estGestion} onClose={() => setFiche(null)} onDecider={decider} />}
      {p && (
        <div className="jt-visionneuse" role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setVue(null)}>
          <div className="jt-v-cadre" onClick={(e) => e.stopPropagation()}>
            <button className="jt-v-fermer" onClick={() => setVue(null)} aria-label="Fermer"><X size={22} /></button>
            {data.photos.length > 1 && <button className="jt-v-nav gauche" onClick={() => setVue((v) => (v - 1 + data.photos.length) % data.photos.length)} aria-label="Photo précédente"><ChevronLeft size={28} /></button>}
            {urls[p.chemin] ? <img src={urls[p.chemin]} alt={p.nom} /> : <div className="jt-v-attente">Chargement…</div>}
            {data.photos.length > 1 && <button className="jt-v-nav droite" onClick={() => setVue((v) => (v + 1) % data.photos.length)} aria-label="Photo suivante"><ChevronRight size={28} /></button>}
            <div className="jt-v-legende">
              <span><strong>{nomClient(dp) || p.nom}</strong>{dp?.numero ? ` · ${dp.numero}` : ''} — {auteur(parId[p.auteur_id])}, {dateFr(p.created_at)} à {heureFr(p.created_at)}</span>
              <span className="jt-v-pos">{vue + 1} / {data.photos.length}</span>
              {dp?.id && <Link to={`/chantiers/${dp.id}`} onClick={() => setVue(null)}>Ouvrir le dossier</Link>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
