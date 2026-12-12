import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { MARQUE } from '../lib/marque.js';
import { supabase, q } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { dateFr, dateHeureFr, nomComplet } from '../lib/format.js';
import { Chargement, Erreur } from '../components/ui.jsx';
import { ImageStockee } from '../components/Partages.jsx';
import { SchemaPosition } from '../components/metre/Schema.jsx';
import { Echantillon } from '../components/metre/Toiles.jsx';
import { libelleToile } from '../lib/toiles.js';
import { FAMILLE, sectionsVisibles, libelle, controler, controlerMetre, checklistDe, cotesPrincipales, STATUT_METRE, NIVEAUX } from '../lib/metreCatalogue.js';

const TITRES = {
  technique: 'Rapport de métré technique',
  commande: 'Synthèse de commande fournisseur',
  chantier: 'Fiche de préparation chantier',
  poseurs: 'Fiche poseurs',
  client: 'Fiche de validation client',
};
const ENTETE = {
  type_chantier: { neuf: 'Neuf', renovation: 'Rénovation', extension: 'Extension', rehabilitation: 'Réhabilitation' },
  nature_batiment: { maison: 'Maison', appartement: 'Appartement', commerce: 'Commerce', professionnel: 'Bâtiment professionnel', copropriete: 'Copropriété' },
  presence: { client: 'Le client', moe: 'Le maître d’œuvre', client_moe: 'Client et maître d’œuvre', personne: 'Personne' },
};
// Sections reprises dans chaque fiche (les autres fiches restent volontairement courtes)
const SECTIONS_FICHE = {
  commande: (id) => !['pose', 'support', 'depannage'].includes(id),
  chantier: (id) => ['dimensions', 'pose', 'support', 'motorisation', 'habillage'].includes(id),
  poseurs: (id) => ['dimensions', 'ouverture', 'pose', 'support', 'motorisation', 'manoeuvre'].includes(id),
  client: (id) => ['configuration', 'ouverture', 'finition', 'vitrage', 'motorisation', 'manoeuvre'].includes(id),
};

/** Valeur lisible d'un champ (libellé de l'option, mm, listes…) */
export function valeurLisible(champ, val, v = {}, f = {}) {
  if (val === undefined || val === null || val === '' || (Array.isArray(val) && !val.length)) return null;
  const opts = Object.fromEntries(((typeof champ.o === 'function' ? champ.o(v, f) : champ.o) || []).map((x) => (Array.isArray(x) ? x : [x, x])));
  if (Array.isArray(val)) return val.map((x) => opts[x] || x).join(', ');
  if (typeof val === 'object') return val.reference ? libelleToile(val) : null;
  if (champ.t === 'mm') return `${val} mm`;
  if (val === true) return 'Oui';
  return opts[val] || String(val);
}

function Caracteristiques({ ligne, filtre }) {
  const f = FAMILLE[ligne.famille] || FAMILLE.autre;
  const v = ligne.v || {};
  const secs = sectionsVisibles(ligne).filter((s) => !filtre || filtre(s.id));
  return (
    <div className="rapport-carac">
      {secs.map((s) => {
        const lignes = s.champs.map((c) => [libelle(c, v, f), valeurLisible(c, v[c.k], v, f)]).filter(([, x]) => x);
        if (!lignes.length) return null;
        return (
          <div key={s.id} className="rapport-section">
            <h4>{s.titre}</h4>
            <dl>{lignes.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
          </div>
        );
      })}
    </div>
  );
}

export default function MetreRapport() {
  const { id, type = 'technique' } = useParams();
  const { parId } = useAuth();
  const [d, setD] = useState(null);
  const [erreur, setErreur] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        const ch = await q(supabase.from('chantiers').select('id, numero, intitule, adresse, code_postal, ville, ref_externe, commercial_id, agence_id, clients(civilite, nom, prenom, societe, telephone, email, adresse, code_postal, ville)').eq('id', id).single());
        const m = await q(supabase.from('metres').select('*').eq('chantier_id', id).single());
        const { data: soc } = await supabase.from('parametres_agence').select('raison_sociale, adresse, telephone, email, siret').eq('agence_id', ch.agence_id).maybeSingle();
        setD({ ch, m, soc: soc || {} });
      } catch (e) { setErreur(e.message); }
    })();
  }, [id]);
  useEffect(() => { if (d) document.title = `${TITRES[type]} — ${d.ch.numero}`; return () => { document.title = MARQUE.appli; }; }, [d, type]);
  if (erreur) return <Erreur message={erreur} />;
  if (!d) return <Chargement />;
  const { ch, m, soc } = d;
  const cl = ch.clients || {};
  const client = cl.societe || [cl.civilite, cl.prenom, cl.nom].filter(Boolean).join(' ');
  const adresse = [ch.adresse, ch.code_postal, ch.ville].filter(Boolean).join(' ');
  const e = m.entete || {};
  const lignes = m.lignes || [];
  const ctrl = controlerMetre(m);
  const filtre = SECTIONS_FICHE[type];
  const avecPhotos = type === 'technique' || type === 'chantier';

  return (
    <div className="rapport-metre">
      <div className="rapport-barre">
        <Link to={`/metre/${id}`} className="metre-retour"><ArrowLeft size={16} /> Retour au métré</Link>
        <button type="button" className="btn btn-primaire" onClick={() => window.print()}><Printer size={16} /> Imprimer / enregistrer en PDF</button>
      </div>

      <header className="rapport-entete">
        <div>
          <strong>{soc.raison_sociale || MARQUE.entreprise}</strong>
          <span>{[soc.adresse, soc.telephone, soc.email].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="rapport-titre">
          <h1>{TITRES[type]}</h1>
          <span>Dossier {ch.numero}{ch.ref_externe ? ` · devis ${ch.ref_externe}` : ''} · {STATUT_METRE[m.statut]?.l || m.statut}</span>
        </div>
      </header>

      <section className="rapport-infos">
        <div><h4>Client</h4><p>{client}<br />{cl.telephone}{cl.email ? ` · ${cl.email}` : ''}</p></div>
        <div><h4>Chantier</h4><p>{ch.intitule}<br />{adresse}</p></div>
        <div><h4>Visite</h4><p>{e.date_visite ? dateHeureFr(e.date_visite) : '—'}<br />Métreur : {nomComplet(parId[e.metreur_id])}{ch.commercial_id ? <><br />Commercial : {nomComplet(parId[ch.commercial_id])}</> : null}</p></div>
        {type !== 'client' && <div><h4>Contexte</h4><p>{[ENTETE.type_chantier[e.type_chantier], ENTETE.nature_batiment[e.nature_batiment]].filter(Boolean).join(' · ') || '—'}{e.acces ? <><br />Accès : {e.acces}</> : null}{e.presence ? <><br />Présents : {ENTETE.presence[e.presence]}</> : null}</p></div>}
      </section>
      {m.remarques && type !== 'commande' && <p className="rapport-remarques"><b>Commentaires :</b> {m.remarques}</p>}

      {type === 'commande' && (
        <div className="rapport-table-cadre"><table className="rapport-table">
          <thead><tr><th>Pos.</th><th>Produit</th><th>Qté</th><th>Largeur</th><th>Hauteur</th><th>Type de cote</th><th>Coloris / toile</th><th>Pièce</th><th>Réf.</th></tr></thead>
          <tbody>{lignes.map((l) => { const c = cotesPrincipales(l); return (
            <tr key={l.id}><td>{l.num}</td><td>{l.designation}</td><td>{l.quantite}</td><td>{c.l || '?'}</td><td>{c.h ?? '—'}</td><td>{c.libelle}</td><td>{[l.v?.coloris_int, l.v?.coloris_ext].filter(Boolean).join(' / ')}{l.v?.toile ? <>{l.v?.coloris_ext || l.v?.coloris_int ? <br /> : null}<b>{libelleToile(l.v.toile)}</b></> : null}{!l.v?.coloris_int && !l.v?.coloris_ext && !l.v?.toile ? '—' : ''}</td><td>{l.piece}</td><td>{l.ref_fournisseur || l.ref_devis || ''}</td></tr>
          ); })}</tbody>
        </table></div>
      )}
      {type === 'commande' && <p className="rapport-avert">Les cotes ci-dessous sont celles relevées sur place, avec leur type (tableau, hors tout, fabrication…). Elles ne sont jamais converties automatiquement en cotes de fabrication : la déduction est à faire selon les règles du fabricant.</p>}

      {lignes.map((l) => {
        const alertes = controler(l).filter((a) => a.niveau !== 'info');
        return (
          <article key={l.id} className="rapport-position">
            <div className="rapport-position-tete">
              <h3>{l.num} · {l.designation || FAMILLE[l.famille]?.nom}{Number(l.quantite) > 1 ? ` × ${l.quantite}` : ''}</h3>
              <span>{[l.piece, l.facade && `façade ${l.facade}`, l.etage].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="rapport-position-corps">
              <div className="rapport-schema"><SchemaPosition ligne={l} taille={type === 'client' ? 200 : 240} /></div>
              <Caracteristiques ligne={l} filtre={filtre} />
            </div>
            {l.v?.toile && <div className="rapport-toile">{typeof l.v.toile === 'object' && <Echantillon toile={l.v.toile} taille={44} />}<span><b>Toile :</b> {libelleToile(l.v.toile)}</span></div>}
            {l.observations && <p><b>Observations :</b> {l.observations}</p>}
            {type === 'technique' && alertes.length > 0 && <ul className="rapport-alertes">{alertes.map((a, i) => <li key={i} className={`alerte-${a.niveau}`}>{NIVEAUX[a.niveau]} : {a.message}</li>)}</ul>}
            {type === 'technique' && <p className="rapport-check">Check-list : {checklistDe(l.famille).filter((x) => l.checklist?.[x] === true).length} / {checklistDe(l.famille).length} contrôles cochés.</p>}
            {avecPhotos && (l.croquis || (l.photos || []).length > 0) && (
              <div className="rapport-photos">
                {l.croquis && <ImageStockee chemin={l.croquis} alt="Croquis" />}
                {(l.photos || []).map((p) => (typeof p === 'string' ? p : p.chemin)).filter(Boolean).map((c) => <ImageStockee key={c} chemin={c} alt="Photo" />)}
              </div>
            )}
          </article>
        );
      })}

      {type === 'technique' && ctrl.generales.length > 0 && <ul className="rapport-alertes">{ctrl.generales.map((a, i) => <li key={i} className={`alerte-${a.niveau}`}>{a.message}</li>)}</ul>}

      {(type === 'client' || type === 'technique') && (
        <section className="rapport-signatures">
          <div><h4>{type === 'client' ? 'Bon pour accord du client' : 'Le métreur'}</h4><p>{type === 'client' ? 'Je valide les dimensions, sens d’ouverture, coloris et options ci-dessus.' : nomComplet(parId[e.metreur_id])}</p><p>Date : ____________</p><p>Signature :</p></div>
          <div><h4>{type === 'client' ? 'Pour l’entreprise' : 'Validation bureau'}</h4><p>{m.valide_le ? `Validé le ${dateFr(m.valide_le)} par ${nomComplet(parId[m.valide_par])}` : ' '}</p><p>Date : ____________</p><p>Signature :</p></div>
        </section>
      )}
      <footer className="rapport-pied">Édité le {dateHeureFr(new Date().toISOString())} · {MARQUE.appli}</footer>
    </div>
  );
}
