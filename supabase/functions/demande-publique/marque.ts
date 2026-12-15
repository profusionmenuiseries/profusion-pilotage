// Identité de l'instance (LMS Pilotage ou ProFusion Pilotage), réglée par les secrets de la fonction :
//   MARQUE = "lms" (défaut) | "profusion"
// En instance ProFusion, chaque adhérent apparaît sous sa propre raison sociale : aucun nom par défaut.
// (la base ProFusion Pilotage est aussi reconnue à son identifiant, pour ne jamais dépendre d'un réglage oublié)
export const PROFUSION = (Deno.env.get("MARQUE") ?? "lms") === "profusion" || (Deno.env.get("SUPABASE_URL") ?? "").includes("funlmyruqluliggxiksh");
export const APPLI = PROFUSION ? "ProFusion Pilotage" : "LMS Pilotage";
export const ENTREPRISE_DEFAUT = PROFUSION ? "votre artisan" : "Les Menuiseries du Soleil";
/** Nom de l'entreprise affiché au client */
export const nomEntreprise = (raison?: string | null) => (raison || "").trim() || ENTREPRISE_DEFAUT;
/** Adresse publique de l'application (liens envoyés aux clients et aux équipes) */
export const SITE = Deno.env.get("SITE_URL") ?? (PROFUSION ? "https://profusion-pilotage.vercel.app" : "https://lms-pilotage.vercel.app");
/** Expéditeur par défaut si l'agence n'a pas renseigné le sien (doit être validé chez Brevo).
 *  Jamais écrit dans le code : réglé par le secret EXPEDITEUR_DEFAUT des fonctions. Inutile en instance ProFusion
 *  (chaque adhérent envoie depuis sa propre adresse). */
export const EXPEDITEUR_DEFAUT = Deno.env.get("EXPEDITEUR_DEFAUT") ?? "";
/** Logo par défaut de l'instance */
export const LOGO_DEFAUT = `${SITE}${PROFUSION ? "/profusion/logo.png" : "/logo.png"}`;

/** Clé Brevo : celle de l'agence en instance ProFusion (chaque adhérent a son propre compte), sinon la clé commune */
// deno-lint-ignore no-explicit-any
export async function cleBrevo(admin: any, agence?: string | null): Promise<string | null> {
  if (PROFUSION) return agence ? ((await admin.rpc("cle_agence", { p_agence: agence, p_nom: "brevo_api_key" })).data as string | null) : null;
  return (await admin.rpc("config_serveur", { p_nom: "brevo_api_key" })).data as string | null;
}

/**
 * Double authentification : un compte à privilèges (dirigeant, accès aux chiffres, opérateur console) doit avoir validé
 * son 2e facteur. Vérifié par la base (etat_mfa) avec le jeton de l'utilisateur. En cas de doute : refus.
 */
export async function mfaManquant(jwt: string): Promise<boolean> {
  if (!PROFUSION) return false;
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/etat_mfa`, {
      method: "POST",
      headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY")!, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok) return true;
    const e = await r.json();
    return !!e?.requis && !e?.valide;
  } catch { return true; }
}
export const MSG_MFA = "Double authentification requise : validez votre code de sécurité puis réessayez.";
