const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const euro = (v, dec = false) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : (dec ? eur2 : eur0).format(Number(v)));
export const pct = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : `${num1.format(Number(v))} %`);
export const nombre = (v) => (v === null || v === undefined ? '—' : num1.format(Number(v)));
export const heures = (minutes) => {
  if (minutes === null || minutes === undefined) return '—';
  const m = Math.round(Number(minutes));
  const h = Math.floor(Math.abs(m) / 60), r = Math.abs(m) % 60;
  return `${m < 0 ? '-' : ''}${h} h ${String(r).padStart(2, '0')}`;
};

/** JJ/MM/AAAA */
export const dateFr = (d) => {
  if (!d) return '—';
  const x = typeof d === 'string' && d.length === 10 ? new Date(d + 'T12:00:00') : new Date(d);
  return x.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
export const heureFr = (d) => (d ? new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—');
export const dateHeureFr = (d) => (d ? `${dateFr(d)} ${heureFr(d)}` : '—');
export const jourLong = (d) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** Date ISO locale (AAAA-MM-JJ) sans décalage UTC */
export const isoJour = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const ajouterJours = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const debutSemaine = (d) => { const x = new Date(d); const j = (x.getDay() + 6) % 7; x.setDate(x.getDate() - j); x.setHours(0, 0, 0, 0); return x; };
export const moisNom = (i) => ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'][i];

/** Pour les champs <input type="datetime-local"> */
export const versLocalInput = (d) => {
  if (!d) return '';
  const x = new Date(d);
  return `${isoJour(x)}T${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
};

export const nomComplet = (p) => (p ? `${p.prenom || ''} ${p.nom || ''}`.trim() || p.email : '—');
export const nomClient = (c) => (c ? [c.civilite, c.prenom, c.nom].filter(Boolean).join(' ') + (c.societe ? ` — ${c.societe}` : '') : '—');
/** Ouvre Waze en navigation directe vers l'adresse (appli sur téléphone, site sinon) */
export const lienWaze = (adresse) => `https://waze.com/ul?q=${encodeURIComponent(adresse || '')}&navigate=yes`;
export const lienGps = (adresse) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(adresse || '')}`;

/** N° de semaine ISO (lundi → dimanche) d'une date ou d'une chaîne « AAAA-MM-JJ » */
export function semaineDe(d) {
  if (!d) return null;
  const x = typeof d === 'string' ? new Date(`${d.slice(0, 10)}T12:00:00Z`) : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12));
  if (Number.isNaN(x.getTime())) return null;
  const j = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - j + 3);
  const p = new Date(Date.UTC(x.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((x - p) / 86400000 - 3 + ((p.getUTCDay() + 6) % 7)) / 7);
}
