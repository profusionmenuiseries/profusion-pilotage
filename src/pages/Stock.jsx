// Stock du dépôt : ce qu'on a en réserve (volets, moteurs, pièces SAV, chutes…), entrées, sorties vers un chantier ou un SAV, inventaire.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, PackagePlus, PackageMinus, ClipboardList, AlertTriangle, Boxes, History, Pencil, FileDown, ChevronRight, ChevronsUpDown, Archive, Undo2, Warehouse, ArrowRightLeft } from 'lucide-react';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { euro, dateHeureFr, dateFr, nomComplet, nombre } from '../lib/format.js';
import { EnTete, Bouton, Badge, Modal, Champ, Chargement, Erreur, Vide, Onglets, useToast, useConfirm } from '../components/ui.jsx';
import { ChoixChantier, useChantiers } from '../components/Formulaires.jsx';
import { NATURES, CATEGORIES_NATURE, classerArticle } from '../lib/natureArticle.js';
import { useDepots, GestionDepots, FormTransfert } from '../components/Depots.jsx';

const LIB_NATURE = Object.fromEntries(NATURES);
const num = (v) => Number(String(v ?? '').replace(',', '.')) || 0;

export default function Stock() {
  const { voitChiffres, estGestion, role, parId, parAgence } = useAuth();
  const gere = estGestion || role === 'administration';
  const [onglet, setOnglet] = useState('consommable');
  const [recherche, setRecherche] = useState('');
  const [cat, setCat] = useState('');
  const [alerte, setAlerte] = useState(false);
  const [article, setArticle] = useState(null);
  const [mvt, setMvt] = useState(null); // { a, type }
  const [importFacture, setImportFacture] = useState(null); // fichier PDF
  const [depot, setDepot] = useState(''); // filtre par dépôt ('' = tous)
  const [gestionDepots, setGestionDepots] = useState(false);
  const [transfert, setTransfert] = useState(null);
  const { depots, recharger: rechargerDepots } = useDepots();
  const nomDepot = Object.fromEntries(depots.map((d) => [d.id, d.nom]));
  const toast = useToast();
  const confirmer = useConfirm();
  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [articles, mouvements] = await Promise.all([
      q(supabase.from('stock_articles').select('*, fournisseurs(nom), chantiers(id, numero, intitule, clients(nom, prenom))').eq('actif', true).order('designation')),
      q(supabase.from('stock_mouvements').select('*, stock_articles(designation, unite), chantiers(id, numero, intitule, clients(nom, prenom))').order('created_at', { ascending: false }).limit(300)),
    ]);
    return { articles, mouvements };
  }, []);
  useEffect(() => { const f = () => recharger(); window.addEventListener('lms:maj', f); return () => window.removeEventListener('lms:maj', f); }, [recharger]);

  const tousArticles = parAgence(data?.articles || []);
  // Filtre par dépôt (« sans dépôt » = articles pas encore rattachés)
  const articles = !depot ? tousArticles : tousArticles.filter((a) => (depot === 'aucun' ? !a.depot_id : a.depot_id === depot));
  const bas = (a) => a.seuil_alerte !== null && a.seuil_alerte !== undefined && Number(a.quantite) <= Number(a.seuil_alerte);
  // Produit fournisseur sorti du stock (posé chez le client) : il disparaît de la liste, son historique reste dans « Mouvements »
  const sorti = (a) => (a.nature || 'consommable') === 'produit' && Number(a.quantite) <= 0;
  const nbSortis = articles.filter(sorti).length;
  const derniereSortie = (a) => (data?.mouvements || []).find((m) => m.article_id === a.id && m.type === 'sortie');
  // Retour en arrière : la dernière sortie est annulée (même quantité remise en stock, l'historique garde la trace)
  const remettre = async (a) => {
    try {
      const m = (await q(supabase.from('stock_mouvements').select('quantite, chantier_id, created_at').eq('article_id', a.id).eq('type', 'sortie').order('created_at', { ascending: false }).limit(1)))[0];
      const qte = Number(m?.quantite) > 0 ? Number(m.quantite) : 1;
      if (!(await confirmer(`Remettre « ${a.designation} » en stock (${nombre(qte)} ${a.unite || 'u'}) ? La sortie${m ? ` du ${dateFr(m.created_at)}` : ''} est annulée.`, { libelle: 'Remettre en stock' }))) return;
      await q(supabase.from('stock_mouvements').insert({ article_id: a.id, type: 'entree', quantite: qte, chantier_id: m?.chantier_id || a.chantier_id || null, motif: `Annulation de la sortie${m ? ` du ${dateFr(m.created_at)}` : ''} (erreur)` }));
      toast('Produit remis en stock'); recharger();
    } catch (e) { toast(e.message, 'erreur'); }
  };
  // Onglet « Archivés » : les produits posés chez le client (sortis du stock)
  const archives = onglet === 'archives';
  const nat = archives ? 'produit' : onglet;
  const liste = useMemo(() => articles.filter((a) => (a.nature || 'consommable') === nat && (archives ? sorti(a) : !sorti(a)) && (!cat || a.categorie === cat) && (!alerte || bas(a))
    && (!recherche || `${a.designation} ${a.reference || ''} ${a.emplacement || ''} ${a.fournisseurs?.nom || ''} ${a.chantiers?.clients?.nom || ''}`.toLowerCase().includes(recherche.toLowerCase()))), [articles, cat, alerte, recherche, onglet, depot]);
  // Regroupement par fournisseur (ou par client pour les produits)
  const groupes = useMemo(() => {
    const m = new Map();
    // Produits fournisseurs : regroupés par client (dossier) ; consommables et outillage : par fournisseur
    const cleDe = (a) => (nat === 'produit' ? (a.chantiers ? `${[a.chantiers.clients?.nom, a.chantiers.clients?.prenom].filter(Boolean).join(' ') || a.chantiers.intitule} · ${a.chantiers.numero}` : 'En réserve') : a.fournisseurs?.nom || 'Sans fournisseur');
    const fin = nat === 'produit' ? 'En réserve' : 'Sans fournisseur';
    liste.forEach((a) => { const k = cleDe(a); if (!m.has(k)) m.set(k, []); m.get(k).push(a); });
    return [...m.entries()].sort((x, y) => (x[0] === fin) - (y[0] === fin) || x[0].localeCompare(y[0]));
  }, [liste]);
  // Groupes repliés par défaut (menu déroulant par client / fournisseur) ; dépliés quand on cherche
  const [ouverts, setOuverts] = useState(() => new Set());
  const estOuvert = (k) => !!recherche || alerte || ouverts.has(`${onglet}|${k}`);
  const basculer = (k) => setOuverts((o) => { const n = new Set(o); const c = `${onglet}|${k}`; if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const toutOuvert = groupes.length > 0 && groupes.every(([k]) => ouverts.has(`${onglet}|${k}`));
  const nbNature = (n) => articles.filter((a) => (a.nature || 'consommable') === n && !sorti(a)).length;
  useEffect(() => { setCat(''); }, [onglet]);
  const nbBas = articles.filter((a) => bas(a) && !sorti(a)).length;
  const valeur = articles.reduce((s, a) => s + Math.max(0, Number(a.quantite)) * Number(a.prix_achat_ht || 0), 0);

  return (
    <div>
      <EnTete titre="Stock du dépôt" sousTitre="Ce qui est en réserve, ce qui sort pour les chantiers et les SAV, ce qu’il faut recommander.">
        {gere && <label className="btn btn-secondaire" style={{ cursor: 'pointer' }}><FileDown size={16} /> <span>Importer une facture ou un BL</span><input type="file" accept="application/pdf,.pdf,image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setImportFacture(f); }} /></label>}
        {gere && <Bouton variante="secondaire" icone={Warehouse} onClick={() => setGestionDepots(true)}>Dépôts{depots.length ? ` (${depots.length})` : ''}</Bouton>}
        {gere && <Bouton icone={Plus} onClick={() => setArticle({ nature: onglet === 'mouvements' ? 'consommable' : onglet === 'archives' ? 'produit' : onglet, depot_id: depot && depot !== 'aucun' ? depot : (depots.find((d) => d.principal)?.id || '') })}>Nouvel article</Bouton>}
      </EnTete>
      {gere && (
        <label className="depot-facture" style={{ marginBottom: 14 }}>
          <input type="file" accept="application/pdf,.pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setImportFacture(f); }} />
          <strong>Déposez ici une facture ou un bon de livraison (PDF, scan ou photo) : consommables, outillage ou produits reçus</strong>
          <span>Les articles sont lus ligne par ligne et classés automatiquement : vous vérifiez, puis tout entre en stock d’un clic, au bon prix d’achat.</span>
        </label>
      )}
      <div className="kpis kpis-bande" style={{ marginBottom: 14 }}>
        <div className="kpi"><span className="kpi-label">Articles suivis</span><span className="kpi-valeur">{articles.length - nbSortis}</span></div>
        <div className={`kpi ${nbBas ? 'kpi-rouge' : ''}`}><span className="kpi-label">À recommander</span><span className="kpi-valeur">{nbBas}</span><span className="kpi-detail">sous le seuil d’alerte</span></div>
        {voitChiffres && <div className="kpi"><span className="kpi-label">Valeur du stock</span><span className="kpi-valeur">{euro(valeur)}</span><span className="kpi-detail">au prix d’achat HT</span></div>}
      </div>
      <Onglets valeur={onglet} onChange={setOnglet} options={[...NATURES.map(([k, l]) => [k, l, nbNature(k)]), ['archives', 'Archivés', nbSortis], ['mouvements', 'Mouvements']]} />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {chargement && !data ? <Chargement /> : onglet !== 'mouvements' ? (
        <>
          <div className="filtres">
            <input className="recherche" placeholder="Rechercher : désignation, référence, emplacement…" value={recherche} onChange={(e) => setRecherche(e.target.value)} id="stock-recherche" />
            {depots.length > 0 && <select value={depot} onChange={(e) => setDepot(e.target.value)} aria-label="Dépôt" id="stock-depot"><option value="">Tous les dépôts</option>{depots.map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}<option value="aucun">Sans dépôt</option></select>}
            <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie" id="stock-cat"><option value="">Toutes catégories</option>{(CATEGORIES_NATURE[nat] || []).map((c) => <option key={c}>{c}</option>)}</select>
            {!archives && <button className={`tm-btn ${alerte ? 'actif' : ''}`} onClick={() => setAlerte((x) => !x)}><AlertTriangle size={15} /> À recommander{nbBas ? ` (${nbBas})` : ''}</button>}
            {groupes.length > 1 && <button className="tm-btn" onClick={() => setOuverts((o) => { const n = new Set(o); groupes.forEach(([k]) => (toutOuvert ? n.delete(`${onglet}|${k}`) : n.add(`${onglet}|${k}`))); return n; })}><ChevronsUpDown size={15} /> {toutOuvert ? 'Tout replier' : 'Tout déplier'}</button>}
          </div>
          {liste.length === 0 && archives ? <div className="carte"><Vide icone={Archive} titre="Aucun produit archivé" texte="Les produits fournisseurs sortis du stock (posés chez le client) arrivent ici. Une erreur ? Le bouton « Remettre en stock » les fait revenir." /></div> : liste.length === 0 ? <div className="carte"><Vide icone={Boxes} titre={nbNature(onglet) ? 'Aucun article ne correspond' : `Aucun article dans « ${LIB_NATURE[onglet]} »`} texte={nbNature(onglet) ? 'Modifiez la recherche ou les filtres.' : { consommable: 'Vis, chevilles, silicone, mousse, forets, rubans… : déposez une facture ou ajoutez-les à la main.', outillage: 'Visseuses, riveteuses, ciseaux, niveaux… : suivez votre parc d’outils.', produit: 'Volets, moteurs, portails, habillages reçus au dépôt, en attente de pose ou en réserve.' }[onglet]} action={gere ? <Bouton icone={Plus} onClick={() => setArticle({ nature: onglet })}>Nouvel article</Bouton> : null} /></div> : groupes.map(([four, l]) => (
            <div key={four} className={`stock-groupe ${estOuvert(four) ? 'ouvert' : ''}`}>
              <button type="button" className="stock-groupe-tete" onClick={() => basculer(four)} aria-expanded={estOuvert(four)}>
                <ChevronRight size={18} className="sg-chevron" />
                <strong>{four}</strong>
                <span className="sg-nb">{l.length} {nat === 'produit' ? `produit${l.length > 1 ? 's' : ''}` : `article${l.length > 1 ? 's' : ''}`}</span>
                {!estOuvert(four) && <span className="sg-apercu">{[...new Set(l.map((a) => a.designation.replace(/ — .*$/, '')))].slice(0, 2).join(' · ')}{l.length > 2 ? '…' : ''}</span>}
                {l.some(bas) && <Badge ton="orange">à recommander</Badge>}
                {voitChiffres && <span className="sg-val">{euro(l.reduce((s2, a) => s2 + Math.max(0, Number(a.quantite)) * Number(a.prix_achat_ht || 0), 0))}</span>}
              </button>
              {estOuvert(four) && <>
              {nat === 'produit' && l[0].chantiers && <div className="sg-lien"><Link to={`/chantiers/${l[0].chantiers.id}`}>Ouvrir le dossier du client</Link></div>}
            <div className="table-zone">
              <table>
                <thead><tr><th>Article</th><th>Catégorie</th><th>{nat === 'produit' ? 'Fournisseur' : 'Emplacement'}</th>{depots.length > 0 && <th>Dépôt</th>}<th className="num">En stock</th>{voitChiffres && <th className="num">Prix achat HT</th>}<th /></tr></thead>
                <tbody>{l.map((a) => (
                  <tr key={a.id} className={bas(a) ? 'stock-bas' : ''}>
                    <td><strong>{a.designation}</strong>{a.reference && <div className="discret">Réf. {a.reference}</div>}
                      {a.notes && a.notes.includes('\n') && <details className="stock-detail"><summary>{/^\d+(,\d+)? × /.test(a.notes) ? `Détail de la facture (${a.notes.split('\n').length} lignes)` : 'Caractéristiques'}</summary><ul>{a.notes.split('\n').map((x, i) => <li key={i}>{x}</li>)}</ul></details>}</td>
                    <td>{a.categorie || '—'}</td>
                    <td>{nat === 'produit' ? (a.fournisseurs?.nom || '—') : (a.emplacement || '—')}</td>
                    {depots.length > 0 && <td>{nomDepot[a.depot_id] || <span className="discret">—</span>}</td>}
                    <td className="num"><span className={`stock-qte ${bas(a) ? 'bas' : ''}`}>{nombre(a.quantite)} {a.unite}</span>{a.seuil_alerte !== null && a.seuil_alerte !== undefined && <div className="discret">seuil {nombre(a.seuil_alerte)}</div>}</td>
                    {voitChiffres && <td className="num">{a.prix_achat_ht ? euro(a.prix_achat_ht, true) : '—'}</td>}
                    {archives ? <td className="stock-actions">
                      {derniereSortie(a) && <div className="discret" style={{ marginBottom: 4 }}>Sorti le {dateFr(derniereSortie(a).created_at)}</div>}
                      {gere && <Bouton taille="petit" variante="secondaire" icone={Undo2} onClick={() => remettre(a)}>Remettre en stock</Bouton>}
                    </td> : <td className="stock-actions">
                      <Bouton taille="petit" variante="secondaire" icone={PackageMinus} onClick={() => setMvt({ a, type: 'sortie' })}>Sortie</Bouton>
                      <Bouton taille="petit" variante="secondaire" icone={PackagePlus} onClick={() => setMvt({ a, type: 'entree' })}>Entrée</Bouton>
                      {gere && <Bouton taille="petit" variante="fantome" icone={ClipboardList} onClick={() => setMvt({ a, type: 'inventaire' })} title="Corriger la quantité après comptage">Inventaire</Bouton>}
                      {gere && depots.length > 1 && Number(a.quantite) > 0 && <Bouton taille="petit" variante="fantome" icone={ArrowRightLeft} onClick={() => setTransfert(a)} title="Envoyer vers un autre dépôt">Transférer</Bouton>}
                      {gere && <Bouton taille="petit" variante="fantome" icone={Pencil} onClick={() => setArticle(a)} aria-label={`Modifier ${a.designation}`} />}
                    </td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
              </>}
            </div>
          ))}
        </>
      ) : (
        (data.mouvements || []).length === 0 ? <div className="carte"><Vide icone={History} titre="Aucun mouvement" texte="Les entrées, sorties et inventaires apparaîtront ici." /></div> : (
          <div className="table-zone">
            <table>
              <thead><tr><th>Date</th><th>Article</th><th>Mouvement</th><th>Pour</th><th>Par</th></tr></thead>
              <tbody>{parAgence(data.mouvements).map((m) => (
                <tr key={m.id}>
                  <td className="discret">{dateHeureFr(m.created_at)}</td>
                  <td>{m.stock_articles?.designation}</td>
                  <td><Badge ton={m.type === 'entree' ? 'vert' : m.type === 'sortie' ? 'orange' : 'info'}>{m.type === 'entree' ? '+' : m.type === 'sortie' ? '−' : '='} {nombre(m.quantite)} {m.stock_articles?.unite}</Badge>{m.motif && <div className="discret">{m.motif}</div>}</td>
                  <td>{m.chantiers ? <Link to={`/chantiers/${m.chantiers.id}`}>{[m.chantiers.clients?.prenom, m.chantiers.clients?.nom].filter(Boolean).join(' ') || m.chantiers.intitule}, {m.chantiers.numero}</Link> : '—'}</td>
                  <td>{nomComplet(parId[m.auteur_id])}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      )}
      {importFacture && <Modal titre="Mettre en stock depuis une facture ou un BL" onClose={() => setImportFacture(null)} large><ImportFactureStock fichier={importFacture} articles={articles} onFini={() => { setImportFacture(null); recharger(); }} /></Modal>}
      {article && <Modal titre={article.id ? `Modifier ${article.designation}` : 'Nouvel article'} onClose={() => setArticle(null)}><FormArticle article={article} depots={depots} onFini={() => { setArticle(null); recharger(); }} /></Modal>}
      {gestionDepots && <Modal titre="Dépôts" onClose={() => setGestionDepots(false)}><GestionDepots onChange={rechargerDepots} /></Modal>}
      {transfert && <Modal titre={`Transférer : ${transfert.designation}`} onClose={() => setTransfert(null)} petit><FormTransfert a={transfert} depots={depots} onFini={() => { setTransfert(null); recharger(); }} /></Modal>}
      {mvt && <Modal titre={{ entree: 'Entrée en stock', sortie: 'Sortie de stock', inventaire: 'Inventaire' }[mvt.type] + ` : ${mvt.a.designation}`} onClose={() => setMvt(null)} petit><FormMouvement a={mvt.a} type={mvt.type} onFini={() => { setMvt(null); recharger(); }} /></Modal>}
    </div>
  );
}

function FormArticle({ article, depots = [], onFini }) {
  const toast = useToast();
  const { data: fournisseurs } = useDonnees(() => q(supabase.from('fournisseurs').select('id, nom').order('nom')), []);
  const chantiers = useChantiers();
  const [f, setF] = useState(() => { const n = article.nature || 'consommable'; return { designation: '', reference: '', nature: n, categorie: CATEGORIES_NATURE[n][0], fournisseur_id: '', chantier_id: '', emplacement: '', unite: 'u', seuil_alerte: '', prix_achat_ht: '', notes: '', ...article, quantite: article.id ? String(Number(article.quantite) || 0).replace('.', ',') : '1' }; });
  const [envoi, setEnvoi] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const valider = async (e) => {
    e.preventDefault(); setEnvoi(true);
    const ligne = { designation: f.designation.trim(), reference: f.reference || null, nature: f.nature || 'consommable', chantier_id: f.nature === 'produit' ? f.chantier_id || null : null, categorie: f.categorie || null, fournisseur_id: f.fournisseur_id || null, ...(depots.length ? { depot_id: f.depot_id || null } : {}), emplacement: f.emplacement || null, unite: f.unite || 'u', seuil_alerte: f.seuil_alerte === '' || f.seuil_alerte === null ? null : num(f.seuil_alerte), prix_achat_ht: f.prix_achat_ht === '' || f.prix_achat_ht === null ? null : num(f.prix_achat_ht), notes: f.notes || null };
    try {
      if (article.id) {
        await q(supabase.from('stock_articles').update(ligne).eq('id', article.id));
        // Quantité corrigée à la main : enregistrée comme un inventaire (historique conservé)
        if (f.quantite !== '' && num(f.quantite) !== Number(article.quantite || 0)) await q(supabase.from('stock_mouvements').insert({ article_id: article.id, type: 'inventaire', quantite: num(f.quantite), motif: 'Quantité corrigée sur la fiche' }));
      } else {
        const [a] = await q(supabase.from('stock_articles').insert(ligne).select('id'));
        if (num(f.quantite) > 0) await q(supabase.from('stock_mouvements').insert({ article_id: a.id, type: 'entree', quantite: num(f.quantite), motif: 'Stock initial' }));
      }
      toast(article.id ? 'Article modifié' : 'Article ajouté'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  const archiver = async () => { try { await q(supabase.from('stock_articles').update({ actif: false }).eq('id', article.id)); toast('Article retiré du stock'); onFini(); } catch (err) { toast(err.message, 'erreur'); } };
  return (
    <form className="formulaire" onSubmit={valider}>
      <Champ label="Désignation *" large><input id="sa-des" value={f.designation} onChange={set('designation')} required placeholder="Ex. Moteur Somfy RS100 io" /></Champ>
      <Champ label="Référence"><input id="sa-ref" value={f.reference || ''} onChange={set('reference')} /></Champ>
      <Champ label="Nature"><select id="sa-nat" value={f.nature} onChange={(e) => setF({ ...f, nature: e.target.value, categorie: CATEGORIES_NATURE[e.target.value][0] })}>{NATURES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Champ>
      <Champ label="Catégorie"><select id="sa-cat" value={f.categorie || ''} onChange={set('categorie')}>{[...new Set([...(CATEGORIES_NATURE[f.nature] || []), ...(f.categorie ? [f.categorie] : [])])].map((c) => <option key={c}>{c}</option>)}</select></Champ>
      {f.nature === 'produit' && <Champ label="Reçu pour le dossier" large aide="Laissez vide si le produit est en réserve"><ChoixChantier id="sa-ch" value={f.chantier_id || ''} onChange={(v) => setF({ ...f, chantier_id: v })} chantiers={chantiers} vide="— En réserve —" /></Champ>}
      <Champ label="Fournisseur"><select id="sa-four" value={f.fournisseur_id || ''} onChange={set('fournisseur_id')}><option value="">—</option>{(fournisseurs || []).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></Champ>
      {depots.length > 0 && <Champ label="Dépôt"><select id="sa-depot" value={f.depot_id || ''} onChange={set('depot_id')}><option value="">—</option>{depots.map((d) => <option key={d.id} value={d.id}>{d.nom}</option>)}</select></Champ>}
      <Champ label="Emplacement au dépôt"><input id="sa-empl" value={f.emplacement || ''} onChange={set('emplacement')} placeholder="Ex. Rayonnage B2" /></Champ>
      <Champ label="Unité"><select id="sa-unite" value={f.unite} onChange={set('unite')}>{[['u', 'pièce'], ['m', 'mètre'], ['m²', 'm²'], ['lot', 'lot'], ['boîte', 'boîte'], ['rouleau', 'rouleau']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Champ>
      <Champ label={article.id ? 'Quantité en stock' : 'Quantité reçue / en stock *'} aide={article.id ? 'Modifiez-la si le comptage ne correspond pas' : null}><input id="sa-qte" inputMode="decimal" value={f.quantite} onChange={set('quantite')} required={!article.id} /></Champ>
      <Champ label="Seuil d’alerte" aide="Prévenir quand il en reste autant ou moins"><input id="sa-seuil" inputMode="decimal" value={f.seuil_alerte ?? ''} onChange={set('seuil_alerte')} /></Champ>
      <Champ label="Prix d’achat HT (unité)"><input id="sa-prix" inputMode="decimal" value={f.prix_achat_ht ?? ''} onChange={set('prix_achat_ht')} /></Champ>
      <Champ label="Notes" large><textarea id="sa-notes" rows={2} value={f.notes || ''} onChange={set('notes')} /></Champ>
      <div className="actions-bas">{article.id && <Bouton type="button" variante="fantome" onClick={archiver}>Retirer du stock</Bouton>}<Bouton type="submit" chargement={envoi}>{article.id ? 'Enregistrer' : 'Ajouter l’article'}</Bouton></div>
    </form>
  );
}

function FormMouvement({ a, type, onFini }) {
  const toast = useToast();
  const chantiers = useChantiers();
  const [qte, setQte] = useState(type === 'inventaire' ? String(a.quantite) : '1');
  const [chantier, setChantier] = useState(a.chantier_id || '');
  const [motif, setMotif] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const valider = async (e) => {
    e.preventDefault();
    if (num(qte) < 0 || (type !== 'inventaire' && !num(qte))) return toast('Indiquez une quantité.', 'erreur');
    if (type === 'sortie' && num(qte) > Number(a.quantite) && !window.confirm(`Il n’en reste que ${nombre(a.quantite)} en stock. Sortir quand même ${qte} ?`)) return;
    setEnvoi(true);
    try {
      await q(supabase.from('stock_mouvements').insert({ article_id: a.id, type, quantite: num(qte), chantier_id: chantier || null, motif: motif || null }));
      toast(type === 'sortie' ? 'Sortie enregistrée' : type === 'entree' ? 'Entrée enregistrée' : 'Quantité corrigée'); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  return (
    <form className="formulaire" onSubmit={valider}>
      <p className="discret champ-large" style={{ margin: 0 }}>En stock : <strong>{nombre(a.quantite)} {a.unite}</strong>{a.emplacement ? `, ${a.emplacement}` : ''}</p>
      <Champ label={type === 'inventaire' ? 'Quantité comptée' : 'Quantité'} large><input id="sm-qte" inputMode="decimal" value={qte} onChange={(e) => setQte(e.target.value)} autoFocus /></Champ>
      {type === 'sortie' && <Champ label="Pour quel dossier ?" large aide="La sortie apparaîtra dans la chronologie du dossier"><ChoixChantier id="sm-ch" value={chantier} onChange={setChantier} chantiers={chantiers} vide="— Aucun dossier —" /></Champ>}
      <Champ label={type === 'entree' ? 'Provenance' : 'Motif'} large><input id="sm-motif" value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={type === 'entree' ? 'Ex. livraison Lakal, retour chantier' : type === 'sortie' ? 'Ex. pose, SAV, casse' : 'Ex. comptage du vendredi'} /></Champ>
      <div className="actions-bas"><Bouton type="submit" chargement={envoi}>{type === 'sortie' ? 'Sortir du stock' : type === 'entree' ? 'Ajouter au stock' : 'Corriger la quantité'}</Bouton></div>
    </form>
  );
}

/** Facture fournisseur → lignes de produits → entrées en stock (articles existants reconnus, nouveaux créés) */
function ImportFactureStock({ fichier, articles, onFini }) {
  const toast = useToast();
  const { profil } = useAuth();
  const [etat, setEtat] = useState('Lecture de la facture…');
  const [lignes, setLignes] = useState(null);
  const [entete, setEntete] = useState({ numero: null, fournisseur_id: '' });
  const chantiers = useChantiers();
  const [dossier, setDossier] = useState('');
  const [refClient, setRefClient] = useState(null);
  const [regrouper, setRegrouper] = useState(true); // produits reçus pour un client : une seule ligne en stock
  const [doublon, setDoublon] = useState(null); // document déjà mis en stock
  const [empreintes, setEmpreintes] = useState({});
  const [fournisseurs, setFournisseurs] = useState([]);
  const [envoi, setEnvoi] = useState(false);
  const sansAccent = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const trouver = (l) => {
    if (l.reference) { const a = articles.find((x) => x.reference && sansAccent(x.reference) === sansAccent(l.reference)); if (a) return a.id; }
    const d = sansAccent(l.designation);
    const a = articles.find((x) => sansAccent(x.designation) === d) || articles.find((x) => { const m = sansAccent(x.designation); return m.length > 8 && (d.includes(m) || m.includes(d)); });
    return a?.id || '';
  };
  useEffect(() => {
    (async () => {
      try {
        const [{ textePdf, texteEntetePdf, texteImage }, { lignesFacture, lignesLivraison }, { analyserFactureClient }, { analyserArc }, four] = await Promise.all([
          import('../lib/lirePdf.js'), import('../lib/lignesFacture.js'), import('../lib/factureClient.js'), import('../lib/arc.js'),
          q(supabase.from('fournisseurs').select('id, nom, email, familles, siren').order('nom')).catch(() => []),
        ]);
        setFournisseurs(four);
        const image = /^image\//.test(fichier.type) || /\.(jpe?g|png|heic|webp)$/i.test(fichier.name || '');
        const texte = image ? await texteImage(fichier, setEtat) : await textePdf(fichier, setEtat, { toutesPages: true, parLignes: true });
        try { if (localStorage.getItem('lms-debug-ocr')) console.info('TEXTE-DOC', texte); } catch { /* */ }
        // Bon de livraison (souvent scanné, sans prix) : une ligne par position livrée, avec ses dimensions
        const estBL = /bon de livraison|bordereau de livraison|bon de sortie|avis d.exp[ée]dition|delivery note|lieferschein|WZF\/\d{4}\//i.test(texte) && !/\bfacture\b|rechnung|invoice/i.test(texte.slice(0, 400));
        const bl = estBL ? lignesLivraison(texte) : [];
        let l = bl.length ? bl : lignesFacture(texte);
        if (!l.length) { const b2 = lignesLivraison(texte); if (b2.length) l = b2; }
        const fact = analyserFactureClient(texte);
        let arc = (() => { try { return analyserArc(texte, four); } catch { return {}; } })();
        // Nom du fournisseur seulement dans son logo : lecture de l'en-tête (image)
        if (!arc.fournisseur) {
          try { const h = analyserArc(await texteEntetePdf(fichier, () => {}), four); if (h.fournisseur || h.nomFournisseur) arc = { ...arc, fournisseur: h.fournisseur, nomFournisseur: h.nomFournisseur }; } catch { /* en-tête illisible */ }
        }
        // Fournisseur écrit en toutes lettres dans le document (« OKNOPLAST », logo souvent lu tel quel)
        const fid = arc.fournisseur?.id || four.find((f) => String(f.nom || '').trim().length >= 5 && new RegExp(`\\b${sansAccent(f.nom).replace(/[^a-z0-9 ]/g, '').trim().replace(/\s+/g, '\\s*')}\\b`, 'i').test(sansAccent(texte.slice(0, 1500))))?.id || '';
        const numero = texte.match(/\b(WZF\/\d{4}\/\d{2}\/\d{3,6})\b/)?.[1] || (estBL && texte.match(/\b([A-Z]{0,3}\d{6,})\b/)?.[1]) || fact.numero || texte.match(/(?:facture|invoice|rechnung)?[^\n]{0,20}\bnum[ée]ro\s*:?\s*(\d{5,})/i)?.[1] || null;
        const numCde = texte.match(/num[ée]ro de commande\s*:?\s*(\d{6,})/i)?.[1] || null;
        setEntete({ numero, numCde, fournisseur_id: fid, nouveauNom: !fid && arc.nomFournisseur ? arc.nomFournisseur : '', sirens: arc.sirens || [] });
        // Déjà scanné ? même fichier, même contenu, ou même n° chez le même fournisseur
        const hache = async (x) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', typeof x === 'string' ? new TextEncoder().encode(x) : x))).map((b) => b.toString(16).padStart(2, '0')).join('');
        const contenu = l.map((x) => `${sansAccent(x.designation).replace(/\s/g, '')}|${x.quantite}`).sort().join('\n');
        const emp = { empreinte: await hache(contenu), empreinte_fichier: await hache(await fichier.arrayBuffer()) };
        setEmpreintes(emp);
        try {
          let rq = supabase.from('stock_documents').select('created_at, numero, nom_fichier, profils:auteur_id(prenom, nom)').or(`empreinte.eq.${emp.empreinte},empreinte_fichier.eq.${emp.empreinte_fichier}${numero ? `,numero.eq.${numero}` : ''}`).order('created_at', { ascending: false }).limit(1);
          const { data: d1, error } = await rq;
          if (!error && d1?.[0]) setDoublon({ quand: d1[0].created_at, qui: d1[0].profils, numero: d1[0].numero });
          else if (numero) {
            // Base pas encore à jour : on regarde les entrées de stock portant ce n°
            const { data: m1 } = await supabase.from('stock_mouvements').select('created_at').ilike('motif', `%${numero}%`).eq('type', 'entree').limit(1);
            if (m1?.[0]) setDoublon({ quand: m1[0].created_at, numero });
          }
        } catch { /* vérification impossible : on continue */ }
        const familles = four.find((f) => f.id === fid)?.familles || [];
        setLignes(l.map((x, i) => ({ ...x, cle: i, garder: true, article_id: x.details ? '' : trouver(x), ...classerArticle(x.designation, { familles }), ...(x.details ? { nature: 'produit', categorie: classerArticle(`${x.designation} ${x.details.join(' ')}`, { familles }).nature === 'produit' ? classerArticle(`${x.designation} ${x.details.join(' ')}`, { familles }).categorie : 'Autre produit' } : {}) })));
        // Produits lus un par un avec leurs dimensions : on garde une ligne par produit (rangées sous le client)
        if (l.some((x) => x.details)) setRegrouper(false);
        const rc = texte.match(/(?:r[ée]f(?:[ée]rence)?\.?\s*(?:client|chantier|affaire)|contremarque|v\/\s*cde[^:\n]{0,15}r[ée]f\.?)\s*[:.]?\s*([A-Za-zÀ-ÿ' -]{3,40}?)\s*(?:\n|$|\s{2,}|N°|Cde|BL|Commande)/i);
        // Oknoplast : « Komisja / Référence: BERREBI »
        const rk = texte.match(/komisja[^:\n]{0,15}:\s*[|"'“”\s]*([A-ZÀ-Ÿ][A-Za-zÀ-ÿ' -]{2,40}?)\s*(?:\n|$|\s{2,}|Nr )/i);
        if (rk) setRefClient(rk[1].trim());
        else if (rc && !/^\s*\d/.test(rc[1])) setRefClient(rc[1].trim());
        else if (l.find((x) => x.ref_client)) setRefClient(l.find((x) => x.ref_client).ref_client);
        setEtat(l.length ? (bl.length || l.some((x) => x.prix_unitaire_ht === '') ? 'Bon de livraison : pas de prix dessus, le prix d’achat viendra de la facture. Vérifiez les lignes lues (document scanné).' : '') : 'Aucune ligne de produit reconnue. Vérifiez que le document est lisible, ou ajoutez les articles à la main.');
      } catch { setEtat('Document illisible. Ajoutez les articles à la main.'); setLignes([]); }
    })();
  }, [fichier]); // eslint-disable-line
  const maj = (cle, champs) => setLignes((ls) => ls.map((x) => (x.cle === cle ? { ...x, ...champs } : x)));
  // Bon de livraison sans prix : le prix d'achat vient de la commande fournisseur (montant de l'ARC) du dossier,
  // porté sur le produit principal (les accessoires livrés avec restent à 0)
  const [prixCde, setPrixCde] = useState(null);
  useEffect(() => {
    if (!lignes?.length || prixCde || lignes.some((x) => num(x.prix_unitaire_ht) > 0)) return;
    if (!entete.numCde && !(dossier && entete.fournisseur_id)) return;
    (async () => {
      let rq = supabase.from('commandes').select('id, numero, montant_ht, montant_arc_ht, reference_fournisseur, chantier_id').limit(5);
      rq = entete.numCde ? rq.or(`reference_fournisseur.ilike.%${entete.numCde}%,numero.ilike.%${entete.numCde}%${dossier && entete.fournisseur_id ? `,and(chantier_id.eq.${dossier},fournisseur_id.eq.${entete.fournisseur_id})` : ''}`) : rq.eq('chantier_id', dossier).eq('fournisseur_id', entete.fournisseur_id);
      const { data } = await rq;
      const c = (data || []).find((x) => Number(x.montant_arc_ht || x.montant_ht) > 0);
      if (!c) return;
      const montant = Number(c.montant_arc_ht || c.montant_ht);
      setPrixCde({ montant, numero: c.numero });
      if (!dossier && c.chantier_id) setDossier(c.chantier_id);
      setLignes((ls) => ls.map((x, i) => (i === 0 ? { ...x, prix_unitaire_ht: String(Math.round((montant / (num(x.quantite) || 1)) * 100) / 100).replace('.', ',') } : { ...x, prix_unitaire_ht: x.prix_unitaire_ht === '' ? '0' : x.prix_unitaire_ht })));
      setEtat(`Bon de livraison sans prix : prix d’achat repris de la commande ${c.numero || ''} (${euro(montant, true)} HT), porté sur le produit principal. Corrigez si besoin.`);
    })();
  }, [lignes?.length, dossier, entete.numCde, entete.fournisseur_id]); // eslint-disable-line
  // « Ref client : GADOUAIS » : on retrouve le dossier du client
  useEffect(() => {
    if (!refClient || dossier || !chantiers.length) return;
    const n = sansAccent(refClient);
    const c = chantiers.find((x) => sansAccent(`${x.client_nom || ''} ${x.libelle}`).split(' ').includes(n)) || chantiers.find((x) => sansAccent(x.libelle).includes(n));
    if (c) setDossier(c.id);
  }, [refClient, chantiers]); // eslint-disable-line
  // Produit identique déjà en stock pour ce client (même désignation, mêmes dimensions) : pas de doublon
  const dejaEnStock = (x) => !x.forcer && !x.article_id && x.nature === 'produit' && articles.some((a) => sansAccent(a.designation) === sansAccent(x.designation) && (dossier ? a.chantier_id === dossier : true) && Number(a.quantite) > 0);
  const retenues = (lignes || []).filter((x) => x.garder && !dejaEnStock(x) && num(x.quantite) > 0 && x.designation.trim());
  const total = retenues.reduce((s, x) => s + num(x.quantite) * num(x.prix_unitaire_ht), 0);
  const valider = async () => {
    setEnvoi(true);
    try {
      let fournisseurId = entete.fournisseur_id;
      if (!fournisseurId && entete.nouveauNom?.trim()) {
        const [f] = await q(supabase.from('fournisseurs').insert({ nom: entete.nouveauNom.trim(), familles: [] }).select('id'));
        fournisseurId = f.id;
      }
      const nomFour = fournisseurs.find((f) => f.id === fournisseurId)?.nom || entete.nouveauNom || '';
      // SIREN lu sur la facture : le fournisseur sera reconnu automatiquement la prochaine fois, même si son nom n'est qu'un logo
      if (fournisseurId && entete.sirens?.length === 1 && !fournisseurs.find((f) => f.id === fournisseurId)?.siren) await supabase.from('fournisseurs').update({ siren: entete.sirens[0] }).eq('id', fournisseurId);
      const motif = `Facture ${entete.numero || ''} ${nomFour}`.replace(/\s+/g, ' ').trim();
      const ch = chantiers.find((c) => c.id === dossier);
      if (dossier && regrouper && retenues.length > 1) {
        // Une seule ligne pour le client : « Commande Lakal — CADORET », le détail de la facture en notes
        const cats = retenues.map((x) => (x.nature === 'produit' ? x.categorie : null)).filter(Boolean);
        const categorie = cats.sort((a, b) => cats.filter((c) => c === b).length - cats.filter((c) => c === a).length)[0] || 'Autre produit';
        const client = ch?.client_nom || ch?.libelle || 'client';
        const detail = retenues.map((x) => `${String(num(x.quantite)).replace('.', ',')} × ${x.designation.trim()}${x.reference ? ` (${x.reference})` : ''} — ${euro(num(x.quantite) * num(x.prix_unitaire_ht), true)}${x.details?.length ? ` [${x.details.join(', ')}]` : ''}`).join('\n');
        const [a] = await q(supabase.from('stock_articles').insert({ designation: `Commande ${nomFour || 'fournisseur'} — ${client}`.trim(), reference: entete.numero ? `Fact. ${entete.numero}` : null, nature: 'produit', categorie, chantier_id: dossier, unite: 'lot', prix_achat_ht: Math.round(total * 100) / 100 || null, fournisseur_id: fournisseurId || null, notes: detail }).select('id'));
        await q(supabase.from('stock_mouvements').insert({ article_id: a.id, type: 'entree', quantite: 1, motif, chantier_id: dossier }));
      } else {
      for (const x of retenues) {
        let id = x.article_id;
        if (!id) {
          const [a] = await q(supabase.from('stock_articles').insert({ notes: x.details?.length ? x.details.join('\n') : null, designation: x.designation.trim(), reference: x.reference || (x.position && entete.numero ? `Fact. ${entete.numero} pos. ${x.position}` : null), nature: x.nature || 'consommable', categorie: x.categorie || null, chantier_id: x.nature === 'produit' || dossier ? dossier || null : null, unite: x.unite || 'u', prix_achat_ht: num(x.prix_unitaire_ht) || null, fournisseur_id: fournisseurId || null }).select('id'));
          id = a.id;
        } else if (num(x.prix_unitaire_ht)) {
          await q(supabase.from('stock_articles').update({ prix_achat_ht: num(x.prix_unitaire_ht) }).eq('id', id));
        }
        await q(supabase.from('stock_mouvements').insert({ article_id: id, type: 'entree', quantite: num(x.quantite), motif, chantier_id: x.nature === 'produit' || dossier ? dossier || null : null }));
      }
      }
      if (fournisseurId) {
        const { televerser } = await import('../components/Partages.jsx');
        const ext = (fichier.name || '').match(/\.[a-z0-9]+$/i)?.[0] || '.pdf';
        await televerser(new File([fichier], `${motif || 'Facture'}${ext}`, { type: fichier.type || 'application/pdf' }), { entite: 'fournisseur', id: fournisseurId, dossier: 'factures', auteur: profil.id }).catch(() => {});
      }
      await supabase.from('stock_documents').insert({ fournisseur_id: fournisseurId || null, numero: entete.numero || null, empreinte: empreintes.empreinte || 'inconnue', empreinte_fichier: empreintes.empreinte_fichier || null, nom_fichier: fichier.name || null, chantier_id: dossier || null, nb_lignes: retenues.length }).then(() => {}, () => {});
      toast(dossier && regrouper && retenues.length > 1 ? `Commande du client mise en stock (${retenues.length} lignes regroupées)` : `${retenues.length} produit${retenues.length > 1 ? 's' : ''} mis en stock`); onFini();
    } catch (err) { toast(err.message, 'erreur'); }
    setEnvoi(false);
  };
  if (!lignes) return <Chargement texte={etat} />;
  return (
    <div className="pile">
      <div className="formulaire">
        <Champ label="Fournisseur" aide={!entete.fournisseur_id && entete.nouveauNom ? `« ${entete.nouveauNom} » sera ajouté à vos fournisseurs` : null}>
          <select id="if-four" value={entete.fournisseur_id || (entete.nouveauNom ? '__nouveau' : '')} onChange={(e) => setEntete({ ...entete, fournisseur_id: e.target.value === '__nouveau' ? '' : e.target.value, nouveauNom: e.target.value === '__nouveau' ? entete.nouveauNom : e.target.value ? entete.nouveauNom : '' })}>
            <option value="">— Aucun —</option>
            {entete.nouveauNom && <option value="__nouveau">+ Nouveau : {entete.nouveauNom}</option>}
            {fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </select>
        </Champ>
        <Champ label="N° de facture ou de BL"><input id="if-num" value={entete.numero || ''} onChange={(e) => setEntete({ ...entete, numero: e.target.value })} /></Champ>
        {<Champ label="Produits reçus pour le dossier" large aide={refClient ? (dossier ? `Référence client lue sur le document : « ${refClient} »` : `Référence client lue : « ${refClient} » — dossier non trouvé automatiquement, recherchez-le ci-dessus`) : 'Laissez vide si les produits sont en réserve'}><ChoixChantier id="if-dossier" value={dossier} onChange={setDossier} chantiers={chantiers} vide="— En réserve —" /></Champ>}
        {dossier && retenues.length > 1 && (
          <label className="case champ-large import-regrouper"><input type="checkbox" checked={regrouper} onChange={(e) => setRegrouper(e.target.checked)} /> <span><strong>Tout regrouper en une seule ligne pour ce client</strong> : « Commande {fournisseurs.find((f) => f.id === entete.fournisseur_id)?.nom || entete.nouveauNom || 'fournisseur'} — {chantiers.find((c) => c.id === dossier)?.client_nom || 'client'} », {euro(total, true)} HT, le détail de la facture gardé dans la fiche.</span></label>
        )}
      </div>
      {doublon && !doublon.force && (
        <div className="bandeau bandeau-danger import-doublon">
          <span><b>Ce document a déjà été mis en stock</b>{doublon.quand ? ` le ${new Date(doublon.quand).toLocaleDateString('fr-FR')} à ${new Date(doublon.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}{doublon.qui ? ` par ${[doublon.qui.prenom, doublon.qui.nom].filter(Boolean).join(' ')}` : ''}{doublon.numero ? ` (n° ${doublon.numero})` : ''}. Rien ne sera ajouté une seconde fois.</span>
          <button type="button" className="lien" onClick={() => setDoublon({ ...doublon, force: true })}>C’est une autre livraison, l’ajouter quand même</button>
        </div>
      )}
      {etat && <div className="bandeau bandeau-alerte">{etat}</div>}
      {lignes.length > 0 && (
        <div className="table-zone import-stock">
          <table>
            <thead><tr><th /><th>Article lu sur la facture</th><th className="num">Qté</th><th className="num">PU HT</th><th>Classement</th></tr></thead>
            <tbody>{lignes.map((x) => (
              <tr key={x.cle} className={x.garder ? '' : 'ecarte'}>
                <td><input type="checkbox" checked={x.garder && !dejaEnStock(x)} disabled={dejaEnStock(x)} onChange={(e) => maj(x.cle, { garder: e.target.checked })} aria-label="Mettre en stock" /></td>
                <td><textarea rows={2} className="import-designation" value={x.designation} onChange={(e) => maj(x.cle, { designation: e.target.value })} aria-label="Désignation" />{x.reference && <div className="discret">Réf. {x.reference}</div>}{x.details?.length > 0 && <div className="import-details">{x.details.join(' · ')}</div>}
                  {dejaEnStock(x) && <div className="import-deja"><Badge ton="orange">Déjà en stock pour ce client</Badge> <button type="button" className="lien" onClick={() => maj(x.cle, { forcer: true, garder: true })}>en ajouter un autre</button></div>}</td>
                <td className="num"><input className="petit-champ" inputMode="decimal" value={String(x.quantite).replace('.', ',')} onChange={(e) => maj(x.cle, { quantite: e.target.value })} aria-label="Quantité" /> <span className="discret">{x.unite}</span></td>
                <td className="num"><input className="petit-champ" inputMode="decimal" value={String(x.prix_unitaire_ht).replace('.', ',')} onChange={(e) => maj(x.cle, { prix_unitaire_ht: e.target.value })} aria-label="Prix unitaire HT" /></td>
                <td>
                  <select value={x.article_id} onChange={(e) => maj(x.cle, { article_id: e.target.value })} aria-label="Article">
                    <option value="">+ Créer un nouvel article</option>
                    {articles.map((a) => <option key={a.id} value={a.id}>{a.designation}{a.reference ? ` (${a.reference})` : ''}</option>)}
                  </select>
                  {!x.article_id && <>
                    <div className="segments segments-mini" role="group" aria-label="Nature">{NATURES.map(([k, l]) => <button type="button" key={k} className={`seg ${x.nature === k ? 'choisi' : ''}`} onClick={() => maj(x.cle, { nature: k, categorie: CATEGORIES_NATURE[k][0] })}>{l.replace('Produits fournisseurs', 'Produit').replace('Consommables', 'Consommable')}</button>)}</div>
                    <select value={x.categorie} onChange={(e) => maj(x.cle, { categorie: e.target.value })} aria-label="Catégorie">{CATEGORIES_NATURE[x.nature].map((c) => <option key={c}>{c}</option>)}</select>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="actions-bas">
        <span className="discret" style={{ marginRight: 'auto' }}>{retenues.length} produit{retenues.length > 1 ? 's' : ''} sur {lignes.length} lus, {euro(total, true)} HT (remises et éco-contributions incluses)</span>
        <Bouton onClick={valider} chargement={envoi} disabled={!retenues.length || (doublon && !doublon.force)}>Mettre en stock</Bouton>
      </div>
    </div>
  );
}
