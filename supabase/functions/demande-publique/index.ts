// LMS PILOTAGE — Réception des demandes de travaux (formulaire public, site internet, ProFusion AI)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { PROFUSION } from "./marque.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SOURCES = ["site", "profusion", "telephone", "salon", "showroom", "recommandation", "revelhome", "autre"];
const t = (v: unknown, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "") || null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const agenceValide = typeof b.agence === "string" && /^[0-9a-f-]{36}$/.test(b.agence) ? b.agence : null;
    // Identité de l'entreprise affichée en tête du formulaire (nom, adresse, logo : informations publiques)
    if (b.action === "identite") {
      if (!agenceValide) return json({ entreprise: null });
      const adm = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const { data: pa } = await adm.from("parametres_agence").select("raison_sociale, adresse, reglages").eq("agence_id", agenceValide).maybeSingle();
      return json({ entreprise: pa ? { raison_sociale: pa.raison_sociale, adresse: pa.adresse, logo_url: pa.reglages?.logo_url || null } : null });
    }
    if (PROFUSION && !agenceValide) return json({ error: "Lien de formulaire incomplet : contactez directement l'entreprise." }, 400);
    if (b.site_web) return json({ ok: true }); // champ piège anti-robots
    if (!t(b.nom) || (!t(b.telephone) && !t(b.email))) return json({ error: "Nom et téléphone ou e-mail obligatoires." }, 400);
    if (!b.consentement_rgpd) return json({ error: "Merci d'accepter d'être recontacté." }, 400);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    let agence_id: string | null = null;
    if (typeof b.agence === "string" && /^[0-9a-f-]{36}$/.test(b.agence)) agence_id = b.agence;
    const { error } = await admin.from("demandes").insert({
      source: SOURCES.includes(b.source) ? b.source : "site", nom: t(b.nom, 120), prenom: t(b.prenom, 120), telephone: t(b.telephone, 40), email: t(b.email, 160),
      adresse: t(b.adresse), code_postal: t(b.code_postal, 10), ville: t(b.ville, 120), projet: t(b.projet, 3000),
      familles: Array.isArray(b.familles) ? b.familles.slice(0, 10).map(String) : [], budget: t(b.budget, 60), delai: t(b.delai, 60),
      agence_id, consentement_rgpd: true,
    });
    if (error) return json({ error: "Enregistrement impossible, réessayez." }, 500);
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
