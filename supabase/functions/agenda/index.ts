// LMS PILOTAGE / PROFUSION PILOTAGE — flux d'agenda personnel (iCalendar), pour Google Agenda, iPhone, Outlook.
// Public par nature (les logiciels d'agenda ne savent pas se connecter) : l'accès repose sur un jeton secret
// de 256 bits, vérifié par la base (seule son empreinte y est stockée). Lecture seule, aucun montant.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { APPLI, SITE } from "./marque.ts";

const CATEGORIES: Record<string, string> = {
  pose: "Pose", finition: "Finition", metrage: "Métré", sav: "SAV", depannage: "Dépannage", livraison: "Livraison",
  rdv: "Rendez-vous", rdv_commercial: "Rendez-vous", reunion: "Réunion", conge: "Congé", absence: "Absence", autre: "",
};

/** Échappement iCalendar (RFC 5545 §3.3.11) */
const esc = (t: string) => String(t ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** Date UTC au format iCalendar */
const dt = (d: string) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Pliage des lignes à 75 octets (RFC 5545 §3.1) */
function plier(ligne: string) {
  const o = new TextEncoder().encode(ligne);
  if (o.length <= 75) return ligne;
  const morceaux: string[] = [];
  let courant = "", taille = 0;
  for (const car of ligne) {
    const t = new TextEncoder().encode(car).length;
    if (taille + t > (morceaux.length ? 74 : 75)) { morceaux.push(courant); courant = ""; taille = 0; }
    courant += car; taille += t;
  }
  morceaux.push(courant);
  return morceaux.join("\r\n ");
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Méthode non autorisée", { status: 405 });
  const url = new URL(req.url);
  const jeton = (url.searchParams.get("t") || "").replace(/\.ics$/, "");
  if (!/^[a-f0-9]{64}$/.test(jeton)) return new Response("Lien invalide", { status: 404 });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await admin.rpc("evenements_agenda", { p_jeton: jeton });
  if (error) return new Response("Indisponible", { status: 503 });
  // Lien inconnu, révoqué, ou compte désactivé : on ne dit pas lequel
  if (!data) return new Response("Lien invalide", { status: 404 });

  const maintenant = dt(new Date().toISOString());
  const lignes = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${APPLI}//Planning//FR`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(APPLI)} — mes interventions`, "X-WR-TIMEZONE:Europe/Paris", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ];
  for (const e of data as Array<{ id: string; titre: string; categorie: string; debut: string; fin: string; adresse: string | null; statut: string | null; maj: string | null; societe: string | null }>) {
    const cat = CATEGORIES[e.categorie] ?? "";
    const titre = cat && !String(e.titre || "").toLowerCase().startsWith(cat.toLowerCase()) ? `${cat} — ${e.titre || ""}` : (e.titre || cat || "Intervention");
    lignes.push(
      "BEGIN:VEVENT",
      `UID:${e.id}@${new URL(SITE).host}`,
      `DTSTAMP:${maintenant}`,
      `LAST-MODIFIED:${dt(e.maj || new Date().toISOString())}`,
      `DTSTART:${dt(e.debut)}`,
      `DTEND:${dt(e.fin && new Date(e.fin) > new Date(e.debut) ? e.fin : new Date(new Date(e.debut).getTime() + 3600000).toISOString())}`,
      `SUMMARY:${esc(titre)}`,
      ...(e.adresse ? [`LOCATION:${esc(e.adresse)}`] : []),
      `DESCRIPTION:${esc(`Détail et consignes dans ${APPLI} : ${SITE}/planning`)}`,
      `STATUS:${e.statut === "a_confirmer" ? "TENTATIVE" : "CONFIRMED"}`,
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  lignes.push("END:VCALENDAR");
  const corps = lignes.map(plier).join("\r\n") + "\r\n";
  return new Response(req.method === "HEAD" ? null : corps, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="planning.ics"',
      "Cache-Control": "private, max-age=900",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
});
