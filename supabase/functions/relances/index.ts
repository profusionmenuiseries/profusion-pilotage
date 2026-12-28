// LMS PILOTAGE — relances clients et e-mails de l'espace client
// Actions :
//   quotidien  (planification, secret serveur) : relances automatiques des devis envoyés et des factures échues
//   message    (déclencheur base, secret)      : prévient le client par e-mail qu'il a un nouveau message
//   envoi      (utilisateur connecté)          : envoie le devis / l'espace client au client
//   relancer   (utilisateur connecté)          : relance manuelle d'un devis ou d'une facture
// E-mails : clé « brevo_api_key » (recommandé, expéditeur Gmail vérifié possible) ou « resend_api_key » dans le coffre.
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";
import { SITE, EXPEDITEUR_DEFAUT, nomEntreprise, PROFUSION, mfaManquant, MSG_MFA, envoiPour, compterEnvoi } from "./marque.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const eur = (v: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(Number(v) || 0);
const dfr = (d: string) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const jours = (d: string) => (Date.now() - new Date(d).getTime()) / 86400000;
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

type Client = { civilite?: string; nom?: string; prenom?: string; email?: string };
const salutation = (c: Client) => `Bonjour ${[c?.civilite, c?.nom].filter(Boolean).join(" ") || ""}`.trim() + ",";

function gabarit(titre: string, corps: string, bouton: string, lien: string, signature: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1F2226">
  <div style="background:#1F2226;color:#fff;padding:18px 22px;border-bottom:4px solid #F2B832"><strong style="letter-spacing:.12em">LES MENUISERIES DU SOLEIL</strong></div>
  <div style="padding:22px">
    <h2 style="margin:0 0 14px;font-size:20px">${esc(titre)}</h2>
    ${corps}
    <p style="margin:26px 0"><a href="${lien}" style="background:#F2B832;color:#1F2226;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(bouton)}</a></p>
    <p style="color:#5E646B;font-size:13px">${signature}</p>
  </div>
  <div style="padding:12px 22px;color:#8A8F94;font-size:11px;border-top:1px solid #eee">Les Menuiseries du Soleil · Fréjus — ce lien est personnel, merci de ne pas le transférer.</div></div>`;
}

async function envoyerEmail(admin: SupabaseClient, a: string, sujet: string, html: string, repondreA?: string, agence?: string | null) {
  if (!a) return { ok: false, raison: "pas d'adresse e-mail client" };
  const [resend, p, pa] = await Promise.all([
    PROFUSION ? Promise.resolve(null) : admin.rpc("config_serveur", { p_nom: "resend_api_key" }).then((r) => r.data),
    admin.from("parametres").select("email_expediteur").eq("id", 1).single().then((r) => r.data),
    agence ? admin.from("parametres_agence").select("raison_sociale, email_expediteur, email, telephone").eq("agence_id", agence).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  // Chaque société écrit à ses clients sous son propre nom
  const marque = nomEntreprise(pa?.raison_sociale);
  if (marque !== "Les Menuiseries du Soleil") {
    sujet = sujet.replaceAll("Les Menuiseries du Soleil", marque);
    html = html.replaceAll("Les Menuiseries du Soleil · Fréjus", marque).replaceAll("Les Menuiseries du Soleil", marque)
      .replaceAll("LES MENUISERIES DU SOLEIL", esc(marque.toUpperCase())).replaceAll("L'équipe des Menuiseries du Soleil", `L'équipe ${esc(marque)}`);
  }
  const adresse = PROFUSION ? (pa?.email_expediteur || pa?.email || "") : (pa?.email_expediteur || p?.email_expediteur || EXPEDITEUR_DEFAUT);
  // ProFusion : envoi par le réseau au nom de la société, réponses des clients vers l'adresse de la société
  const { cle: brevo, de, repondreA: reponsesSociete, reseau } = await envoiPour(admin, agence, adresse);
  const reponses = repondreA || reponsesSociete;
  if (brevo && !de) return { ok: false, raison: reseau ? "service d'envoi du réseau pas encore activé" : "adresse d'envoi non renseignée" };
  if (brevo) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", headers: { "api-key": brevo, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: { name: marque, email: de }, to: [{ email: a }], subject: sujet, htmlContent: html, ...(reponses ? { replyTo: { email: reponses, name: marque } } : {}) }),
    });
    if (r.ok && reseau) await compterEnvoi(admin, agence, "email");
    return r.ok ? { ok: true } : { ok: false, raison: `Brevo ${r.status} ${(await r.text()).slice(0, 160)}` };
  }
  if (resend) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `${marque} <${de}>`, to: [a], subject: sujet, html, ...(repondreA ? { reply_to: repondreA } : {}) }),
    });
    return r.ok ? { ok: true } : { ok: false, raison: `Resend ${r.status} ${(await r.text()).slice(0, 160)}` };
  }
  return { ok: false, raison: "envoi d'e-mails non configuré" };
}

async function notifier(admin: SupabaseClient, ids: (string | null)[], titre: string, message: string, lien: string, chiffres = false, agence?: string | null) {
  const set = new Set(ids.filter(Boolean) as string[]);
  // Direction (et accès aux chiffres) de l'agence concernée uniquement, plus l'administrateur réseau
  let rq = admin.from("profils").select("id").eq("actif", true).or(chiffres ? "role.eq.direction,acces_chiffres.eq.true" : "role.eq.direction");
  if (agence) rq = PROFUSION ? rq.eq("agence_id", agence) : rq.or(`admin_reseau.eq.true,agence_id.eq.${agence}`);
  else if (PROFUSION) rq = rq.eq("id", "00000000-0000-0000-0000-000000000000"); // sans société connue : personne d'autre que les personnes citées
  const { data: d } = await rq;
  (d || []).forEach((x) => set.add(x.id));
  if (chiffres) {
    const autorises = new Set((d || []).map((x) => x.id));
    for (const id of [...set]) if (!autorises.has(id)) set.delete(id);
  }
  for (const id of set) await admin.from("notifications").insert({ user_id: id, titre, message, lien });
}

const SELECT_CH = "id, agence_id, numero, intitule, etape, commercial_id, responsable_id, jeton_client, espace_client_actif, devis_envoye_le, devis_accepte_le, espace_vues, devis_vues, relances_devis, derniere_relance_devis, prix_vente_ht, taux_tva, clients(civilite, nom, prenom, email)";

async function contact(admin: SupabaseClient, id: string | null) {
  if (!id) return null;
  return (await admin.from("profils").select("prenom, nom, telephone, email").eq("id", id).maybeSingle()).data;
}
const signatureDe = (c: { prenom?: string; nom?: string; telephone?: string } | null) =>
  c ? `${esc(c.prenom || "")} ${esc(c.nom || "")}${c.telephone ? " · " + esc(c.telephone) : ""}<br>Les Menuiseries du Soleil` : "L'équipe des Menuiseries du Soleil";

// deno-lint-ignore no-explicit-any
async function relancerDevis(admin: SupabaseClient, c: any, auteur: string | null) {
  const com = await contact(admin, c.commercial_id);
  const lien = `${SITE}/espace/${c.jeton_client}`;
  const vu = c.devis_vues > 0;
  const corps = `<p>${esc(salutation(c.clients))}</p>
    <p>${vu ? "Vous avez consulté notre proposition pour" : "Nous vous avons transmis notre proposition pour"} <strong>${esc(c.intitule)}</strong>${vu ? "" : " et nous voulions nous assurer que vous l'avez bien reçue"}.</p>
    <p>Avez-vous des questions ? Vous pouvez nous répondre directement depuis votre espace, et y signer votre devis en ligne en quelques secondes si notre proposition vous convient.</p>`;
  const perso = c.agence_id
    ? (await admin.rpc("parametres_agence_effectifs", { p_agence: c.agence_id })).data?.message_relance_devis
    : (await admin.from("parametres").select("message_relance_devis").eq("id", 1).single()).data?.message_relance_devis;
  const corpsFinal = perso ? `<p>${esc(salutation(c.clients))}</p>${esc(perso).split(/\n\n+/).map((x: string) => `<p>${x.replace(/\n/g, "<br>")}</p>`).join("")}` : corps;
  const r = await envoyerEmail(admin, c.clients?.email, `Votre projet ${c.intitule} — Les Menuiseries du Soleil`, gabarit("Votre devis vous attend", corpsFinal, "Voir mon devis", lien, signatureDe(com)), com?.email, c.agence_id);
  await admin.from("chantiers").update({ relances_devis: (c.relances_devis || 0) + 1, derniere_relance_devis: new Date().toISOString() }).eq("id", c.id);
  await admin.from("relances").insert({ chantier_id: c.id, type: "devis", canal: r.ok ? "email" : "notification", destinataire: c.clients?.email || null, envoye: r.ok, detail: r.ok ? null : r.raison, auteur_id: auteur });
  const qui = [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(" ");
  const etat = vu ? `ouvert ${c.devis_vues} fois` : "jamais ouvert";
  await notifier(admin, [c.commercial_id], r.ok ? "Devis relancé" : "Devis à relancer", `${c.numero} — ${qui} (${etat})${r.ok ? " : relance envoyée par e-mail" : " : appelez le client (" + r.raison + ")"}`, `/chantiers/${c.id}`, false, c.agence_id);
  return r;
}

// deno-lint-ignore no-explicit-any
async function relancerFacture(admin: SupabaseClient, f: any, reste: number, auteur: string | null) {
  const c = f.chantiers;
  if (c && !c.espace_client_actif) await admin.rpc("activer_espace_client_service", { p_chantier: c.id });
  const ch = (await admin.from("chantiers").select("jeton_client").eq("id", c.id).single()).data;
  const lien = `${SITE}/espace/${ch?.jeton_client}#reglement`;
  const n = (f.relances || 0) + 1;
  const corps = `<p>${esc(salutation(c.clients))}</p>
    <p>${n === 1 ? "Sauf erreur de notre part, nous n'avons pas encore reçu le règlement de" : "Nous revenons vers vous au sujet de"} la facture <strong>${esc(f.numero || "")}</strong>
    (échéance du ${dfr(f.date_echeance)}) : <strong>${eur(reste)} TTC</strong> restent à régler.</p>
    <p>Vous pouvez régler en quelques clics par virement depuis votre espace (coordonnées bancaires et QR code prêts à l'emploi). Si votre règlement est déjà parti, merci de ne pas tenir compte de ce message.</p>`;
  const r = await envoyerEmail(admin, c.clients?.email, `Facture ${f.numero || ""} — règlement en attente`, gabarit("Règlement en attente", corps, "Régler ma facture", lien, "Le service administratif<br>Les Menuiseries du Soleil"), undefined, c.agence_id);
  await admin.from("factures").update({ relances: n, derniere_relance: new Date().toISOString() }).eq("id", f.id);
  await admin.from("relances").insert({ chantier_id: c.id, facture_id: f.id, type: "paiement", canal: r.ok ? "email" : "notification", destinataire: c.clients?.email || null, envoye: r.ok, detail: r.ok ? `relance n°${n}` : r.raison, auteur_id: auteur });
  await notifier(admin, [], r.ok ? `Relance de paiement n°${n} envoyée` : "Facture impayée à relancer", `${f.numero || "Facture"} — ${c.numero} — reste ${eur(reste)}${r.ok ? "" : " (" + r.raison + ")"}`, `/chantiers/${c.id}`, true, c.agence_id);
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const body = await req.json().catch(() => ({}));
    const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
    const serveur = !!secret && req.headers.get("x-lms-secret") === secret;

    if (serveur && body.action === "quotidien") {
      // Réglages propres à chaque société (automatisations, délai de relance)
      const cacheP = new Map<string, { auto: Record<string, unknown>; delai: number }>();
      const reglagesDe = async (agence: string | null) => {
        const k = agence || "";
        if (!cacheP.has(k)) {
          const p = agence ? (await admin.rpc("parametres_agence_effectifs", { p_agence: agence })).data
            : (await admin.from("parametres").select("automatisations, delai_relance_devis_jours").eq("id", 1).single()).data;
          cacheP.set(k, { auto: p?.automatisations || {}, delai: Number(p?.delai_relance_devis_jours) || 7 });
        }
        return cacheP.get(k)!;
      };
      const bilan = { devis: 0, appels: 0, factures: 0 };
      {
        const { data: devis } = await admin.from("chantiers").select(SELECT_CH).in("etape", ["prospect", "devis"]).eq("espace_client_actif", true).not("devis_envoye_le", "is", null).is("devis_accepte_le", null).lt("relances_devis", 3).eq("est_demo", false);
        for (const c of devis || []) {
          const { auto, delai } = await reglagesDe(c.agence_id);
          if (auto.relance_devis === false) continue;
          const depuis = jours(c.derniere_relance_devis || c.devis_envoye_le);
          if (depuis < delai) continue;
          if (c.relances_devis < 2) { await relancerDevis(admin, c, null); bilan.devis++; continue; }
          const qui = [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(" ");
          await admin.from("taches").insert({ titre: `Appeler ${qui} — devis ${c.numero} sans réponse`, description: `Deux relances envoyées. Devis ${c.devis_vues ? `ouvert ${c.devis_vues} fois` : "jamais ouvert"}.`, chantier_id: c.id, responsable_id: c.commercial_id, priorite: "haute", echeance: new Date().toISOString().slice(0, 10), agence_id: c.agence_id });
          await admin.from("chantiers").update({ relances_devis: 3, derniere_relance_devis: new Date().toISOString() }).eq("id", c.id);
          await admin.from("relances").insert({ chantier_id: c.id, type: "devis", canal: "tache", envoye: true, detail: "tâche d'appel créée" });
          bilan.appels++;
        }
      }
      {
        const aujourd = new Date().toISOString().slice(0, 10);
        const { data: fs } = await admin.from("factures").select("id, numero, montant_ttc, date_echeance, relances, est_demo, encaissements(montant_ttc), chantiers(id, agence_id, numero, espace_client_actif, clients(civilite, nom, prenom, email))").lt("date_echeance", aujourd).lt("relances", 3).eq("est_demo", false);
        const paliers = [3, 10, 20];
        for (const f of fs || []) {
          // deno-lint-ignore no-explicit-any
          if ((await reglagesDe((f as any).chantiers?.agence_id || null)).auto.relance_paiement === false) continue;
          const reste = Number(f.montant_ttc) - (f.encaissements || []).reduce((s: number, e: { montant_ttc: number }) => s + Number(e.montant_ttc), 0);
          if (reste <= 0.01 || jours(f.date_echeance) < paliers[f.relances || 0]) continue;
          await relancerFacture(admin, f, Math.round(reste * 100) / 100, null); bilan.factures++;
        }
      }
      return json({ ok: true, ...bilan });
    }

    if (serveur && body.action === "message") {
      const { data: m } = await admin.from("messages_client").select("id, texte, auteur_id, chantiers(id, agence_id, intitule, jeton_client, espace_client_actif, clients(civilite, nom, prenom, email))").eq("id", body.id).single();
      // deno-lint-ignore no-explicit-any
      const c: any = m?.chantiers;
      if (!c?.espace_client_actif || !c.clients?.email) return json({ ok: false });
      const aut = await contact(admin, m!.auteur_id);
      const corps = `<p>${esc(salutation(c.clients))}</p><p>Vous avez un nouveau message concernant votre projet <strong>${esc(c.intitule)}</strong> :</p>
        <blockquote style="border-left:4px solid #F2B832;margin:0;padding:8px 14px;background:#FFF8E6">${esc(m!.texte).replace(/\n/g, "<br>")}</blockquote>`;
      const r = await envoyerEmail(admin, c.clients.email, "Nouveau message — Les Menuiseries du Soleil", gabarit("Nouveau message", corps, "Répondre", `${SITE}/espace/${c.jeton_client}#messages`, signatureDe(aut)), aut?.email, c.agence_id);
      await admin.from("relances").insert({ chantier_id: c.id, type: "message", canal: "email", destinataire: c.clients.email, envoye: r.ok, detail: r.ok ? null : r.raison });
      return json(r);
    }

    const auth = req.headers.get("Authorization") || "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await user.auth.getUser();
    if (!u?.user) return json({ error: "Connexion requise." }, 401);
    if (await mfaManquant(auth.replace("Bearer ", ""))) return json({ error: MSG_MFA, mfa: true }, 403);

    if (body.action === "envoi" || (body.action === "relancer" && body.chantier_id)) {
      const { data: visible } = await user.from("chantiers").select("id").eq("id", body.chantier_id).maybeSingle();
      if (!visible) return json({ error: "Chantier introuvable ou accès refusé." }, 403);
      const { error } = await user.rpc("marquer_devis_envoye", { p_chantier: body.chantier_id });
      if (error) return json({ error: error.message }, 403);
      const { data: c } = await admin.from("chantiers").select(SELECT_CH).eq("id", body.chantier_id).single();
      if (body.action === "relancer") return json(await relancerDevis(admin, c, u.user.id));
      const com = await contact(admin, c!.commercial_id || u.user.id);
      const corps = `<p>${esc(salutation(c!.clients))}</p><p>Merci pour votre confiance. Votre proposition pour <strong>${esc(c!.intitule)}</strong> est disponible dans votre espace personnel.</p>
        <p>Vous pouvez la consulter, nous poser vos questions et la signer en ligne. Vous y suivrez ensuite l'avancement de votre projet : rendez-vous, documents, factures.</p>`;
      const r = await envoyerEmail(admin, c!.clients?.email, `Votre devis ${c!.intitule} — Les Menuiseries du Soleil`, gabarit("Votre devis est prêt", corps, "Voir mon devis", `${SITE}/espace/${c!.jeton_client}`, signatureDe(com)), com?.email, c!.agence_id);
      await admin.from("relances").insert({ chantier_id: c!.id, type: "envoi_devis", canal: r.ok ? "email" : "notification", destinataire: c!.clients?.email || null, envoye: r.ok, detail: r.ok ? null : r.raison, auteur_id: u.user.id });
      return json({ ...r, lien: `${SITE}/espace/${c!.jeton_client}`, email: c!.clients?.email || null });
    }

    if (body.action === "relancer" && body.facture_id) {
      const { data: ok } = await user.rpc("voit_chiffres");
      if (!ok) return json({ error: "Réservé aux administrateurs." }, 403);
      const { data: facVisible } = await user.from("factures").select("id").eq("id", body.facture_id).maybeSingle();
      if (!facVisible) return json({ error: "Facture introuvable ou accès refusé." }, 403);
      const { data: f } = await admin.from("factures").select("id, numero, montant_ttc, date_echeance, relances, encaissements(montant_ttc), chantiers(id, agence_id, numero, espace_client_actif, clients(civilite, nom, prenom, email))").eq("id", body.facture_id).single();
      const reste = Number(f!.montant_ttc) - (f!.encaissements || []).reduce((s: number, e: { montant_ttc: number }) => s + Number(e.montant_ttc), 0);
      if (reste <= 0.01) return json({ error: "Cette facture est réglée." }, 400);
      return json(await relancerFacture(admin, f, Math.round(reste * 100) / 100, u.user.id));
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
