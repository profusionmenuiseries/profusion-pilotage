// LMS PILOTAGE — e-mails et SMS sortants (Brevo)
// Actions :
//   etat        (connecté)            : un service d'envoi est-il configuré ?
//   test_email  (direction)           : e-mail d'essai à une adresse
//   test_sms    (direction)           : SMS d'essai à un numéro
//   sms         (connecté, bureau)    : SMS à un client depuis son dossier (tracé dans les relances)
//   identifiants(direction)           : envoie ses identifiants à un collaborateur par e-mail et/ou SMS
//   rappels     (serveur, quotidien)  : SMS de rappel aux clients la veille d'un métré, d'une pose ou d'un SAV
//   sms_serveur (serveur)             : SMS de rappel à un intervenant sans compte (déclenché par la base)
//   sav_accuse  (serveur)             : e-mail au client dès qu'un SAV est déclaré (prise en compte)
//   suivi_hebdo (serveur, lundi)      : e-mail du lundi matin à chaque client en cours sur l'avancement de son dossier
//   apercu_hebdo(direction)           : exemple du suivi hebdo envoyé à soi-même
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";
import { SITE, APPLI, EXPEDITEUR_DEFAUT, nomEntreprise, PROFUSION, mfaManquant, MSG_MFA, envoiPour, compterEnvoi } from "./marque.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Numéro au format international (+33…) attendu par Brevo */
function numeroInternational(t: string): string | null {
  let n = String(t || "").replace(/[^\d+]/g, "");
  if (!n) return null;
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (n.startsWith("0") && n.length === 10) n = "+33" + n.slice(1);
  if (!n.startsWith("+")) n = "+" + n;
  return /^\+\d{9,15}$/.test(n) ? n.replace("+", "") : null;
}

async function reglages(admin: SupabaseClient, agence?: string | null) {
  const [p, pa] = await Promise.all([
    admin.from("parametres").select("email_expediteur").eq("id", 1).single().then((r) => r.data),
    agence ? admin.from("parametres_agence").select("raison_sociale, email_expediteur, email, reglages").eq("agence_id", agence).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  const marque = nomEntreprise(pa?.raison_sociale);
  const adresse = PROFUSION ? (pa?.email_expediteur || pa?.email || "") : (pa?.email_expediteur || p?.email_expediteur || EXPEDITEUR_DEFAUT);
  // ProFusion : envoi par le réseau au nom de la société, réponses des clients vers l'adresse de la société
  const { cle, de: email, repondreA, reseau } = await envoiPour(admin, agence, adresse);
  // Nom d'expéditeur SMS : 11 caractères maximum, lettres et chiffres
  const smsNom = String(pa?.reglages?.sms_expediteur || marque).normalize("NFD").replace(/[^A-Za-z0-9]/g, "").slice(0, 11) || "LMS";
  return { admin, cle, marque, email, repondreA, reseau, adresse, agence: agence || null, smsNom, rappels: pa?.reglages?.sms_rappels !== false, savAccuse: pa?.reglages?.sav_accuse !== false, suiviHebdo: pa?.reglages?.suivi_hebdo !== false };
}

function gabarit(marque: string, titre: string, corps: string, bouton?: string, lien?: string) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;color:#1D2226">
  <div style="background:#2B3136;color:#fff;padding:18px 22px;border-bottom:4px solid #F5B50F"><strong style="letter-spacing:.12em">${esc(marque.toUpperCase())}</strong></div>
  <div style="padding:22px"><h2 style="margin:0 0 14px;font-size:20px">${esc(titre)}</h2>${corps}
  ${bouton && lien ? `<p style="margin:26px 0"><a href="${lien}" style="background:#F5B50F;color:#2B3136;padding:13px 22px;border-radius:10px;text-decoration:none;font-weight:bold">${esc(bouton)}</a></p>` : ""}</div></div>`;
}

async function envoyerEmail(r: Awaited<ReturnType<typeof reglages>>, a: string, sujet: string, html: string) {
  if (!r.cle) return { ok: false, raison: r.reseau ? "Service d'envoi du réseau pas encore activé par ProFusion" : "Service d'envoi non configuré (clé Brevo absente)" };
  if (!r.email) return { ok: false, raison: r.reseau ? "Service d'envoi du réseau pas encore activé par ProFusion" : "Adresse d'envoi non renseignée (Paramètres → Ma société)" };
  if (r.reseau && !r.repondreA) return { ok: false, raison: "Renseignez l'adresse où vous recevez les réponses de vos clients (Paramètres → E-mails et SMS)" };
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": r.cle, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: r.marque, email: r.email }, ...(r.repondreA ? { replyTo: { email: r.repondreA, name: r.marque } } : {}), to: [{ email: a }], subject: sujet, htmlContent: html }),
  });
  if (res.ok && r.reseau) await compterEnvoi(r.admin, r.agence, "email");
  return res.ok ? { ok: true } : { ok: false, raison: `Brevo e-mail ${res.status} : ${(await res.text()).slice(0, 200)}` };
}

async function envoyerSms(r: Awaited<ReturnType<typeof reglages>>, a: string, texte: string) {
  if (!r.cle) return { ok: false, raison: r.reseau ? "Service d'envoi du réseau pas encore activé par ProFusion" : "Service d'envoi non configuré (clé Brevo absente)" };
  const num = numeroInternational(a);
  if (!num) return { ok: false, raison: "Numéro de téléphone invalide" };
  const res = await fetch("https://api.brevo.com/v3/transactionalSMS/sms", {
    method: "POST", headers: { "api-key": r.cle, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: r.smsNom, recipient: num, content: texte.slice(0, 600), type: "transactional", unicodeEnabled: true }),
  });
  if (res.ok) { if (r.reseau) await compterEnvoi(r.admin, r.agence, "sms"); return { ok: true }; }
  const t = await res.text();
  return { ok: false, raison: res.status === 402 || /credit/i.test(t) ? (r.reseau ? "Crédits SMS du réseau épuisés : prévenez ProFusion" : "Crédits SMS épuisés : rechargez votre compte Brevo") : `Brevo SMS ${res.status} : ${t.slice(0, 200)}` };
}

const ETAPES = [["devis_signe", "Commande validée"], ["metrage", "Métré technique"], ["commande", "Commande fabricant"], ["livraison", "Fabrication confirmée"], ["planification", "Pose programmée"], ["pose_en_cours", "Pose en cours"], ["pose", "Pose terminée"]];
const dateFr = (d: string | Date) => new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" });
const heureFr = (d: string | Date) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const semaineDe = (d: Date) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const j = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - j); const a = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t.getTime() - a.getTime()) / 86400000 + 1) / 7); };
const politesse = (cl: { civilite?: string; nom?: string; prenom?: string } | null) => cl?.nom ? `Bonjour ${cl.civilite ? cl.civilite + " " : ""}${cl.nom},` : "Bonjour,";

/** E-mail de suivi hebdomadaire d'un dossier (étapes cochées, ce qui se passe, prochains rendez-vous) */
async function contenuSuivi(admin: SupabaseClient, c: any) {
  const idx = ETAPES.findIndex(([k]) => k === c.etape);
  const [{ data: rdv }, { data: cmd }] = await Promise.all([
    admin.from("evenements").select("categorie, debut, fin, statut").eq("chantier_id", c.id).in("statut", ["prevu", "en_cours"]).gte("debut", new Date().toISOString()).order("debut").limit(3),
    admin.from("commandes").select("date_livraison_prevue").eq("chantier_id", c.id).not("date_livraison_prevue", "is", null).order("date_livraison_prevue", { ascending: false }).limit(1),
  ]);
  const liv = cmd?.[0]?.date_livraison_prevue ? new Date(cmd[0].date_livraison_prevue) : null;
  const pose = (rdv || []).find((r) => r.categorie === "pose");
  const quoi: Record<string, string> = {
    devis_signe: "Votre commande est bien enregistrée. Prochaine étape : le métré technique chez vous, pour prendre les cotes exactes avant la fabrication.",
    metrage: "Le métré est réalisé. Nous préparons maintenant la commande de vos produits auprès de nos fabricants.",
    commande: "Vos produits sont commandés chez le fabricant. Nous attendons sa confirmation de délai et vous tiendrons informé(e).",
    livraison: `Le fabricant a confirmé votre commande${liv ? `, avec une livraison prévue la semaine ${semaineDe(liv)}` : ""}. Nous organisons maintenant la date de pose avec vous.`,
    planification: `Votre pose est programmée${pose ? ` le ${dateFr(pose.debut)} à partir de ${heureFr(pose.debut)}` : ""}. Pensez à dégager l'accès aux ouvertures concernées.`,
    pose_en_cours: "La pose de vos menuiseries est en cours. Notre équipe reste à votre disposition pour toute question.",
    pose: "La pose est terminée. Nous finalisons les derniers détails de votre dossier ; n'hésitez pas à nous signaler la moindre remarque.",
  };
  const etapes = ETAPES.map(([, l], i) => `<tr><td style="padding:5px 10px 5px 0;font-size:18px;color:${i < idx ? "#2E9B57" : i === idx ? "#F5B50F" : "#C5CBD0"}">${i < idx ? "&#10003;" : i === idx ? "&#9679;" : "&#9675;"}</td><td style="padding:5px 0;${i === idx ? "font-weight:bold;" : i > idx ? "color:#8A949C;" : ""}">${esc(l)}</td></tr>`).join("");
  const NOMS: Record<string, string> = { metrage: "Métré", pose: "Pose", finition: "Finition", sav: "Intervention SAV", livraison: "Livraison" };
  const prochains = (rdv || []).length ? `<p style="margin:18px 0 6px"><strong>Vos prochains rendez-vous</strong></p><ul style="margin:0;padding-left:18px">${(rdv || []).map((r) => `<li>${esc(NOMS[r.categorie] || "Rendez-vous")} : ${esc(dateFr(r.debut))} à ${esc(heureFr(r.debut))}</li>`).join("")}</ul>` : "";
  const corps = `<p>${esc(politesse(c.clients))}</p><p>Voici le point de la semaine sur votre projet <strong>${esc(c.intitule || "")}</strong> (dossier ${esc(c.numero || "")}).</p>
  <table style="border-collapse:collapse;margin:10px 0 14px">${etapes}</table>
  <p style="background:#FFF8E1;border-left:4px solid #F5B50F;padding:10px 14px;margin:0">${esc(quoi[c.etape] || "Votre dossier avance.")}</p>${prochains}
  <p style="margin-top:18px">Vous pouvez suivre votre dossier, retrouver vos documents et nous écrire à tout moment depuis votre espace client.</p>`;
  return corps;
}

async function lienEspace(admin: SupabaseClient, c: any) {
  if (!c.espace_client_actif || !c.jeton_client) await admin.rpc("activer_espace_client_service", { p_chantier: c.id });
  const { data } = await admin.from("chantiers").select("jeton_client").eq("id", c.id).single();
  return `${SITE}/espace/${data?.jeton_client}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const body = await req.json().catch(() => ({}));
    const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
    const serveur = !!secret && req.headers.get("x-lms-secret") === secret;

    // Rappels SMS de la veille (appelé chaque fin d'après-midi)
    if (serveur && body.action === "rappels") {
      // « Demain » en heure de Paris
      const jourParis = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
      const j = jourParis(new Date(Date.now() + 86400000));
      const { data: evts } = await admin.from("evenements").select("id, categorie, debut, chantier_id, agence_id, chantiers(id, agence_id, clients(prenom, nom, civilite, telephone))")
        .gte("debut", new Date(Date.now() + 2 * 3600000).toISOString()).lt("debut", new Date(Date.now() + 60 * 3600000).toISOString()).in("categorie", ["metrage", "pose", "sav"]).in("statut", ["prevu", "en_cours"]).eq("est_demo", false);
      let envoyes = 0;
      for (const e of (evts || []).filter((x) => jourParis(new Date(x.debut)) === j)) {
        const cl = (e as any).chantiers?.clients;
        if (!cl?.telephone) continue;
        const r = await reglages(admin, (e as any).chantiers?.agence_id || e.agence_id);
        if (!r.rappels) continue;
        const { count } = await admin.from("relances").select("id", { count: "exact", head: true }).eq("chantier_id", e.chantier_id).eq("type", "rappel_rdv").gte("created_at", new Date(Date.now() - 20 * 3600000).toISOString());
        if (count) continue;
        const heure = new Date(e.debut).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
        const quoi = { metrage: "le métrage de votre projet", pose: "la pose de vos menuiseries", sav: "notre intervention SAV" }[e.categorie as string] || "notre rendez-vous";
        const texte = `${r.marque} : rappel, ${quoi} est prévu(e) demain à ${heure}. En cas d'empêchement, merci de nous prévenir. Bonne soirée !`;
        const s = await envoyerSms(r, cl.telephone, texte);
        await admin.from("relances").insert({ chantier_id: e.chantier_id, type: "rappel_rdv", canal: "sms", destinataire: cl.telephone, envoye: s.ok, detail: s.ok ? texte : s.raison });
        if (s.ok) envoyes++;
      }
      return json({ ok: true, envoyes });
    }

    // SMS demandé par la base (rappel d'un intervenant sans compte, 1 h avant son intervention)
    if (serveur && body.action === "sms_serveur") {
      const r = await reglages(admin, body.agence_id || null);
      if (!r.rappels) return json({ ok: false, raison: "Rappels SMS désactivés" });
      return json(await envoyerSms(r, body.a, String(body.texte || "").slice(0, 300)));
    }

    // SAV déclaré : le client est prévenu que sa demande est prise en compte
    if (serveur && body.action === "sav_accuse") {
      const { data: sv } = await admin.from("sav").select("id, numero, produit, description, agence_id, client_id, chantier_id, est_demo, clients(civilite, nom, prenom, email), chantiers(clients(civilite, nom, prenom, email))").eq("id", body.sav_id).single();
      if (!sv || sv.est_demo) return json({ ok: false, raison: "SAV introuvable" });
      const cl: any = (sv as any).clients || (sv as any).chantiers?.clients;
      if (!cl?.email) return json({ ok: false, raison: "Pas d'e-mail client" });
      const r = await reglages(admin, sv.agence_id);
      if (!r.savAccuse) return json({ ok: false, raison: "Désactivé" });
      const corps = `<p>${esc(politesse(cl))}</p><p>Nous avons bien reçu votre demande de service après-vente${sv.numero ? ` <strong>n° ${esc(sv.numero)}</strong>` : ""}${sv.produit ? ` concernant : <strong>${esc(sv.produit)}</strong>` : ""}.</p>
        ${sv.description ? `<p style="background:#F4F6F7;border-left:4px solid #C5CBD0;padding:10px 14px;white-space:pre-wrap">${esc(String(sv.description).slice(0, 600))}</p>` : ""}
        <p>Notre équipe l'analyse et vous recontacte très rapidement pour organiser l'intervention si nécessaire.</p><p>Merci de votre confiance,<br>L'équipe ${esc(r.marque)}</p>`;
      const s = await envoyerEmail(r, cl.email, `Votre demande SAV${sv.numero ? " " + sv.numero : ""} est prise en compte — ${r.marque}`, gabarit(r.marque, "Votre demande SAV est prise en compte", corps));
      await admin.from("relances").insert({ chantier_id: sv.chantier_id, type: "sav_accuse", canal: "email", destinataire: cl.email, envoye: s.ok, detail: s.ok ? `Accusé de réception SAV ${sv.numero || ""}` : s.raison });
      return json(s);
    }

    // Lundi matin : point d'avancement à chaque client dont le dossier est en cours
    if (serveur && body.action === "suivi_hebdo") {
      const { data: chs } = await admin.from("chantiers").select("id, agence_id, numero, intitule, etape, jeton_client, espace_client_actif, clients(civilite, nom, prenom, email)")
        .in("etape", ETAPES.map(([k]) => k)).is("archive_le", null).eq("est_demo", false).limit(1000);
      let envoyes = 0, ignores = 0;
      const cacheR = new Map<string, Awaited<ReturnType<typeof reglages>>>();
      for (const c of (chs || []) as any[]) {
        const email = c.clients?.email;
        if (!email) { ignores++; continue; }
        if (!cacheR.has(c.agence_id || "")) cacheR.set(c.agence_id || "", await reglages(admin, c.agence_id));
        const r = cacheR.get(c.agence_id || "")!;
        if (!r.suiviHebdo) { ignores++; continue; }
        const { count } = await admin.from("relances").select("id", { count: "exact", head: true }).eq("chantier_id", c.id).eq("type", "suivi_hebdo").gte("created_at", new Date(Date.now() - 5 * 86400000).toISOString());
        if (count) continue;
        const corps = await contenuSuivi(admin, c);
        const s = await envoyerEmail(r, email, `Votre projet ${c.intitule || ""} : le point de la semaine — ${r.marque}`, gabarit(r.marque, "Le point sur votre projet", corps, "Suivre mon dossier", await lienEspace(admin, c)));
        await admin.from("relances").insert({ chantier_id: c.id, type: "suivi_hebdo", canal: "email", destinataire: email, envoye: s.ok, detail: s.ok ? "Point d'avancement du lundi" : s.raison });
        if (s.ok) envoyes++;
      }
      return json({ ok: true, envoyes, ignores });
    }

    // Utilisateur connecté
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
    if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
    const { data: moi } = await admin.from("profils").select("id, role, actif, agence_id, admin_reseau, prenom, nom").eq("id", u.user.id).single();
    if (!moi?.actif) return json({ error: "Compte inactif." }, 403);
    const direction = moi.role === "direction";
    // Une société n'utilise QUE son propre service d'envoi : l'agence demandée doit appartenir à la société de l'utilisateur
    let agence = moi.agence_id;
    if (body.agence_id && body.agence_id !== moi.agence_id) {
      const { data: ags } = await admin.from("agences").select("id, societe_id").in("id", [body.agence_id, moi.agence_id].filter(Boolean));
      const cible = (ags || []).find((x) => x.id === body.agence_id), mienne = (ags || []).find((x) => x.id === moi.agence_id);
      const memeSociete = !!cible && !!mienne && !!cible.societe_id && cible.societe_id === mienne.societe_id && direction;
      if (!memeSociete && !(moi.admin_reseau && !PROFUSION)) return json({ error: "Cette agence n'appartient pas à votre société." }, 403);
      agence = body.agence_id;
    }

    if (body.action === "etat") {
      const r = await reglages(admin, agence);
      return json({ configure: !!r.cle && !!r.email, expediteur: r.email, reseau: r.reseau, reponses: r.adresse || null, smsNom: r.smsNom, marque: r.marque });
    }
    if (body.action === "test_email") {
      if (!direction) return json({ error: "Réservé à la direction." }, 403);
      const r = await reglages(admin, agence);
      return json(await envoyerEmail(r, body.a, `Test d'envoi — ${r.marque}`, gabarit(r.marque, "Les e-mails fonctionnent", `<p>Bonjour,</p><p>Cet e-mail d'essai confirme que ${APPLI} peut envoyer des e-mails au nom de ${esc(r.marque)} (expéditeur ${esc(r.email)}).</p>`)));
    }
    if (body.action === "apercu_hebdo") {
      if (!direction) return json({ error: "Réservé à la direction." }, 403);
      let qy = admin.from("chantiers").select("id, agence_id, numero, intitule, etape, jeton_client, espace_client_actif, clients(civilite, nom, prenom, email)").in("etape", ETAPES.map(([k]) => k)).is("archive_le", null).order("updated_at", { ascending: false }).limit(1);
      if (agence) qy = qy.eq("agence_id", agence);
      else if (PROFUSION) return json({ ok: false, raison: "Aucune agence" });
      const { data: chs } = await qy;
      const c: any = chs?.[0];
      if (!c) return json({ ok: false, raison: "Aucun dossier en cours pour faire un exemple" });
      const r = await reglages(admin, c.agence_id);
      const corps = await contenuSuivi(admin, c);
      return json(await envoyerEmail(r, body.a, `[Exemple] Votre projet ${c.intitule || ""} : le point de la semaine — ${r.marque}`, gabarit(r.marque, "Le point sur votre projet", corps, "Suivre mon dossier", c.jeton_client && c.espace_client_actif ? `${SITE}/espace/${c.jeton_client}` : SITE)));
    }
    if (body.action === "test_sms") {
      if (!direction) return json({ error: "Réservé à la direction." }, 403);
      const r = await reglages(admin, agence);
      return json(await envoyerSms(r, body.a, `${r.marque} : test d'envoi de SMS depuis ${APPLI}. Tout fonctionne !`));
    }
    if (body.action === "sms") {
      if (["poseur", "metreur", "sous_traitant"].includes(moi.role) && !body.chantier_id) return json({ error: "Action non autorisée." }, 403);
      const { data: ch } = body.chantier_id ? await admin.from("chantiers").select("id, agence_id, clients(telephone)").eq("id", body.chantier_id).single() : { data: null };
      if (ch) {
        const { data: ags } = await admin.from("agences").select("id, societe_id").in("id", [ch.agence_id, moi.agence_id].filter(Boolean));
        const a1 = (ags || []).find((x) => x.id === ch.agence_id), a2 = (ags || []).find((x) => x.id === moi.agence_id);
        const ok = !!a1 && !!a2 && (a1.id === a2.id || (!!a1.societe_id && a1.societe_id === a2.societe_id));
        if (!ok && !(moi.admin_reseau && !PROFUSION)) return json({ error: "Ce dossier n'appartient pas à votre société." }, 403);
      }
      const r = await reglages(admin, ch?.agence_id || agence);
      const a = body.a || (ch as any)?.clients?.telephone;
      const texte = String(body.texte || "").trim();
      if (!texte) return json({ ok: false, raison: "Message vide" });
      const s = await envoyerSms(r, a, texte);
      if (ch) await admin.from("relances").insert({ chantier_id: ch.id, type: "sms", canal: "sms", destinataire: a, envoye: s.ok, detail: s.ok ? texte : s.raison, auteur_id: moi.id });
      return json(s);
    }
    if (body.action === "identifiants") {
      if (!direction) return json({ error: "Réservé à la direction." }, 403);
      const r = await reglages(admin, agence);
      const texte = String(body.texte || "");
      const res: Record<string, unknown> = {};
      if (body.email) res.email = await envoyerEmail(r, body.email, `Votre accès ${APPLI} — ${r.marque}`, gabarit(r.marque, "Votre accès est prêt", `<p style="white-space:pre-wrap">${esc(texte)}</p>`, `Ouvrir ${APPLI}`, SITE));
      if (body.telephone) res.sms = await envoyerSms(r, body.telephone, texte.replace(/\n{2,}/g, "\n"));
      return json(res);
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur serveur : " + (e as Error).message }, 500);
  }
});
