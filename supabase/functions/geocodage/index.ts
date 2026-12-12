import { mfaManquant, MSG_MFA } from "./marque.ts";
// LMS PILOTAGE — géocodage des adresses (chantiers, SAV, rendez-vous) avec l'API Adresse de l'État (api-adresse.data.gouv.fr)
// Appel : utilisateur connecté (bureau) ou x-lms-secret (tâche planifiée). Traite un lot et indique ce qui reste.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-lms-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const propre = (s: string) => s.replace(/\s+/g, " ").replace(/\b(bat\.?|bât\.?|batiment|bâtiment|rdc|appt?\.?|appartement|étage|etage|lot|résidence|residence)\b.*?(?=,|\d{5}|$)/gi, " ").trim();

async function geocoder(adresse: string): Promise<{ lat: number; lng: number } | null> {
  const essais = [adresse, propre(adresse), (adresse.match(/\d{5}.*$/) || [""])[0]].filter((x, i, a) => x && x.length > 4 && a.indexOf(x) === i);
  for (const q of essais) {
    const r = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(q.slice(0, 200))}&limit=1`);
    if (!r.ok) { await new Promise((ok) => setTimeout(ok, 600)); continue; }
    const j = await r.json();
    const f = j.features?.[0];
    if (f && f.properties?.score > 0.35) return { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
    const viaSecret = secret && req.headers.get("x-lms-secret") === secret;
    if (!viaSecret) {
      const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
      const { data: u } = await admin.auth.getUser(jwt);
      if (!u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
      if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
      const { data: moi } = await admin.from("profils").select("role, actif").eq("id", u.user.id).single();
      if (!moi?.actif) return json({ error: "Accès refusé." }, 403);
    }
    const LOT = 120;
    let traites = 0, trouves = 0;
    const tables: [string, string][] = [["chantiers", "adresse, code_postal, ville"], ["sav", "adresse"], ["evenements", "adresse, chantier_id"]];
    for (const [t, cols] of tables) {
      if (traites >= LOT) break;
      const { data: lignes } = await admin.from(t).select(`id, ${cols}, geo_adresse`).is("lat", null).limit(LOT - traites);
      const aFaire = (lignes || []) as Record<string, string | null>[];
      // Les rendez-vous rattachés à un dossier prennent la position du dossier
      const posDossier = new Map<string, { lat: number; lng: number }>();
      if (t === "evenements") {
        const ids = [...new Set(aFaire.map((e) => e.chantier_id).filter(Boolean))] as string[];
        if (ids.length) { const { data } = await admin.from("chantiers").select("id, lat, lng").in("id", ids).not("lat", "is", null); (data || []).forEach((c) => posDossier.set(c.id, { lat: c.lat, lng: c.lng })); }
      }
      let i = 0;
      const ouvrier = async () => {
        while (i < aFaire.length) {
          const l = aFaire[i++]; traites++;
          const texte = t === "chantiers" ? [l.adresse, l.code_postal, l.ville].filter(Boolean).join(" ") : String(l.adresse || "");
          let pos = t === "evenements" && l.chantier_id ? posDossier.get(l.chantier_id) || null : null;
          if (!pos && texte.trim().length > 4) pos = await geocoder(texte);
          if (pos) trouves++;
          // Adresse introuvable : on la marque (lat = 0) pour ne pas la retenter à chaque fois
          await admin.from(t).update({ lat: pos?.lat ?? 0, lng: pos?.lng ?? 0, geo_adresse: texte || null }).eq("id", l.id);
        }
      };
      await Promise.all([ouvrier(), ouvrier(), ouvrier(), ouvrier()]);
    }
    const restes = await Promise.all(tables.map(([t]) => admin.from(t).select("id", { count: "exact", head: true }).is("lat", null)));
    return json({ ok: true, traites, trouves, reste: restes.reduce((s, r) => s + (r.count || 0), 0) });
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
