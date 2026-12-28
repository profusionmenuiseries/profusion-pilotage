import { mfaManquant, MSG_MFA, APPLI, SITE, nomEntreprise, PROFUSION, EXPEDITEUR_DEFAUT, envoiPour, compterEnvoi } from "./marque.ts";
// LMS PILOTAGE — Gestion des comptes (réservée à la direction)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const ROLES = ["direction", "responsable", "commercial", "administration", "metreur", "poseur", "sous_traitant"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u, error: ue } = await admin.auth.getUser(jwt);
    if (ue || !u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
    if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
    const { data: moi } = await admin.from("profils").select("role, actif, agence_id, admin_reseau").eq("id", u.user.id).single();
    if (!moi || moi.role !== "direction" || !moi.actif) return json({ error: "Action réservée à la direction." }, 403);
    // Le gérant d'une société franchisée ne gère que les comptes de sa propre agence
    // (une société peut avoir plusieurs agences : sa direction gère les comptes de toutes ses agences)
    const reseau = !!moi.admin_reseau;
    const mesAgences = new Set<string>(moi.agence_id ? [moi.agence_id] : []);
    if (moi.agence_id) {
      const { data: ag } = await admin.from("agences").select("societe_id").eq("id", moi.agence_id).single();
      if (ag?.societe_id) {
        const { data: soeurs } = await admin.from("agences").select("id").eq("societe_id", ag.societe_id);
        (soeurs || []).forEach((a) => mesAgences.add(a.id));
      }
    }
    const dansMonAgence = async (id: string) => {
      if (reseau) return true;
      const { data: cible } = await admin.from("profils").select("agence_id, admin_reseau").eq("id", id).single();
      return !!cible && !cible.admin_reseau && !!cible.agence_id && mesAgences.has(cible.agence_id);
    };

    const body = await req.json();
    const action = body.action;

    // Téléphone perdu : un dirigeant de la même société retire le 2e facteur d'un collègue (il devra le réactiver à sa prochaine connexion)
    if (action === "reinitialiser_mfa") {
      const id = String(body.user_id || "");
      if (!id || id === u.user.id) return json({ error: "Demandez à un autre dirigeant (ou à ProFusion) de réinitialiser votre double authentification." }, 400);
      if (!(await dansMonAgence(id))) return json({ error: "Compte hors de votre société." }, 403);
      const { data: f, error: fe } = await admin.auth.admin.mfa.listFactors({ userId: id });
      if (fe) return json({ error: fe.message }, 400);
      for (const x of f?.factors || []) await admin.auth.admin.mfa.deleteFactor({ userId: id, id: x.id });
      return json({ ok: true });
    }

    if (action === "creer") {
      const { email, mot_de_passe, prenom, nom, role, telephone, contrat_heures, cout_horaire_charge } = body;
      const agence = reseau ? (body.agence_id || moi.agence_id || null) : (body.agence_id && mesAgences.has(body.agence_id) ? body.agence_id : moi.agence_id);
      if (!agence && role !== "direction") return json({ error: "Choisissez l'agence du collaborateur." }, 400);
      if (!email || !mot_de_passe || mot_de_passe.length < 8) return json({ error: "E-mail et mot de passe (8 caractères minimum) obligatoires." }, 400);
      if (!ROLES.includes(role)) return json({ error: "Profil inconnu." }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: mot_de_passe,
        email_confirm: true,
        app_metadata: { role, agence_id: agence },
        user_metadata: { prenom, nom, telephone },
      });
      if (error) return json({ error: error.message.includes("already") ? "Un compte existe déjà avec cet e-mail." : error.message }, 400);
      await admin.from("profils").update({
        role, prenom: prenom ?? "", nom: nom ?? "", telephone: telephone ?? null, actif: true,
        contrat_heures: contrat_heures ?? 35, cout_horaire_charge: cout_horaire_charge ?? null, agence_id: agence,
      }).eq("id", data.user.id);
      return json({ ok: true, id: data.user.id });
    }

    if (action === "mot_de_passe") {
      const { id, mot_de_passe } = body;
      if (!id || !mot_de_passe || mot_de_passe.length < 8) return json({ error: "Mot de passe de 8 caractères minimum." }, 400);
      if (!(await dansMonAgence(id))) return json({ error: "Ce compte n'appartient pas à votre société." }, 403);
      const { error } = await admin.auth.admin.updateUserById(id, { password: mot_de_passe });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    // Identifiant (e-mail) et/ou mot de passe d'un compte
    if (action === "identifiants") {
      const { id } = body;
      const email = body.email ? String(body.email).trim().toLowerCase() : "";
      const mdp = body.mot_de_passe ? String(body.mot_de_passe) : "";
      if (!id || (!email && !mdp)) return json({ error: "Rien à modifier." }, 400);
      if (mdp && mdp.length < 8) return json({ error: "Mot de passe de 8 caractères minimum." }, 400);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Adresse e-mail invalide." }, 400);
      if (!(await dansMonAgence(id))) return json({ error: "Ce compte n'appartient pas à votre société." }, 403);
      const maj: Record<string, unknown> = {};
      if (email) { maj.email = email; maj.email_confirm = true; }
      if (mdp) maj.password = mdp;
      const { error } = await admin.auth.admin.updateUserById(id, maj);
      if (error) return json({ error: error.message.includes("already") ? "Un autre compte utilise déjà cet e-mail." : error.message }, 400);
      if (email) await admin.from("profils").update({ email }).eq("id", id);
      return json({ ok: true });
    }

    if (action === "activer") {
      const { id, actif } = body;
      if (id === u.user.id && !actif) return json({ error: "Vous ne pouvez pas désactiver votre propre compte." }, 400);
      if (!(await dansMonAgence(id))) return json({ error: "Ce compte n'appartient pas à votre société." }, 403);
      const { error } = await admin.from("profils").update({ actif: !!actif }).eq("id", id);
      if (error) return json({ error: error.message }, 400);
      await admin.auth.admin.updateUserById(id, { ban_duration: actif ? "none" : "876000h" });
      return json({ ok: true });
    }

    // Qui ne s'est jamais connecté (compte créé mais espace jamais ouvert)
    if (action === "statuts") {
      const ids: string[] = Array.isArray(body.ids) ? body.ids.slice(0, 300) : [];
      const res: Record<string, { jamais: boolean; derniere: string | null; invite_le: string | null }> = {};
      for (const id of ids) {
        if (!(await dansMonAgence(id))) continue;
        const { data } = await admin.auth.admin.getUserById(id);
        if (!data?.user) continue;
        res[id] = { jamais: !data.user.last_sign_in_at, derniere: data.user.last_sign_in_at ?? null, invite_le: (data.user.user_metadata as Record<string, string>)?.reinvite_le ?? null };
      }
      return json({ ok: true, statuts: res });
    }

    // Renvoyer l'invitation : e-mail (et SMS si numéro) avec un lien pour choisir son mot de passe
    if (action === "reinviter") {
      const { id } = body;
      const origine = String(body.origine || SITE).replace(/\/$/, "");
      if (!id || !(await dansMonAgence(id))) return json({ error: "Ce compte n'appartient pas à votre société." }, 403);
      const { data: cu } = await admin.auth.admin.getUserById(id);
      const email = cu?.user?.email;
      if (!email) return json({ error: "Ce compte n'a pas d'e-mail." }, 400);
      const { data: pr } = await admin.from("profils").select("prenom, nom, telephone, agence_id, actif").eq("id", id).single();
      if (pr && pr.actif === false) return json({ error: "Ce compte est désactivé : réactivez-le d'abord." }, 400);
      const { data: lien, error: le } = await admin.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: origine } });
      if (le || !lien?.properties?.action_link) return json({ error: "Lien impossible à créer : " + (le?.message || "") }, 400);
      const url = lien.properties.action_link;
      // Numéro saisi par la direction (ex. téléphone perso du gérant) : le SMS contient alors directement le lien
      const numSaisi = body.telephone ? String(body.telephone) : "";
      const [p, pa] = await Promise.all([
        admin.from("parametres").select("email_expediteur").eq("id", 1).single().then((r) => r.data),
        pr?.agence_id ? admin.from("parametres_agence").select("raison_sociale, email_expediteur, email, reglages").eq("agence_id", pr.agence_id).maybeSingle().then((r) => r.data) : Promise.resolve(null),
      ]);
      const marque = nomEntreprise(pa?.raison_sociale);
      const adresse = PROFUSION ? (pa?.email_expediteur || pa?.email || "") : (pa?.email_expediteur || p?.email_expediteur || EXPEDITEUR_DEFAUT);
      const { cle, de: exp, repondreA, reseau } = await envoiPour(admin, pr?.agence_id || null, adresse);
      if (!cle || !exp) return json({ error: reseau ? "Service d'envoi du réseau pas encore activé par ProFusion." : "Service d'envoi non configuré (clé Brevo absente)." }, 400);
      const esc = (t: string) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
      const prenom = pr?.prenom || "";
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1D2226">
  <div style="background:${PROFUSION ? "#062544" : "#2B3136"};color:#fff;padding:18px 22px;border-bottom:4px solid ${PROFUSION ? "#A5965B" : "#F5B50F"}"><strong style="letter-spacing:.12em">${esc(marque.toUpperCase())}</strong></div>
  <div style="padding:22px"><h2 style="margin:0 0 14px;font-size:20px">Votre accès ${APPLI} vous attend</h2>
  <p>Bonjour ${esc(prenom)},</p>
  <p>Un compte a été créé pour vous sur <strong>${APPLI}</strong>, l'application de ${esc(marque)} : planning, dossiers, rapports d'intervention.</p>
  <p>Votre identifiant : <strong>${esc(email)}</strong></p>
  <p>Cliquez sur le bouton pour choisir votre mot de passe et ouvrir votre espace :</p>
  <p style="margin:26px 0"><a href="${url}" style="background:${PROFUSION ? "#004070" : "#1463F3"};color:#fff;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Créer mon mot de passe</a></p>
  <p style="color:#6b7280;font-size:13px">Si le lien a expiré, ouvrez ${esc(origine)} et touchez « Mot de passe oublié ».<br>Astuce : sur téléphone, ajoutez l'application à l'écran d'accueil pour l'ouvrir comme une appli.</p></div></div>`;
      const r = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST", headers: { "api-key": cle, "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: { name: marque, email: exp }, ...(repondreA ? { replyTo: { email: repondreA, name: marque } } : {}), to: [{ email, name: `${prenom} ${pr?.nom || ""}`.trim() }], subject: `${marque} — votre accès ${APPLI}`, htmlContent: html }),
      });
      if (r.ok && reseau) await compterEnvoi(admin, pr?.agence_id, "email");
      if (!r.ok && !numSaisi) return json({ error: `Envoi de l'e-mail impossible (${r.status}).` }, 400);
      let sms = false;
      let num = String(numSaisi || pr?.telephone || "").replace(/[^\d+]/g, "");
      if (num.startsWith("0") && num.length === 10) num = "33" + num.slice(1);
      num = num.replace("+", "");
      if (body.sms !== false && /^\d{9,15}$/.test(num)) {
        const smsNom = String(pa?.reglages?.sms_expediteur || marque).normalize("NFD").replace(/[^A-Za-z0-9]/g, "").slice(0, 11) || "LMS";
        const rs = await fetch("https://api.brevo.com/v3/transactionalSMS/sms", {
          method: "POST", headers: { "api-key": cle, "Content-Type": "application/json", accept: "application/json" },
          body: JSON.stringify({ sender: smsNom, recipient: num, content: numSaisi
            ? `Bonjour, votre accès ${APPLI} (${marque}). Identifiant : ${email}. Créez votre mot de passe ici (lien valable peu de temps) : ${url}`
            : `Bonjour ${prenom}, votre accès ${APPLI} (${marque}) vous attend. Nous venons de vous envoyer un e-mail à ${email} pour créer votre mot de passe.`, type: "transactional", unicodeEnabled: true }),
        });
        sms = rs.ok;
        if (rs.ok && reseau) await compterEnvoi(admin, pr?.agence_id, "sms");
        if (numSaisi && !rs.ok) return json({ error: `Envoi du SMS impossible (${rs.status}) : ${(await rs.text()).slice(0, 160)}` }, 400);
      }
      await admin.auth.admin.updateUserById(id, { user_metadata: { ...(cu.user.user_metadata || {}), reinvite_le: new Date().toISOString() } });
      return json({ ok: true, email, sms });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur serveur : " + (e as Error).message }, 500);
  }
});
