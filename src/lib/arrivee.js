// Heure d'arrivée estimée : position du téléphone -> adresse du rendez-vous (itinéraire routier OSRM),
// avec une marge pour la circulation, puis SMS prêt à envoyer au client.
const MARGE = 1.15;

export const arrondi5 = (d) => { const x = new Date(d); x.setSeconds(0, 0); x.setMinutes(Math.ceil(x.getMinutes() / 5) * 5); return x; };

export function heureArrivee(maintenant, secondes) {
  return arrondi5(new Date(new Date(maintenant).getTime() + secondes * MARGE * 1000));
}

export const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;

export function messageArrivee({ prenom, societe, heure }) {
  const de = (n) => (/^les\s/i.test(n) ? `des ${n.slice(4)}` : /^le\s/i.test(n) ? `du ${n.slice(3)}` : `de ${n}`);
  const qui = [prenom, societe && de(societe)].filter(Boolean).join(' ');
  return `Bonjour, ${qui ? `c'est ${qui}. ` : ''}Je suis en route, j'arriverai chez vous vers ${hhmm(heure)}. À tout à l'heure !`;
}

export function lienSms(telephone, texte, agent = navigator.userAgent) {
  let num = String(telephone || '').replace(/[^\d+]/g, '');
  if (/^0\d{9}$/.test(num)) num = '+33' + num.slice(1);
  const sep = /iPhone|iPad|iPod/i.test(agent) ? '&' : '?';
  return `sms:${num}${sep}body=${encodeURIComponent(texte)}`;
}

export const positionTelephone = () => new Promise((ok, ko) => {
  if (!navigator.geolocation) return ko(new Error('Position indisponible sur cet appareil'));
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
    () => ko(new Error('Autorisez la localisation pour calculer l’heure d’arrivée')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
});

export async function geocoder(adresse) {
  const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(String(adresse).slice(0, 200))}&limit=1`);
  const f = (await r.json()).features?.[0];
  return f ? { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] } : null;
}

export async function dureeTrajet(de, vers) {
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${de.lng},${de.lat};${vers.lng},${vers.lat}?overview=false`);
  const j = await r.json();
  if (j.code !== 'Ok' || !j.routes?.length) throw new Error('Itinéraire introuvable');
  return j.routes[0].duration;
}
