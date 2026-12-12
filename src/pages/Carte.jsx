// Carte : chantiers, SAV et rendez-vous sur une carte, et regroupement des points proches pour organiser des tournées
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Route, X, ChevronRight, Loader2 } from 'lucide-react';
import { supabase, q, appelerFonction } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { useDonnees } from '../lib/hooks.js';
import { dateFr, heureFr, ajouterJours } from '../lib/format.js';
import { ETAPE_LABEL, CATEGORIES_EVT, STATUT_SAV, SAV_OUVERT } from '../lib/constantes.js';
import { prochaineAction } from '../lib/workflow.js';
import { distanceKm, regrouper, communeDominante } from '../lib/carte.js';
import { EnTete, Chargement, Erreur, Bouton } from '../components/ui.jsx';

const TYPES = {
  metrage: { nom: 'Métrages à faire', court: ['métrage', 'métrages'], couleur: '#E9A23B', etapes: ['devis_signe'] },
  a_poser: { nom: 'En commande', court: ['chantier en commande', 'chantiers en commande'], couleur: '#D9774A', etapes: ['metrage', 'commande', 'livraison'] },
  en_pose: { nom: 'Poses programmées', court: ['pose programmée', 'poses programmées'], couleur: '#C99210', etapes: ['planification', 'pose_en_cours', 'pose'] },
  sav: { nom: 'SAV ouverts', court: ['SAV', 'SAV'], couleur: '#8E5BB5' },
  rdv: { nom: 'Rendez-vous (14 jours)', court: ['rendez-vous', 'rendez-vous'], couleur: '#0F2A3D' },
};
const nomDe = (c) => [c?.prenom, c?.nom].filter(Boolean).join(' ');
const valide = (p) => p.lat && p.lng;

export default function Carte() {
  const { estTerrain, parAgence } = useAuth();
  const [actifs, setActifs] = useState(() => new Set(estTerrain ? ['rdv', 'sav'] : ['metrage', 'a_poser', 'en_pose', 'sav', 'rdv']));
  const [rayon, setRayon] = useState(8);
  const [choix, setChoix] = useState(null);
  const [geo, setGeo] = useState(null);
  const auj = new Date(); auj.setHours(0, 0, 0, 0);

  const { data, erreur, chargement, recharger } = useDonnees(async () => {
    const [ch, sav, evts] = await Promise.all([
      estTerrain ? Promise.resolve([]) : q(supabase.from('chantiers').select('id, numero, intitule, etape, ville, adresse, code_postal, lat, lng, agence_id, devis_envoye_le, devis_vues, reserves, clients(nom, prenom, telephone)').is('archive_le', null).not('etape', 'in', '(cloture,perdu,encaisse,facturation)').not('lat', 'is', null).limit(5000)),
      q(supabase.from('sav').select('id, numero, client_nom, produit, statut, urgence, adresse, lat, lng, agence_id, telephone').not('lat', 'is', null).limit(2000)),
      q(supabase.from('evenements').select('id, titre, categorie, debut, fin, adresse, lat, lng, chantier_id, statut, intervenants, agence_id').gte('debut', auj.toISOString()).lt('debut', ajouterJours(auj, 14).toISOString()).neq('statut', 'annule').not('lat', 'is', null).order('debut')),
    ]);
    const { count } = await supabase.from('chantiers').select('id', { count: 'exact', head: true }).is('lat', null);
    return { ch, sav, evts, aGeocoder: count || 0 };
  }, [estTerrain]);

  const points = useMemo(() => {
    if (!data) return [];
    const p = [];
    for (const c of parAgence(data.ch)) {
      const type = Object.keys(TYPES).find((k) => TYPES[k].etapes?.includes(c.etape));
      if (type && valide(c)) p.push({ id: 'c' + c.id, type, lat: c.lat, lng: c.lng, ville: c.ville, titre: nomDe(c.clients) || c.intitule, detail: `${c.intitule || ''} · ${ETAPE_LABEL[c.etape]}`, action: prochaineAction(c), lien: `/chantiers/${c.id}`, tel: c.clients?.telephone });
    }
    for (const s of parAgence(data.sav)) {
      if (SAV_OUVERT(s.statut) && valide(s)) p.push({ id: 's' + s.id, type: 'sav', lat: s.lat, lng: s.lng, ville: (s.adresse || '').match(/\d{5}\s+(.+)$/)?.[1], titre: s.client_nom, detail: `${s.produit || 'SAV'} · ${STATUT_SAV[s.statut]?.label || ''}${s.urgence === 'urgente' ? ' · urgent' : ''}`, lien: `/sav/${s.id}`, tel: s.telephone });
    }
    for (const e of parAgence(data.evts)) {
      if (valide(e)) p.push({ id: 'e' + e.id, type: 'rdv', lat: e.lat, lng: e.lng, ville: (e.adresse || '').match(/\d{5}\s+(.+)$/)?.[1], titre: e.titre, detail: `${CATEGORIES_EVT[e.categorie]?.label || ''} le ${dateFr(e.debut)} à ${heureFr(e.debut)}${e.intervenants?.length ? ` · ${e.intervenants.join(', ')}` : ''}`, lien: e.chantier_id ? `/chantiers/${e.chantier_id}` : '/planning' });
    }
    return p;
  }, [data, parAgence]);

  const visibles = points.filter((p) => actifs.has(p.type));
  const groupes = useMemo(() => regrouper(visibles, rayon, 2), [visibles, rayon]);
  const proches = choix ? visibles.filter((p) => p.id !== choix.id).map((p) => ({ p, d: distanceKm(choix, p) })).filter((x) => x.d <= rayon).sort((a, b) => a.d - b.d) : [];
  const compte = (t) => points.filter((p) => p.type === t).length;

  // Lance le calcul des positions manquantes (sinon une tâche planifiée s'en charge toutes les 3 minutes)
  const geocoder = async () => {
    setGeo('en cours');
    try { let r; do { r = await appelerFonction('geocodage', {}); setGeo(`${r.reste} adresse(s) restantes…`); } while (r.reste > 0 && r.traites > 0); setGeo(null); recharger(); } catch (e) { setGeo('Erreur : ' + e.message); }
  };

  if (chargement && !data) return <Chargement />;
  return (
    <div>
      <EnTete titre="Carte" sousTitre="Repérez les chantiers, SAV et rendez-vous proches les uns des autres pour les regrouper dans une même tournée." compact />
      {erreur && <Erreur message={erreur} onReessayer={recharger} />}
      {data?.aGeocoder > 0 && (
        <div className="bandeau bandeau-info">
          <MapPin size={18} /> {data.aGeocoder} dossier(s) n’ont pas encore de position sur la carte. Elles se calculent automatiquement en arrière-plan.
          {!geo ? <Bouton taille="petit" variante="secondaire" onClick={geocoder}>Calculer maintenant</Bouton> : <span><Loader2 size={14} className="spin" /> {geo}</span>}
        </div>
      )}
      <div className="carte-filtres">
        {Object.entries(TYPES).filter(([k]) => !estTerrain || ['sav', 'rdv'].includes(k)).map(([k, t]) => (
          <button key={k} className={`puce ${actifs.has(k) ? 'active' : ''}`} style={{ '--c': t.couleur }} aria-pressed={actifs.has(k)}
            onClick={() => setActifs((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })}>
            <i /> {t.nom} <b>{compte(k)}</b>
          </button>
        ))}
        <label className="rayon">Regrouper à moins de
          <select value={rayon} onChange={(e) => setRayon(Number(e.target.value))} id="carte-rayon">{[3, 5, 8, 12, 20, 30].map((r) => <option key={r} value={r}>{r} km</option>)}</select>
        </label>
      </div>
      <div className="carte-zone">
        <CarteLeaflet points={visibles} groupes={groupes} choix={choix} onChoix={setChoix} rayon={rayon} />
        <aside className="carte-panneau">
          {choix ? (
            <>
              <div className="cp-tete">
                <span className="cp-pastille" style={{ background: TYPES[choix.type].couleur }} />
                <div><strong>{choix.titre}</strong><small>{choix.detail}</small></div>
                <button className="icone-btn" onClick={() => setChoix(null)} aria-label="Fermer"><X size={18} /></button>
              </div>
              {choix.action && <p className="cp-action">À faire : {choix.action}</p>}
              <div className="cp-boutons">
                <Link to={choix.lien} className="btn btn-primaire btn-petit">Ouvrir</Link>
                {choix.tel && <a className="btn btn-secondaire btn-petit" href={`tel:${choix.tel}`}>Appeler</a>}
                <a className="btn btn-secondaire btn-petit" href={`https://www.google.com/maps/dir/?api=1&destination=${choix.lat},${choix.lng}`} target="_blank" rel="noreferrer">Itinéraire</a>
              </div>
              <h3 className="cp-titre">À moins de {rayon} km ({proches.length})</h3>
              {proches.length === 0 ? <p className="discret">Rien d’autre dans ce rayon.</p> : proches.map(({ p, d }) => (
                <button key={p.id} className="cp-ligne" onClick={() => setChoix(p)}>
                  <span className="cp-pastille" style={{ background: TYPES[p.type].couleur }} />
                  <span className="cp-corps"><strong>{p.titre}</strong><small>{TYPES[p.type].nom} · {p.ville || ''}</small></span>
                  <span className="cp-dist">{d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`}</span>
                </button>
              ))}
            </>
          ) : (
            <>
              <h3 className="cp-titre"><Route size={17} /> Secteurs à regrouper ({groupes.length})</h3>
              <p className="discret" style={{ marginTop: 0 }}>Points visibles situés à moins de {rayon} km les uns des autres : idéal pour une même journée ou une même tournée.</p>
              {groupes.length === 0 && <p className="discret">Aucun regroupement avec ces filtres.</p>}
              {groupes.map((g, i) => {
                const parType = Object.entries(g.points.reduce((a, p) => ({ ...a, [p.type]: (a[p.type] || 0) + 1 }), {}));
                return (
                  <button key={i} className="cp-groupe" onClick={() => setChoix(g.points[0])}>
                    <strong>{communeDominante(g.points)} <span>{g.points.length} points</span></strong>
                    <span className="cp-types">{parType.map(([t, n]) => <span key={t}><i style={{ background: TYPES[t].couleur }} />{n} {TYPES[t].court[n > 1 ? 1 : 0]}</span>)}</span>
                    <ChevronRight size={18} />
                  </button>
                );
              })}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function CarteLeaflet({ points, groupes, choix, onChoix, rayon }) {
  const zone = useRef(null);
  const carte = useRef(null);
  const calque = useRef(null);
  useEffect(() => {
    if (carte.current) return;
    carte.current = L.map(zone.current, { zoomControl: true, attributionControl: true }).setView([43.43, 6.74], 10);
    // Fond de plan : si un fournisseur est bloqué (pare-feu, bloqueur de publicité, panne), on bascule sur le suivant
    // CARTO affiche désormais « API key required » sur ses tuiles : on n'utilise que des fonds libres, sans clé
    // (plan IGN de la Géoplateforme, puis OpenStreetMap)
    const FONDS = [
      ['https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', { attribution: '© IGN – Géoplateforme', maxNativeZoom: 19 }],
      ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }],
    ];
    let fond = null;
    const poser = (i) => {
      if (fond) fond.remove();
      let erreurs = 0, chargees = 0;
      fond = L.tileLayer(FONDS[i][0], { maxZoom: 19, ...FONDS[i][1] })
        .on('tileload', () => { chargees++; })
        .on('tileerror', () => { erreurs++; if (!chargees && erreurs >= 3 && i + 1 < FONDS.length) poser(i + 1); })
        .addTo(carte.current);
      fond.bringToBack();
    };
    poser(0);
    // La zone de la carte prend sa taille après la mise en page : on recalcule pour charger tout le plan
    setTimeout(() => carte.current?.invalidateSize(), 200);
    calque.current = L.layerGroup().addTo(carte.current);
    return () => { carte.current?.remove(); carte.current = null; };
  }, []);
  useEffect(() => {
    if (!calque.current) return;
    calque.current.clearLayers();
    // Cercles des secteurs à regrouper
    groupes.forEach((g) => L.circle([g.centre.lat, g.centre.lng], { radius: Math.max(800, g.rayonMax * 1000 + 600), color: '#F2B832', weight: 2, fillColor: '#F2B832', fillOpacity: 0.08, dashArray: '6 6', interactive: false }).addTo(calque.current));
    if (choix) L.circle([choix.lat, choix.lng], { radius: rayon * 1000, color: '#0F2A3D', weight: 1, fillOpacity: 0.04, interactive: false }).addTo(calque.current);
    points.forEach((p) => {
      const actif = choix?.id === p.id;
      const icone = L.divIcon({ className: 'pin', html: `<span style="background:${TYPES[p.type].couleur}" class="${actif ? 'actif' : ''} ${p.type === 'rdv' ? 'rdv' : ''}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
      L.marker([p.lat, p.lng], { icon: icone, title: p.titre, keyboard: true }).on('click', () => onChoix(p)).addTo(calque.current);
    });
  }, [points, groupes, choix, rayon, onChoix]);
  // Cadre la carte sur les points au premier affichage
  const cadre = useRef(false);
  useEffect(() => {
    if (cadre.current || !carte.current || points.length < 2) return;
    cadre.current = true;
    carte.current.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])).pad(0.1), { maxZoom: 12 });
  }, [points]);
  useEffect(() => { if (choix && carte.current) carte.current.panTo([choix.lat, choix.lng]); }, [choix]);
  return <div ref={zone} className="carte-leaflet" role="application" aria-label="Carte des chantiers, SAV et rendez-vous" />;
}
