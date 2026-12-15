// LMS PILOTAGE — envoi des notifications push (appelé par la base à chaque nouvelle notification)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { EXPEDITEUR_DEFAUT, SITE } from "./marque.ts";
import webpush from "npm:web-push@3.6.7";

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
  if (!secret || req.headers.get("x-lms-secret") !== secret) return new Response("Accès refusé", { status: 403 });

  const { notification_id } = await req.json();
  const { data: n } = await admin.from("notifications").select("*").eq("id", notification_id).single();
  if (!n) return new Response("Notification introuvable", { status: 404 });
  const { data: abonnements } = await admin.from("push_abonnements").select("*").eq("user_id", n.user_id);
  if (!abonnements?.length) return new Response("Aucun appareil", { status: 200 });

  const pub = (await admin.rpc("config_serveur", { p_nom: "vapid_public" })).data;
  const priv = (await admin.rpc("config_serveur", { p_nom: "vapid_private" })).data;
  webpush.setVapidDetails(EXPEDITEUR_DEFAUT ? `mailto:${EXPEDITEUR_DEFAUT}` : SITE, pub, priv);

  const charge = JSON.stringify({ titre: n.titre, message: n.message || "", lien: n.lien || "/notifications" });
  let envoyes = 0;
  for (const a of abonnements) {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, charge, { TTL: 86400 });
      envoyes++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // Appareil désinscrit ou abonnement expiré : on retire l'abonnement
      if (code === 404 || code === 410) await admin.from("push_abonnements").delete().eq("id", a.id);
    }
  }
  return new Response(JSON.stringify({ envoyes }), { headers: { "Content-Type": "application/json" } });
});
