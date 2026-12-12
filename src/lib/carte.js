// Outils de la carte : distance et regroupement des points proches (pour organiser des tournées)

/** Distance à vol d'oiseau en km (formule de haversine) */
export function distanceKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Regroupe les points situés à moins de `rayon` km les uns des autres (regroupement glouton autour du point le plus entouré).
 * Ne garde que les groupes d'au moins `min` points. Renvoie [{ centre, points, rayonMax }] du plus gros au plus petit.
 */
export function regrouper(points, rayon = 8, min = 2) {
  const restants = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.lat || p.lng));
  const groupes = [];
  while (restants.length) {
    let meilleur = null, voisinsMeilleur = [];
    for (const p of restants) {
      const v = restants.filter((q) => distanceKm(p, q) <= rayon);
      if (v.length > voisinsMeilleur.length) { meilleur = p; voisinsMeilleur = v; }
    }
    if (!meilleur || voisinsMeilleur.length < min) break;
    const centre = { lat: voisinsMeilleur.reduce((s, p) => s + p.lat, 0) / voisinsMeilleur.length, lng: voisinsMeilleur.reduce((s, p) => s + p.lng, 0) / voisinsMeilleur.length };
    groupes.push({ centre, points: voisinsMeilleur, rayonMax: Math.max(...voisinsMeilleur.map((p) => distanceKm(centre, p))) });
    for (const p of voisinsMeilleur) restants.splice(restants.indexOf(p), 1);
  }
  return groupes;
}

/** Nom de la commune la plus fréquente d'un groupe (pour le titre) */
export function communeDominante(points) {
  const n = {};
  points.forEach((p) => { if (p.ville) n[p.ville] = (n[p.ville] || 0) + 1; });
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Secteur';
}
