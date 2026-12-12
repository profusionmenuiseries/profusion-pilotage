import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, FileSpreadsheet, ImagePlus, Trash2, Search } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { Bouton, Badge, Champ, Modal, Chargement, useToast, useConfirm } from '../components/ui.jsx';
import { Echantillon } from '../components/metre/Toiles.jsx';
import { MOTIFS, NOM_MOTIF, APPLICATIONS, chargerCatalogue } from '../lib/toiles.js';

const sansAccent = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/** Motif à partir du libellé du fichier fournisseur */
export function motifDepuis(texte) {
  const t = sansAccent(texte);
  if (!t) return null;
  if (/fantaisie/.test(t)) return 'rayures_fantaisie';
  if (/rayure|stripe|raye/.test(t)) return 'rayures_classiques';
  if (/chine|tweed/.test(t)) return 'chines_tweed';
  if (/pique/.test(t)) return 'piques';
  if (/link/.test(t)) return 'link';
  if (/flamme/.test(t)) return 'flammes';
  if (/switch/.test(t)) return 'switch';
  if (/jacquard/.test(t)) return 'jacquard';
  if (/uni|plain/.test(t)) return 'unis';
  return null;
}
/** Colonnes reconnues dans un catalogue CSV / Excel */
const COLONNES = {
  marque: /^marque|^fabricant|^brand/, collection: /^collection|^gamme|^range/, reference: /^ref|^code|^article/, nom: /^nom|^designation|^libelle|^name|^coloris$/,
  couleur: /^couleur|dominante|^color/, motif: /^motif|^dessin|^famille|^design|^pattern/, laize: /^laize|^largeur|^width/, teinte_hex: /^hex|^teinte/, actif: /^actif|^statut|^disponib/,
};
export function lireLignesCatalogue(lignes) {
  if (!lignes.length) return [];
  const entetes = Object.keys(lignes[0]);
  const col = {};
  for (const [k, re] of Object.entries(COLONNES)) col[k] = entetes.find((h) => re.test(sansAccent(h)) && !Object.values(col).includes(h));
  return lignes.map((l) => {
    const val = (k) => (col[k] ? String(l[col[k]] ?? '').trim() : '');
    const statut = sansAccent(val('actif'));
    return {
      marque: val('marque') || 'Dickson', collection: val('collection'), reference: val('reference').replace(/^ORC\s+/i, '').replace(/\s+\d{3}$/, ''), nom: val('nom'),
      couleur: val('couleur') || null, motif: motifDepuis(val('motif')) || null, laize: val('laize') || null,
      teinte_hex: /^#?[0-9a-f]{6}$/i.test(val('teinte_hex')) ? `#${val('teinte_hex').replace('#', '')}` : null,
      actif: !/arret|stop|non|false|0|discontinu/.test(statut),
    };
  }).filter((x) => x.reference && x.nom && x.collection);
}

export default function CatalogueToiles() {
  const toast = useToast();
  const confirmer = useConfirm();
  const [cols, setCols] = useState(null);
  const [toiles, setToiles] = useState([]);
  const [colId, setColId] = useState(null);
  const [filtre, setFiltre] = useState('');
  const [voirArretees, setVoirArretees] = useState(false);
  const [ajout, setAjout] = useState(null);
  const [nouvelleCol, setNouvelleCol] = useState(null);
  const [imp, setImp] = useState(null); // aperçu d'import
  const [envoi, setEnvoi] = useState('');

  const charger = useCallback(async () => {
    const c = await q(supabase.from('toiles_collections').select('*').order('marque').order('ordre'));
    setCols(c); setColId((x) => x || c[0]?.id || null);
  }, []);
  const chargerToiles = useCallback(async () => {
    if (!colId) return;
    setToiles(await q(supabase.from('toiles').select('*').eq('collection_id', colId).order('reference').limit(5000)));
  }, [colId]);
  useEffect(() => { charger(); }, [charger]);
  useEffect(() => { chargerToiles(); }, [chargerToiles]);
  const fini = () => { chargerCatalogue({ forcer: true }).catch(() => {}); chargerToiles(); charger(); };

  const col = cols?.find((c) => c.id === colId);
  const visibles = useMemo(() => { const f = sansAccent(filtre); return toiles.filter((t) => (voirArretees || t.actif) && (!f || sansAccent(`${t.reference} ${t.nom} ${t.couleur || ''}`).includes(f))); }, [toiles, filtre, voirArretees]);

  const majCol = async (patch) => { try { await q(supabase.from('toiles_collections').update(patch).eq('id', col.id)); setCols((l) => l.map((c) => (c.id === col.id ? { ...c, ...patch } : c))); chargerCatalogue({ forcer: true }).catch(() => {}); } catch (e) { toast(e.message, 'erreur'); } };
  const majToile = async (t, patch) => { try { await q(supabase.from('toiles').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', t.id)); setToiles((l) => l.map((x) => (x.id === t.id ? { ...x, ...patch } : x))); chargerCatalogue({ forcer: true }).catch(() => {}); } catch (e) { toast(e.message, 'erreur'); } };
  const supprimer = async (t) => {
    if (!(await confirmer(`Supprimer ${t.reference} ${t.nom} du catalogue ? Les métrés qui l’utilisent la gardent (copie enregistrée). Pour un coloris arrêté, préférez « Arrêtée ».`, { danger: true, libelle: 'Supprimer' }))) return;
    try { await q(supabase.from('toiles').delete().eq('id', t.id)); fini(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const envoyerImage = async (t, fichier) => {
    const ext = (fichier.name.split('.').pop() || 'jpg').toLowerCase();
    const chemin = `${t.collection_id}/${t.reference.replace(/[^\w-]/g, '_')}.${ext}`;
    const { error } = await supabase.storage.from('toiles').upload(chemin, fichier, { upsert: true, contentType: fichier.type });
    if (error) throw new Error(error.message);
    await q(supabase.from('toiles').update({ image_chemin: `${chemin}?v=${Date.now()}`.split('?')[0], updated_at: new Date().toISOString() }).eq('id', t.id));
  };
  /** Images officielles : le nom du fichier contient la référence (ex. U793.jpg, ORC_U793_120.jpg) */
  const importerImages = async (fichiers) => {
    let ok = 0; const inconnus = [];
    const refs = [...toiles].sort((a, b) => b.reference.length - a.reference.length);
    for (const [i, f] of fichiers.entries()) {
      setEnvoi(`Image ${i + 1} / ${fichiers.length}…`);
      const nom = f.name.replace(/\.\w+$/, '').toUpperCase();
      const t = refs.find((x) => new RegExp(`(^|[^A-Z0-9])${x.reference.toUpperCase().replace(/[^\w]/g, '.')}([^A-Z0-9]|$)`).test(nom));
      if (!t) { inconnus.push(f.name); continue; }
      try { await envoyerImage(t, f); ok += 1; } catch (e) { inconnus.push(`${f.name} (${e.message})`); }
    }
    setEnvoi('');
    toast(`${ok} image(s) importée(s)${inconnus.length ? ` · ${inconnus.length} sans référence correspondante` : ''}`, inconnus.length && !ok ? 'erreur' : undefined);
    if (inconnus.length) console.info('Images non rattachées :', inconnus);
    fini();
  };
  const lireCatalogue = async (fichier) => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await fichier.arrayBuffer(), { type: 'array' });
      const lignes = lireLignesCatalogue(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' }));
      if (!lignes.length) throw new Error('Aucune ligne reconnue : il faut au moins les colonnes Collection, Référence et Nom.');
      const parCol = {};
      for (const l of lignes) (parCol[`${l.marque} ${l.collection}`] ||= []).push(l);
      setImp({ nom: fichier.name, lignes, parCol, desactiver: false });
    } catch (e) { toast(e.message, 'erreur'); }
  };
  const importer = async () => {
    try {
      let n = 0;
      for (const [cle, lignes] of Object.entries(imp.parCol)) {
        const { marque, collection } = lignes[0];
        setEnvoi(`Import de ${cle}…`);
        let c = cols.find((x) => sansAccent(x.marque) === sansAccent(marque) && sansAccent(x.nom) === sansAccent(collection));
        if (!c) c = await q(supabase.from('toiles_collections').insert({ marque, nom: collection }).select().single());
        const vues = new Set();
        const lots = lignes.filter((l) => { const k = l.reference.toUpperCase(); if (vues.has(k)) return false; vues.add(k); return true; })
          .map(({ marque: _m, collection: _c, ...l }) => ({ ...l, collection_id: c.id, source: `Import ${imp.nom}`, updated_at: new Date().toISOString() }));
        for (let i = 0; i < lots.length; i += 300) await q(supabase.from('toiles').upsert(lots.slice(i, i + 300), { onConflict: 'collection_id,reference' }));
        // Mise à jour d'une collection : les références absentes du fichier passent « arrêtées » (jamais supprimées)
        if (imp.desactiver) {
          const { data: existantes } = await supabase.from('toiles').select('id, reference').eq('collection_id', c.id);
          const absentes = (existantes || []).filter((x) => !vues.has(x.reference.toUpperCase())).map((x) => x.id);
          if (absentes.length) await q(supabase.from('toiles').update({ actif: false }).in('id', absentes));
        }
        n += lots.length;
      }
      setEnvoi(''); setImp(null); toast(`${n} référence(s) importée(s) ou mises à jour`); fini();
    } catch (e) { setEnvoi(''); toast(e.message, 'erreur'); }
  };
  const ajouter = async () => {
    try { await q(supabase.from('toiles').insert({ ...ajout, motif: ajout.motif || null, collection_id: col.id, source: 'Saisie manuelle' })); setAjout(null); fini(); } catch (e) { toast(e.message, 'erreur'); }
  };
  const creerCol = async () => {
    try { const c = await q(supabase.from('toiles_collections').insert({ marque: nouvelleCol.marque || 'Dickson', nom: nouvelleCol.nom }).select().single()); setNouvelleCol(null); setColId(c.id); charger(); } catch (e) { toast(e.message, 'erreur'); }
  };

  if (!cols) return <Chargement />;
  return (
    <div className="pile">
      <div className="carte">
        <div className="carte-tete"><h2>Catalogue de toiles</h2>
          <div className="page-actions">
            <label className="btn btn-secondaire"><FileSpreadsheet size={16} /> Importer un catalogue (Excel / CSV)<input type="file" accept=".xlsx,.xls,.csv,.ods" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) lireCatalogue(f); }} /></label>
            <Bouton variante="secondaire" icone={Plus} onClick={() => setNouvelleCol({ marque: 'Dickson', nom: '' })}>Collection</Bouton>
          </div>
        </div>
        <p className="discret">Fichier attendu : une ligne par toile, avec les colonnes <b>Collection</b>, <b>Référence</b>, <b>Nom</b> et, si possible, Couleur, Motif (uni, rayures classiques / fantaisie, chiné, tweed, piqué, link, flammé, switch, jacquard), Laize, Statut (« arrêtée »). Chaque collection reste séparée. Les métrés gardent la toile choisie même si elle est retirée du catalogue.</p>
        <p className="discret">Synchronisation automatique : Dickson ne met pas de flux public à disposition. Dès qu’un flux ou une API autorisés seront fournis, ils pourront remplacer l’import de fichier.</p>
        <div className="choix-boutons collections-toile">
          {cols.map((c) => <button key={c.id} type="button" className={c.id === colId ? 'choisi' : ''} onClick={() => setColId(c.id)}>{c.marque} {c.nom}{!c.actif ? ' (inactive)' : ''}</button>)}
        </div>
      </div>

      {col && (
        <div className="carte">
          <div className="carte-tete"><h2>{col.marque} {col.nom}</h2><Badge>{toiles.filter((t) => t.actif).length} active(s) · {toiles.filter((t) => !t.actif).length} arrêtée(s)</Badge></div>
          <div className="formulaire">
            <div className="champ champ-large"><span className="champ-label">Produits compatibles (selon la documentation du fabricant)</span>
              <div className="puces-choix">{APPLICATIONS.map(([k, n]) => { const on = (col.applications || []).includes(k); return <button key={k} type="button" className={on ? 'choisi' : ''} onClick={() => majCol({ applications: on ? col.applications.filter((x) => x !== k) : [...(col.applications || []), k] })}>{n}</button>; })}</div>
              {!(col.applications || []).length && <small className="discret">Non renseigné : la collection est proposée pour tous les produits à toile.</small>}
            </div>
            <Champ label="Laizes disponibles"><input defaultValue={col.laizes || ''} onBlur={(e) => e.target.value !== (col.laizes || '') && majCol({ laizes: e.target.value || null })} placeholder="Ex. : 120, 165, 200, 250, 320 cm" /></Champ>
            <div className="champ"><span className="champ-label">Collection</span><div className="choix-boutons"><button type="button" className={col.actif ? 'choisi' : ''} onClick={() => majCol({ actif: true })}>Active</button><button type="button" className={!col.actif ? 'choisi' : ''} onClick={() => majCol({ actif: false })}>Inactive</button></div></div>
          </div>
          <div className="page-actions" style={{ justifyContent: 'flex-start', margin: '10px 0' }}>
            <Bouton icone={Plus} variante="secondaire" onClick={() => setAjout({ reference: '', nom: '', couleur: '', motif: '', laize: '' })}>Ajouter une référence</Bouton>
            <label className="btn btn-secondaire"><ImagePlus size={16} /> Importer les images officielles<input type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importerImages(f); }} /></label>
            {envoi && <span className="discret">{envoi}</span>}
          </div>
          <p className="discret">Images : le nom de chaque fichier doit contenir la référence (ex. « U793.jpg »). N’importez que des visuels dont l’usage est autorisé par le fabricant.</p>
          <div className="recherche-toile"><Search size={16} /><input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Rechercher une référence, un nom…" aria-label="Rechercher" /></div>
          <label className="discret" style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}><input type="checkbox" checked={voirArretees} onChange={(e) => setVoirArretees(e.target.checked)} /> Afficher les références arrêtées</label>
          <div className="table-toiles">
            {visibles.map((t) => (
              <div key={t.id} className={`ligne-toile ${t.actif ? '' : 'arretee'}`}>
                <label className="echantillon-maj" title="Remplacer l’image"><Echantillon toile={t} taille={48} /><input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await envoyerImage(t, f); fini(); } catch (er) { toast(er.message, 'erreur'); } }} /></label>
                <b>{t.reference}</b>
                <input defaultValue={t.nom} onBlur={(e) => e.target.value && e.target.value !== t.nom && majToile(t, { nom: e.target.value })} aria-label="Nom" />
                <select value={t.motif || ''} onChange={(e) => majToile(t, { motif: e.target.value || null })} aria-label="Motif"><option value="">Motif ?</option>{MOTIFS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
                <input defaultValue={t.couleur || ''} onBlur={(e) => e.target.value !== (t.couleur || '') && majToile(t, { couleur: e.target.value || null })} placeholder="Couleur" aria-label="Couleur dominante" />
                <input defaultValue={t.laize || ''} onBlur={(e) => e.target.value !== (t.laize || '') && majToile(t, { laize: e.target.value || null })} placeholder="Laize" aria-label="Laize" className="court" />
                <button type="button" className={`pastille-etat ${t.actif ? 'ok' : ''}`} onClick={() => majToile(t, { actif: !t.actif })}>{t.actif ? 'Disponible' : 'Arrêtée'}</button>
                <Bouton taille="petit" variante="fantome" icone={Trash2} onClick={() => supprimer(t)} aria-label={`Supprimer ${t.reference}`} />
              </div>
            ))}
            {!visibles.length && <p className="discret">Aucune référence. Importez le fichier catalogue de la collection ou ajoutez les références une à une.</p>}
          </div>
        </div>
      )}

      {ajout && (
        <Modal titre={`Nouvelle référence — ${col.marque} ${col.nom}`} onClose={() => setAjout(null)}>
          <div className="formulaire">
            <Champ label="Référence officielle *"><input value={ajout.reference} onChange={(e) => setAjout({ ...ajout, reference: e.target.value.trim() })} placeholder="Ex. : U793" /></Champ>
            <Champ label="Nom commercial *"><input value={ajout.nom} onChange={(e) => setAjout({ ...ajout, nom: e.target.value })} placeholder="Ex. : Aloé Link" /></Champ>
            <Champ label="Motif"><select value={ajout.motif} onChange={(e) => setAjout({ ...ajout, motif: e.target.value })}><option value="">—</option>{MOTIFS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ>
            <Champ label="Couleur dominante"><input value={ajout.couleur} onChange={(e) => setAjout({ ...ajout, couleur: e.target.value })} /></Champ>
            <Champ label="Laize"><input value={ajout.laize} onChange={(e) => setAjout({ ...ajout, laize: e.target.value })} placeholder="120 cm" /></Champ>
          </div>
          <div className="actions-bas"><Bouton variante="secondaire" onClick={() => setAjout(null)}>Annuler</Bouton><Bouton disabled={!ajout.reference || !ajout.nom} onClick={ajouter}>Ajouter</Bouton></div>
        </Modal>
      )}
      {nouvelleCol && (
        <Modal titre="Nouvelle collection" onClose={() => setNouvelleCol(null)} petit>
          <div className="formulaire">
            <Champ label="Marque"><input value={nouvelleCol.marque} onChange={(e) => setNouvelleCol({ ...nouvelleCol, marque: e.target.value })} /></Champ>
            <Champ label="Nom de la collection"><input value={nouvelleCol.nom} onChange={(e) => setNouvelleCol({ ...nouvelleCol, nom: e.target.value })} /></Champ>
          </div>
          <div className="actions-bas"><Bouton variante="secondaire" onClick={() => setNouvelleCol(null)}>Annuler</Bouton><Bouton disabled={!nouvelleCol.nom} onClick={creerCol}>Créer</Bouton></div>
        </Modal>
      )}
      {imp && (
        <Modal titre={`Import : ${imp.nom}`} onClose={() => setImp(null)}>
          <p>{imp.lignes.length} référence(s) reconnue(s) :</p>
          <ul>{Object.entries(imp.parCol).map(([c, l]) => <li key={c}><b>{c}</b> : {l.length} référence(s){cols.some((x) => sansAccent(`${x.marque} ${x.nom}`) === sansAccent(c)) ? '' : ' — nouvelle collection'}</li>)}</ul>
          <p className="discret">Exemples : {imp.lignes.slice(0, 4).map((l) => `${l.reference} ${l.nom}${l.motif ? ` (${NOM_MOTIF[l.motif]})` : ''}`).join(' · ')}</p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={imp.desactiver} onChange={(e) => setImp({ ...imp, desactiver: e.target.checked })} /> Marquer « arrêtées » les références de ces collections absentes du fichier</label>
          <div className="actions-bas"><Bouton variante="secondaire" onClick={() => setImp(null)}>Annuler</Bouton><Bouton onClick={importer} disabled={!!envoi}>{envoi || 'Importer'}</Bouton></div>
        </Modal>
      )}
    </div>
  );
}
