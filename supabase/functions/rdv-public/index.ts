// LMS PILOTAGE — prise de rendez-vous en ligne (page publique) : créneaux libres et réservation
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { PROFUSION } from "./marque.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const t = (v: unknown, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "") || null;

/** Décalage (minutes) de l'heure de Paris pour une date donnée */
function decalageParis(d: Date) {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", timeZoneName: "shortOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value || "GMT+1";
  const m = s.match(/GMT([+-]\d+)(?::(\d+))?/);
  return m ? Number(m[1]) * 60 + Math.sign(Number(m[1])) * Number(m[2] || 0) : 60;
}
/** Date UTC correspondant à jour (AAAA-MM-JJ) + heure (HH:MM) à Paris */
function paris(jour: string, hm: string) {
  const [h, mi] = hm.split(":").map(Number);
  const approx = new Date(`${jour}T${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}:00Z`);
  return new Date(approx.getTime() - decalageParis(approx) * 60000);
}
const jourParis = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d); // AAAA-MM-JJ
const jourSemaine = (jour: string) => { const j = new Date(`${jour}T12:00:00Z`).getUTCDay(); return j === 0 ? 7 : j; }; // 1 = lundi

// deno-lint-ignore no-explicit-any
async function contexte(admin: any, agence: string | null) {
  // Une page de rendez-vous par agence (?agence=…) : réglages, commerciaux et planning de CETTE agence uniquement
  if (agence) {
    const { data: p } = await admin.rpc("parametres_agence_effectifs", { p_agence: agence });
    const { data: membres } = await admin.from("profils").select("id").eq("actif", true).eq("agence_id", agence).in("role", ["commercial", "direction"]);
    const ids = (membres || []).map((x: { id: string }) => x.id);
    let resp: string[] = (p?.rdv_responsables || []).filter((id: string) => ids.includes(id));
    if (!resp.length) resp = ids;
    const { data: pa } = await admin.from("parametres_agence").select("raison_sociale, adresse, reglages").eq("agence_id", agence).maybeSingle();
    return { p, resp, agence, entreprise: pa ? { raison_sociale: pa.raison_sociale, adresse: pa.adresse, logo_url: pa.reglages?.logo_url || null } : null };
  }
  // Instance ProFusion : plusieurs entreprises indépendantes, l'agence est obligatoire
  if (PROFUSION) return { p: null, resp: [], agence: null, entreprise: null };
  const { data: p } = await admin.from("parametres").select("rdv_actif, rdv_duree_min, rdv_plages, rdv_responsables, rdv_delai_min_heures").eq("id", 1).single();
  let resp: string[] = p?.rdv_responsables || [];
  if (!resp.length) resp = ((await admin.from("profils").select("id").eq("actif", true).in("role", ["commercial", "direction"])).data || []).map((x: { id: string }) => x.id);
  return { p, resp, agence: null, entreprise: null };
}

// deno-lint-ignore no-explicit-any
async function creneaux(admin: any, p: any, resp: string[], jours = 21) {
  const duree = Number(p.rdv_duree_min) || 60;
  const debutMin = Date.now() + (Number(p.rdv_delai_min_heures) || 24) * 3600000;
  const fin = new Date(Date.now() + (jours + 1) * 86400000);
  const { data: evts } = await admin.from("evenements").select("debut, fin, responsable_id, equipe").neq("statut", "annule").lt("debut", fin.toISOString()).gte("fin", new Date().toISOString());
  const occupe = (id: string, a: Date, b: Date) => (evts || []).some((e: { debut: string; fin: string; responsable_id: string; equipe: string[] }) =>
    (e.responsable_id === id || (e.equipe || []).includes(id)) && new Date(e.debut) < b && new Date(e.fin) > a);
  const out: { debut: string; fin: string; libre: string }[] = [];
  for (let i = 0; i <= jours; i++) {
    const jour = jourParis(new Date(Date.now() + i * 86400000));
    for (const pl of (p.rdv_plages || []).filter((x: { jour: number }) => Number(x.jour) === jourSemaine(jour))) {
      let a = paris(jour, pl.debut); const limite = paris(jour, pl.fin);
      while (a.getTime() + duree * 60000 <= limite.getTime()) {
        const b = new Date(a.getTime() + duree * 60000);
        if (a.getTime() >= debutMin) {
          const libre = resp.find((id) => !occupe(id, a, b));
          if (libre) out.push({ debut: a.toISOString(), fin: b.toISOString(), libre });
        }
        a = b;
      }
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const agenceDemandee = typeof b.agence === "string" && /^[0-9a-f-]{36}$/.test(b.agence) ? b.agence : null;
    const { p, resp, agence, entreprise } = await contexte(admin, agenceDemandee);
    if (!p?.rdv_actif) return json({ actif: false, entreprise });

    if (b.action === "creneaux") {
      const c = await creneaux(admin, p, resp);
      return json({ actif: true, entreprise, duree: p.rdv_duree_min, creneaux: c.map(({ debut, fin }) => ({ debut, fin })) });
    }

    if (b.action === "reserver") {
      if (b.site_web) return json({ ok: true }); // piège anti-robots
      if (!t(b.nom) || !t(b.telephone)) return json({ error: "Nom et téléphone obligatoires." }, 400);
      if (!b.consentement_rgpd) return json({ error: "Merci d'accepter d'être recontacté." }, 400);
      const choisi = (await creneaux(admin, p, resp)).find((c) => c.debut === b.debut);
      if (!choisi) return json({ error: "Ce créneau vient d'être pris. Merci d'en choisir un autre." }, 409);
      const adresse = [t(b.adresse), t(b.code_postal, 10), t(b.ville, 120)].filter(Boolean).join(" ");
      const qui = [t(b.prenom, 120), t(b.nom, 120)].filter(Boolean).join(" ");
      const quand = new Date(choisi.debut).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full", timeStyle: "short" });
      const { data: dem } = await admin.from("demandes").insert({
        source: "site", nom: t(b.nom, 120), prenom: t(b.prenom, 120), telephone: t(b.telephone, 40), email: t(b.email, 160), adresse: t(b.adresse), code_postal: t(b.code_postal, 10), ville: t(b.ville, 120),
        projet: `[Rendez-vous pris en ligne : ${quand}] ${t(b.projet, 2500) || ""}`.trim(), familles: Array.isArray(b.familles) ? b.familles.slice(0, 10).map(String) : [],
        statut: "rdv_pris", commercial_id: choisi.libre, consentement_rgpd: true, ...(agence ? { agence_id: agence } : {}),
      }).select("id").single();
      await admin.from("evenements").insert({
        titre: `RDV commercial — ${qui}`, categorie: "rdv_commercial", debut: choisi.debut, fin: choisi.fin, responsable_id: choisi.libre, adresse: adresse || null,
        instructions: [`Rendez-vous pris en ligne. Tél. ${t(b.telephone, 40)}`, t(b.email, 160), t(b.projet, 2500)].filter(Boolean).join("\n"), created_by: choisi.libre, ...(agence ? { agence_id: agence } : {}),
      });
      await admin.from("notifications").insert({ user_id: choisi.libre, titre: "Nouveau rendez-vous pris en ligne", message: `${qui} — ${quand}${adresse ? " — " + adresse : ""}`, lien: "/planning" });
      return json({ ok: true, quand, demande: dem?.id });
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
