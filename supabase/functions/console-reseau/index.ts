// PROFUSION PILOTAGE — Console ProFusion : ouverture, suspension et suivi d'usage des accès adhérents.
// Réservée aux opérateurs ProFusion (table operateurs_console) ou à ProFusion Connect (clé partagée CLE_CONNECT).
// La console ne lit JAMAIS les clients, dossiers ou chiffres d'un adhérent : seulement l'usage (comptes, connexions, volumes).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { SITE, APPLI, mfaManquant, MSG_MFA } from "./marque.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cle-connect",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const t = (v: unknown, n = 200) => (typeof v === "string" ? v.trim().slice(0, n) : "") || null;
const FORMULES = ["decouverte", "essor", "premium"];

// Logo de l'adhérent à l'ouverture : image fournie par la Console (data:image/…;base64) ou chemin du logo dans ProFusion Connect
// (/logos/… sur espace.profusionmenuiseries.fr, seul site lu : pas d'adresse libre, donc pas de requête vers un autre serveur).
// PNG, JPEG ou WebP vérifiés sur leurs premiers octets (jamais de SVG), 2 Mo au plus. Un échec n'empêche pas l'ouverture.
const SITE_CONNECT = "https://espace.profusionmenuiseries.fr";
const TYPES_LOGO: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
function typeImage(o: Uint8Array): string | null {
  if (o[0] === 0x89 && o[1] === 0x50 && o[2] === 0x4e && o[3] === 0x47) return "png";
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return "jpg";
  if (String.fromCharCode(...o.slice(0, 4)) === "RIFF" && String.fromCharCode(...o.slice(8, 12)) === "WEBP") return "webp";
  return null;
}
// deno-lint-ignore no-explicit-any
async function poserLogo(admin: any, agence: string, source: unknown): Promise<boolean> {
  try {
    if (typeof source !== "string" || !source) return false;
    let octets: Uint8Array | null = null;
    const m = source.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (m) {
      if (m[2].length > 2_800_000) return false;
      octets = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    } else {
      const chemin = source.startsWith(SITE_CONNECT + "/") ? source.slice(SITE_CONNECT.length) : source;
      if (!/^\/[\w\-/]+\.(png|jpe?g|webp)$/i.test(chemin) || chemin.includes("..")) return false;
      const r = await fetch(SITE_CONNECT + chemin, { redirect: "error" });
      if (!r.ok) return false;
      octets = new Uint8Array(await r.arrayBuffer());
    }
    if (!octets || octets.length > 2_000_000) return false;
    const ext = typeImage(octets);
    if (!ext) return false;
    const fichier = `${agence}/logo-${Date.now()}.${ext}`;
    const { error } = await admin.storage.from("logos").upload(fichier, octets, { contentType: TYPES_LOGO[ext], upsert: true });
    if (error) return false;
    const url = admin.storage.from("logos").getPublicUrl(fichier).data.publicUrl;
    const { data: p } = await admin.from("parametres_agence").select("reglages").eq("agence_id", agence).maybeSingle();
    const { error: e2 } = await admin.from("parametres_agence").update({ reglages: { ...(p?.reglages || {}), logo_url: url } }).eq("agence_id", agence);
    return !e2;
  } catch { return false; }
}

function motDePasse() {
  const a = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const o = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(o, (x) => a[x % a.length]).join("") + "!";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));

    // Qui appelle : ProFusion Connect (clé serveur) ou un opérateur connecté
    let operateur: string | null = null;
    const cle = req.headers.get("x-cle-connect");
    const cleAttendue = Deno.env.get("CLE_CONNECT");
    const viaConnect = !!cle && !!cleAttendue && cle === cleAttendue;
    // Appel par la base (pg_net) avec le secret serveur rangé dans le coffre : ouverture d'accès uniquement
    const secretServeur = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
    const viaServeur = !!secretServeur && req.headers.get("x-lms-secret") === secretServeur && body.action === "ouvrir";
    if (!viaConnect && !viaServeur) {
      const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
      const { data: u } = await admin.auth.getUser(jwt);
      if (!u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
      if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
      const { data: op } = await admin.from("operateurs_console").select("user_id").eq("user_id", u.user.id).maybeSingle();
      if (body.action === "moi") return json({ operateur: !!op });
      if (!op) return json({ error: "Console réservée à l'équipe ProFusion." }, 403);
      operateur = u.user.id;
    }

    // Comptes (auth) de tous les collaborateurs d'une société
    const comptesSociete = async (societe: string) => {
      const { data: ag } = await admin.from("agences").select("id").eq("societe_id", societe);
      const ids = (ag || []).map((a) => a.id);
      if (!ids.length) return [];
      const { data: p } = await admin.from("profils").select("id").in("agence_id", ids);
      return (p || []).map((x) => x.id);
    };

    if (body.action === "lister") {
      const { data, error } = await admin.rpc("usage_adherents");
      if (error) return json({ error: error.message }, 500);
      // État des connexions logiciels (branché / erreur + date) : jamais la clé ni l'identifiant
      const { data: cnx } = await admin.rpc("connexions_adherents");
      // deno-lint-ignore no-explicit-any
      const parSoc: Record<string, any> = {};
      // deno-lint-ignore no-explicit-any
      (cnx || []).forEach((c: any) => { (parSoc[c.societe_id] ||= {})[c.service] = { statut: c.statut, maj_le: c.maj_le }; });
      // E-mails et SMS envoyés par le réseau ce mois-ci, par société (volumes seulement)
      const mois = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 7) + "-01";
      const [{ data: env }, { data: ags }] = await Promise.all([
        admin.from("envois_reseau").select("agence_id, emails, sms").eq("mois", mois),
        admin.from("agences").select("id, societe_id"),
      ]);
      const socDe: Record<string, string> = Object.fromEntries((ags || []).map((x) => [x.id, x.societe_id]));
      const envois: Record<string, { emails: number; sms: number }> = {};
      for (const e of env || []) { const so = socDe[e.agence_id]; if (!so) continue; const v = (envois[so] ||= { emails: 0, sms: 0 }); v.emails += e.emails; v.sms += e.sms; }
      // deno-lint-ignore no-explicit-any
      return json({ adherents: (data || []).map((a: any) => ({ ...a, connexions: parSoc[a.societe_id] || {}, envois_mois: envois[a.societe_id] || { emails: 0, sms: 0 } })) });
    }

    if (body.action === "ouvrir") {
      const nomSociete = t(body.societe, 160);
      const email = t(body.email, 160)?.toLowerCase();
      if (!nomSociete || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Nom de la société et e-mail du dirigeant obligatoires." }, 400);
      const formule = FORMULES.includes(body.formule) ? body.formule : null;
      if (body.reference_connect) {
        const { data: deja } = await admin.from("adherents_acces").select("societe_id").eq("reference_connect", String(body.reference_connect)).maybeSingle();
        if (deja) return json({ error: "Cet adhérent a déjà un accès.", societe_id: deja.societe_id }, 409);
      }
      const { data: soc, error: e1 } = await admin.from("societes").insert({ nom: nomSociete, siret: t(body.siret, 20), adresse: t(body.adresse) }).select("id").single();
      if (e1) return json({ error: e1.message }, 400);
      const { data: ag, error: e2 } = await admin.from("agences").insert({ nom: t(body.agence, 120) || nomSociete, adresse: t(body.adresse), societe_id: soc.id }).select("id").single();
      if (e2) { await admin.from("societes").delete().eq("id", soc.id); return json({ error: e2.message }, 400); }
      await admin.from("parametres_agence").upsert({
        agence_id: ag.id, raison_sociale: nomSociete, adresse: t(body.adresse), telephone: t(body.telephone, 40), email, siret: t(body.siret, 20),
        titulaire_compte: nomSociete, acompte_pct: 30, attestation_tva_actif: true,
      }, { onConflict: "agence_id" });
      // Invitation par e-mail (modèle ProFusion) : la personne choisit elle-même son mot de passe, personne d'autre ne le voit
      const { data: compte, error: e3 } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: SITE,
        data: { prenom: t(body.prenom, 80) || "", nom: t(body.nom, 80) || "", telephone: t(body.telephone, 40) },
      });
      const annuler = async () => {
        if (compte?.user) await admin.auth.admin.deleteUser(compte.user.id);
        await admin.from("parametres_agence").delete().eq("agence_id", ag.id);
        await admin.from("agences").delete().eq("id", ag.id);
        await admin.from("societes").delete().eq("id", soc.id);
      };
      if (e3 || !compte?.user) {
        await annuler();
        return json({ error: e3?.message?.includes("already") ? "Un compte existe déjà avec cet e-mail." : (e3?.message || "Invitation impossible.") }, 400);
      }
      await admin.auth.admin.updateUserById(compte.user.id, { app_metadata: { role: "direction", agence_id: ag.id } });
      const { error: e4 } = await admin.from("profils").update({ role: "direction", actif: true, agence_id: ag.id, acces_chiffres: true }).eq("id", compte.user.id);
      const { error: e5 } = e4 ? { error: e4 } : await admin.from("adherents_acces").insert({
        societe_id: soc.id, statut: "actif", formule, reference_connect: t(body.reference_connect, 80), contact_email: email, ouvert_par: operateur,
      });
      if (e4 || e5) { await annuler(); return json({ error: (e4 || e5)!.message }, 400); }
      const logo = await poserLogo(admin, ag.id, body.logo);
      return json({ ok: true, societe_id: soc.id, agence_id: ag.id, identifiant: email, invitation_envoyee: true, site: SITE, logo });
    }

    if (body.action === "suspendre" || body.action === "reactiver") {
      const societe = String(body.societe_id || "");
      if (!/^[0-9a-f-]{36}$/.test(societe)) return json({ error: "Adhérent inconnu." }, 400);
      const actif = body.action === "reactiver";
      for (const id of await comptesSociete(societe)) await admin.auth.admin.updateUserById(id, { ban_duration: actif ? "none" : "876000h" });
      await admin.from("adherents_acces").upsert({ societe_id: societe, statut: actif ? "actif" : "suspendu", suspendu_le: actif ? null : new Date().toISOString() }, { onConflict: "societe_id" });
      return json({ ok: true, statut: actif ? "actif" : "suspendu" });
    }

    if (body.action === "formule") {
      const societe = String(body.societe_id || "");
      if (!/^[0-9a-f-]{36}$/.test(societe) || !FORMULES.includes(body.formule)) return json({ error: "Paramètres invalides." }, 400);
      await admin.from("adherents_acces").upsert({ societe_id: societe, formule: body.formule }, { onConflict: "societe_id" });
      return json({ ok: true });
    }

    // Dirigeant d'adhérent qui a perdu son téléphone : l'opérateur retire son 2e facteur (à réactiver à la prochaine connexion)
    if (body.action === "reinitialiser_mfa") {
      if (!operateur) return json({ error: "Réservé aux opérateurs ProFusion." }, 403);
      const societe = String(body.societe_id || "");
      const email = t(body.email, 160)?.toLowerCase();
      if (!/^[0-9a-f-]{36}$/.test(societe) || !email) return json({ error: "Adhérent et e-mail du compte obligatoires." }, 400);
      const ids = await comptesSociete(societe);
      const { data: p } = ids.length ? await admin.from("profils").select("id").in("id", ids).eq("email", email) : { data: [] };
      const cible = p?.[0]?.id;
      if (!cible) return json({ error: "Aucun compte avec cet e-mail chez cet adhérent." }, 404);
      const { data: f, error: fe } = await admin.auth.admin.mfa.listFactors({ userId: cible });
      if (fe) return json({ error: fe.message }, 400);
      for (const x of f?.factors || []) await admin.auth.admin.mfa.deleteFactor({ userId: cible, id: x.id });
      return json({ ok: true });
    }

    // ===== Espace admin : réservé aux opérateurs connectés (jamais via la clé ProFusion Connect) =====
    if (["voir_comme", "equipe", "equipe_ajouter", "envoi_reseau", "envoi_reseau_regler"].includes(body.action) && !operateur) return json({ error: "Réservé à l'équipe ProFusion." }, 403);

    // Compte d'envoi du réseau (e-mails et SMS de tous les adhérents) : état sans la clé, et réglage
    if (body.action === "envoi_reseau") {
      const { data } = await admin.rpc("etat_envoi_reseau");
      return json({ cle: !!data?.cle, expediteur: data?.expediteur || null });
    }
    if (body.action === "envoi_reseau_regler") {
      const cleBrevo = t(body.cle, 200);
      const expediteur = t(body.expediteur, 160)?.toLowerCase();
      if (cleBrevo && !/^xkeysib-[A-Za-z0-9-]{20,}$/.test(cleBrevo)) return json({ error: "Ce n'est pas une clé API Brevo (elle commence par xkeysib-)." }, 400);
      if (expediteur && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expediteur)) return json({ error: "Adresse d'expédition invalide." }, 400);
      if (!cleBrevo && !expediteur) return json({ error: "Rien à enregistrer." }, 400);
      if (cleBrevo) {
        const essai = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": cleBrevo, accept: "application/json" } });
        if (!essai.ok) return json({ error: "Brevo refuse cette clé." }, 400);
        const { error } = await admin.rpc("enregistrer_secret_reseau", { p_nom: "brevo_api_key", p_valeur: cleBrevo });
        if (error) return json({ error: error.message }, 400);
      }
      if (expediteur) {
        const { error } = await admin.rpc("enregistrer_secret_reseau", { p_nom: "expediteur_reseau", p_valeur: expediteur });
        if (error) return json({ error: error.message }, 400);
      }
      const { data } = await admin.rpc("etat_envoi_reseau");
      return json({ ok: true, cle: !!data?.cle, expediteur: data?.expediteur || null });
    }

    // Démo par rôle : ouvre l'appli avec le compte de démo du rôle choisi (société de démonstration, données fictives)
    if (body.action === "voir_comme") {
      const ROLES = ["direction", "administration", "responsable", "commercial", "metreur", "poseur", "sous_traitant"];
      const role = String(body.role || "");
      if (!ROLES.includes(role)) return json({ error: "Rôle inconnu." }, 400);
      const { data: agence } = await admin.rpc("agence_demo");
      if (!agence) return json({ error: "Aucune société de démonstration." }, 400);
      let { data: dc } = await admin.from("demo_comptes").select("user_id").eq("role", role).maybeSingle();
      if (!dc) {
        const email = `demo.${role.replace("_", "-")}@profusionmenuiseries.fr`;
        const LIB: Record<string, [string, string]> = { direction: ["Dirigeant", "Démo"], administration: ["Bureau", "Démo"], responsable: ["Responsable", "Démo"], commercial: ["Commercial", "Démo"], metreur: ["Métreur", "Démo"], poseur: ["Poseur", "Démo"], sous_traitant: ["Sous-traitant", "Démo"] };
        const { data: c, error } = await admin.auth.admin.createUser({
          email, password: motDePasse() + motDePasse(), email_confirm: true,
          app_metadata: { role, agence_id: agence }, user_metadata: { prenom: LIB[role][0], nom: LIB[role][1] },
        });
        if (error) return json({ error: error.message }, 400);
        await admin.from("profils").update({ role, actif: true, agence_id: agence, acces_chiffres: role === "direction" }).eq("id", c.user.id);
        const { error: e2 } = await admin.from("demo_comptes").insert({ role, user_id: c.user.id });
        if (e2) return json({ error: e2.message }, 400);
        dc = { user_id: c.user.id };
      }
      const { data: u } = await admin.auth.admin.getUserById(dc.user_id);
      const { data: lien, error: e3 } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user!.email!, options: { redirectTo: SITE } });
      if (e3) return json({ error: e3.message }, 400);
      return json({ ok: true, lien: lien.properties.action_link, role });
    }

    // Équipe ProFusion (opérateurs de la console)
    if (body.action === "equipe") {
      const { data } = await admin.from("operateurs_console").select("user_id, nom, created_at").order("created_at");
      const liste = [];
      for (const o of data || []) {
        const { data: u } = await admin.auth.admin.getUserById(o.user_id);
        liste.push({ nom: o.nom, email: u?.user?.email, derniere_connexion: u?.user?.last_sign_in_at, depuis: o.created_at });
      }
      return json({ equipe: liste });
    }
    if (body.action === "equipe_ajouter") {
      const email = t(body.email, 160)?.toLowerCase();
      const nom = t(body.nom, 120);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !nom) return json({ error: "Nom et e-mail obligatoires." }, 400);
      const { data: c, error } = await admin.auth.admin.createUser({ email, password: motDePasse() + motDePasse(), email_confirm: true, user_metadata: { nom } });
      if (error) return json({ error: error.message.includes("already") ? "Un compte existe déjà avec cet e-mail." : error.message }, 400);
      // Compte d'équipe : aucune société (la base l'empêche de voir les données d'un adhérent)
      await admin.from("profils").update({ agence_id: null, actif: false }).eq("id", c.user.id);
      await admin.from("operateurs_console").insert({ user_id: c.user.id, nom });
      const { data: lien } = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: SITE } });
      return json({ ok: true, lien: lien?.properties?.action_link, message: `Bonjour ${nom},\n\nTon accès à l'espace admin ${APPLI} est prêt.\nClique sur ce lien pour choisir ton mot de passe (valable 24 h) :\n${lien?.properties?.action_link}\n\nÀ la première connexion, active la double authentification.\n\nXavier` });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur serveur : " + (e as Error).message }, 500);
  }
});
