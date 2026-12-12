// PROFUSION PILOTAGE — Météo du planning : prévisions sur 14 jours à l'adresse de la société de l'utilisateur.
// Données envoyées aux services météo : uniquement la position de la SOCIÉTÉ (jamais l'adresse d'un client).
// Géocodage : API Adresse (État, data.gouv.fr). Prévisions : Open-Meteo (clé OPEN_METEO_KEY pour l'usage commercial).
// Vigilance officielle : API « Données publiques Vigilance » de Météo-France (clé METEOFRANCE_API_KEY, secret de la fonction).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { mfaManquant, MSG_MFA } from "./marque.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const FRAICHEUR_MS = 1 * 3600 * 1000;
const COULEURS: Record<number, string> = { 1: "verte", 2: "jaune", 3: "orange", 4: "rouge" };
const PHENOMENES: Record<string, string> = { "1": "vent violent", "2": "pluie-inondation", "3": "orages", "4": "crues", "5": "neige-verglas", "6": "canicule", "7": "grand froid", "8": "avalanches", "9": "vagues-submersion" };
type Vigilance = { echeance: string; debut: string; fin: string; couleur: string; niveau: number; phenomenes: string[] };

/** Vigilance Météo-France du département (aujourd'hui et demain) ; vide si pas de clé ou service indisponible */
async function vigilance(departement: string | null): Promise<Vigilance[] | null> {
  const cle = Deno.env.get("METEOFRANCE_API_KEY");
  if (!cle || !departement) return null;
  try {
    const r = await fetch("https://public-api.meteofrance.fr/public/DPVigilance/v1/cartevigilance/encours", { headers: { apikey: cle, accept: "application/json" } });
    if (!r.ok) return null;
    const p = (await r.json())?.product;
    const out: Vigilance[] = [];
    for (const per of p?.periods || []) {
      const d = (per?.timelaps?.domain_ids || []).find((x: { domain_id: string }) => String(x.domain_id) === departement);
      if (!d) continue;
      const niveau = Number(d.max_color_id) || 1;
      const phenomenes = (d.phenomenon_items || []).filter((x: { phenomenon_max_color_id: number }) => Number(x.phenomenon_max_color_id) >= 2)
        .map((x: { phenomenon_id: string; phenomenon_max_color_id: number }) => `${PHENOMENES[String(x.phenomenon_id)] || "phénomène"} (${COULEURS[Number(x.phenomenon_max_color_id)]})`);
      out.push({ echeance: per.echeance, debut: per.begin_validity_time, fin: per.end_validity_time, couleur: COULEURS[niveau] || "verte", niveau, phenomenes });
    }
    return out;
  } catch { return null; }
}

type Jour = { date: string; code: number; tmin: number; tmax: number; pluie: number; rafales: number; alertes: string[] };

/** Alertes utiles à la pose (seuils volontairement prudents) */
export function alertesDuJour(j: { tmin: number; pluie: number; rafales: number }): string[] {
  const a: string[] = [];
  if (j.tmin < 5) a.push(`Gel / froid (${Math.round(j.tmin)} °C) : silicone et collage déconseillés`);
  if (j.pluie >= 5) a.push(`Pluie (${Math.round(j.pluie)} mm)`);
  if (j.rafales >= 60) a.push(`Vent fort (rafales ${Math.round(j.rafales)} km/h) : attention aux grandes baies et aux stores`);
  return a;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
    if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
    // La société est celle du compte : jamais un identifiant envoyé par le navigateur
    const { data: moi } = await admin.from("profils").select("agence_id, actif").eq("id", u.user.id).single();
    if (!moi?.actif || !moi.agence_id) return json({ jours: [], raison: "Aucune société" });
    const agence = moi.agence_id as string;

    const { data: pa } = await admin.from("parametres_agence").select("adresse").eq("agence_id", agence).maybeSingle();
    const adresse = String(pa?.adresse || "").trim();
    const { data: cache } = await admin.from("meteo_cache").select("*").eq("agence_id", agence).maybeSingle();
    if (cache && cache.adresse === adresse && Date.now() - new Date(cache.maj).getTime() < FRAICHEUR_MS) return json({ jours: cache.jours, vigilance: cache.vigilance || [], departement: cache.departement, maj: cache.maj });
    if (!adresse) return json({ jours: [], raison: "Renseignez l'adresse de votre société dans Paramètres pour afficher la météo." });

    const memeAdresse = cache?.adresse === adresse;
    let lat = memeAdresse ? Number(cache.latitude) : NaN, lon = memeAdresse ? Number(cache.longitude) : NaN;
    let departement: string | null = memeAdresse ? cache.departement : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !departement) {
      const g = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(adresse)}&limit=1`);
      const f = g.ok ? (await g.json())?.features?.[0] : null;
      if (!f) return json({ jours: [], raison: "Adresse de la société introuvable : vérifiez-la dans Paramètres." });
      [lon, lat] = f.geometry.coordinates;
      departement = String(f.properties?.context || "").split(",")[0].trim() || null;
    }
    const cle = Deno.env.get("OPEN_METEO_KEY");
    const base = cle ? "https://customer-api.open-meteo.com/v1/forecast" : "https://api.open-meteo.com/v1/forecast";
    const params = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), daily: "weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum,wind_gusts_10m_max", timezone: "Europe/Paris", forecast_days: "14" });
    if (cle) params.set("apikey", cle);
    const r = await fetch(`${base}?${params}`);
    if (!r.ok) return json({ jours: cache?.jours || [], raison: "Service météo indisponible" });
    const d = (await r.json()).daily;
    const jours: Jour[] = (d?.time || []).map((date: string, i: number) => {
      const j = { date, code: d.weather_code[i], tmin: d.temperature_2m_min[i], tmax: d.temperature_2m_max[i], pluie: d.precipitation_sum[i] || 0, rafales: d.wind_gusts_10m_max[i] || 0 };
      return { ...j, alertes: alertesDuJour(j) };
    });
    const vig = (await vigilance(departement)) ?? (memeAdresse ? cache?.vigilance || [] : []);
    const maj = new Date().toISOString();
    await admin.from("meteo_cache").upsert({ agence_id: agence, adresse, latitude: lat, longitude: lon, departement, jours, vigilance: vig, maj });
    return json({ jours, vigilance: vig, departement, maj });
  } catch (e) {
    return json({ error: "Erreur serveur : " + (e as Error).message }, 500);
  }
});
