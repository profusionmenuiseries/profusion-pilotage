import { useEffect, useMemo, useState } from 'react';
import { Search, X, Check } from 'lucide-react';
import { Modal, Bouton } from '../ui.jsx';
import { MOTIFS, NOM_MOTIF, chargerCatalogue, compatible, urlImageToile, libelleToile } from '../../lib/toiles.js';

/** Échantillon : image officielle importée, sinon teinte, sinon motif neutre avec la référence */
export function Echantillon({ toile, taille = 64 }) {
  const url = urlImageToile(toile?.image_chemin || toile?.image);
  const style = { width: taille, height: taille };
  if (url) return <img className="echantillon" src={url} alt={`${toile.nom} ${toile.reference}`} style={style} loading="lazy" />;
  return (
    <span className="echantillon echantillon-vide" style={{ ...style, background: toile?.teinte_hex || undefined }}>
      {!toile?.teinte_hex && <small>{toile?.reference}</small>}
    </span>
  );
}

/** Champ « Choisir une toile Dickson » du métré */
export function ChampToile({ valeur, onChange, application }) {
  const [ouvert, setOuvert] = useState(false);
  const t = valeur && typeof valeur === 'object' ? valeur : null;
  return (
    <div className="champ-toile">
      {t ? (
        <div className="toile-choisie">
          <Echantillon toile={t} taille={56} />
          <div><strong>{t.marque} {t.collection}</strong><span>{t.nom} – <b>{t.reference}</b>{t.laize ? ` · laize ${t.laize}` : ''}</span></div>
          <button type="button" className="lien" onClick={() => onChange('')} aria-label="Retirer la toile"><X size={16} /></button>
        </div>
      ) : valeur ? <p className="discret">Saisie libre : {String(valeur)}</p> : null}
      <Bouton variante="secondaire" onClick={() => setOuvert(true)}>{t ? 'Changer de toile' : 'Choisir une toile Dickson'}</Bouton>
      {ouvert && (
        <Modal titre="Choisir une toile" onClose={() => setOuvert(false)} large>
          <SelecteurToile application={application} actuelle={t} onChoisir={(x) => { onChange(x); setOuvert(false); }} />
        </Modal>
      )}
    </div>
  );
}

/** Bibliothèque visuelle : marque → collection → recherche / motif → toucher l'échantillon */
export function SelecteurToile({ application, actuelle, onChoisir }) {
  const [cat, setCat] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [marque, setMarque] = useState('Dickson');
  const [collectionId, setCollectionId] = useState(null);
  const [motif, setMotif] = useState('');
  const [recherche, setRecherche] = useState('');
  useEffect(() => { chargerCatalogue().then(setCat).catch((e) => setErreur(e.message)); }, []);

  const collections = useMemo(() => (cat?.collections || []).filter((c) => c.actif && c.marque === marque && compatible(c, application)), [cat, marque, application]);
  const nbParCollection = useMemo(() => {
    const n = {};
    for (const t of cat?.toiles || []) if (t.actif) n[t.collection_id] = (n[t.collection_id] || 0) + 1;
    return n;
  }, [cat]);
  useEffect(() => {
    if (!collections.length) return;
    const parDefaut = collections.find((c) => c.nom === actuelle?.collection) || collections.find((c) => nbParCollection[c.id]) || collections[0];
    setCollectionId((x) => (collections.some((c) => c.id === x) ? x : parDefaut.id));
  }, [collections, nbParCollection, actuelle]);

  const collection = collections.find((c) => c.id === collectionId);
  const toilesCollection = useMemo(() => (cat?.toiles || []).filter((t) => t.actif && t.collection_id === collectionId), [cat, collectionId]);
  const motifsPresents = MOTIFS.filter(([k]) => toilesCollection.some((t) => t.motif === k));
  const q = recherche.trim().toLowerCase();
  const liste = toilesCollection.filter((t) => (!motif || t.motif === motif) && (!q || `${t.reference} ${t.nom} ${t.couleur || ''}`.toLowerCase().includes(q)));
  const marques = [...new Set((cat?.collections || []).filter((c) => c.actif).map((c) => c.marque))];

  if (erreur) return <p className="texte-erreur">Catalogue indisponible : {erreur}</p>;
  if (!cat) return <p className="discret"><span className="rotation spin" /> Chargement du nuancier…</p>;
  const choisir = (t) => onChoisir({ marque: collection.marque, collection: collection.nom, reference: t.reference, nom: t.nom, laize: t.laize || null, image: t.image_chemin || null, teinte_hex: t.teinte_hex || null, motif: t.motif || null, toile_id: t.id });

  return (
    <div className="selecteur-toile">
      {marques.length > 1 && <div className="choix-boutons">{marques.map((m) => <button key={m} type="button" className={m === marque ? 'choisi' : ''} onClick={() => setMarque(m)}>{m}</button>)}</div>}
      <div className="choix-boutons collections-toile">
        {collections.map((c) => <button key={c.id} type="button" className={c.id === collectionId ? 'choisi' : ''} onClick={() => { setCollectionId(c.id); setMotif(''); }}>{c.nom} <small>{nbParCollection[c.id] || 0}</small></button>)}
      </div>
      <div className="recherche-toile">
        <Search size={16} />
        <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, référence ou couleur (ex. U793, Aloé, gris)" aria-label="Rechercher une toile" />
      </div>
      {motifsPresents.length > 0 && (
        <div className="puces-choix">
          <button type="button" className={!motif ? 'choisi' : ''} onClick={() => setMotif('')}>Tous</button>
          {motifsPresents.map(([k, n]) => <button key={k} type="button" className={motif === k ? 'choisi' : ''} onClick={() => setMotif(motif === k ? '' : k)}>{n}</button>)}
        </div>
      )}
      {!toilesCollection.length ? (
        <p className="discret">Aucune référence n’est encore chargée pour {collection ? `${collection.marque} ${collection.nom}` : 'cette collection'}. L’administrateur l’importe depuis le fichier catalogue Dickson (Paramètres › Catalogue de toiles).</p>
      ) : (
        <div className="grille-toiles">
          {liste.map((t) => (
            <button key={t.id} type="button" className={`vignette-toile ${actuelle?.toile_id === t.id || (actuelle?.reference === t.reference && actuelle?.collection === collection?.nom) ? 'choisie' : ''}`} onClick={() => choisir(t)}>
              <Echantillon toile={t} taille={86} />
              <strong>{t.nom}</strong>
              <span>{t.reference}{t.laize ? ` · ${t.laize}` : ''}</span>
              {(t.motif || t.couleur) && <small>{[NOM_MOTIF[t.motif], t.couleur].filter(Boolean).join(' · ')}</small>}
              {actuelle?.toile_id === t.id && <Check size={16} className="coche" />}
            </button>
          ))}
          {!liste.length && <p className="discret">Aucune toile ne correspond.</p>}
        </div>
      )}
    </div>
  );
}

export { libelleToile };
