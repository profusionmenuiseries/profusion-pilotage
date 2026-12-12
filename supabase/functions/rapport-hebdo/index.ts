// LMS PILOTAGE / PROFUSION PILOTAGE — rapport hebdomadaire du lundi (appelé par la planification de la base)
// LMS : un rapport consolidé pour l'administrateur réseau.
// ProFusion : un rapport PAR SOCIÉTÉ, envoyé à sa direction avec SON propre service d'envoi (jamais de chiffres croisés).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { SITE, APPLI, EXPEDITEUR_DEFAUT, PROFUSION, nomEntreprise, cleBrevo } from "./marque.ts";

const eur = (v: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(v) || 0);
const dfr = (d: string) => d.split("-").reverse().join("/");

// deno-lint-ignore no-explicit-any
function gabarit(r: any, titre: string) {
  const ligne = (l: string, v: string) => `<tr><td style="padding:6px 12px;color:#5E646B">${l}</td><td style="padding:6px 12px;text-align:right;font-weight:600">${v}</td></tr>`;
  return `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1F2226">
    <div style="background:#1F2226;color:#fff;padding:16px 20px;border-bottom:4px solid #F2B832"><strong style="letter-spacing:.2em">${titre.toUpperCase()}</strong><br>Rapport du ${dfr(r.du)} au ${dfr(r.au)}</div>
    <table style="width:100%;border-collapse:collapse;margin:12px 0">
      ${ligne("CA signé", eur(r.ca_signe) + ` (${r.nb_signes})`)}${ligne("CA facturé", eur(r.ca_facture))}${ligne("CA encaissé (HT)", eur(r.ca_encaisse))}
      ${ligne("Nouveaux devis", `${r.nouveaux_devis} · ${eur(r.montant_devis)}`)}${ligne("Taux de transformation", r.taux_transformation === null ? "—" : r.taux_transformation + " %")}
      ${ligne("Chantiers terminés", String(r.chantiers_termines))}${ligne("Marge réalisée", eur(r.marge_realisee) + (r.taux_marge === null ? "" : ` (${r.taux_marge} %)`))}
      ${ligne("SAV ouverts / résolus", `${r.sav_ouverts_semaine} / ${r.sav_resolus_semaine} — ${r.sav_en_cours} en cours dont ${r.sav_urgents} urgent(s)`)}
      ${ligne("Heures enregistrées", r.heures + " h")}${ligne("CA signé depuis janvier", `${eur(r.ca_signe_annee)} / ${eur(r.objectif)}`)}
    </table>
    <strong>Priorités de la semaine</strong><ul>${(r.priorites || []).map((t: { titre: string; echeance: string }) => `<li>${t.titre}${t.echeance ? " — " + dfr(t.echeance) : ""}</li>`).join("") || "<li>Aucune tâche urgente</li>"}</ul>
    <p style="color:#5E646B;font-size:12px">Détail : ${SITE}/rapports</p></div>`;
}

async function envoyerBrevo(cle: string, nom: string, de: string, a: string[], sujet: string, html: string) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", headers: { "api-key": cle, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: nom, email: de }, to: a.map((email) => ({ email })), subject: sujet, htmlContent: html }),
  });
  return res.ok;
}

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
  if (!secret || req.headers.get("x-lms-secret") !== secret) return new Response("Accès refusé", { status: 403 });

  if (PROFUSION) {
    // Une société = un rapport (si la société n'a qu'une agence ; sinon un rapport par agence)
    const { data: agences } = await admin.from("agences").select("id, nom");
    const bilan: Record<string, unknown>[] = [];
    for (const a of agences || []) {
      const { data: p } = await admin.rpc("parametres_agence_effectifs", { p_agence: a.id });
      if (p && p.rapport_hebdo_actif === false) continue;
      const { data: r, error } = await admin.rpc("rapport_hebdo", { p_agence: a.id });
      if (error || !r) continue;
      const { data: dirigeants } = await admin.from("profils").select("id, email").eq("actif", true).eq("agence_id", a.id).or("role.eq.direction,acces_chiffres.eq.true");
      if (!dirigeants?.length) continue;
      const resume = `Signé ${eur(r.ca_signe)} · facturé ${eur(r.ca_facture)} · encaissé ${eur(r.ca_encaisse)} · ${r.sav_en_cours} SAV ouverts`;
      for (const d of dirigeants) await admin.from("notifications").insert({ user_id: d.id, titre: `Rapport de la semaine du ${dfr(r.du)}`, message: resume, lien: "/rapports" });
      const { data: pa } = await admin.from("parametres_agence").select("raison_sociale, email, email_expediteur").eq("agence_id", a.id).maybeSingle();
      const cle = await cleBrevo(admin, a.id);
      const de = pa?.email_expediteur || pa?.email;
      const destinataires = ((p?.rapport_destinataires?.length ? p.rapport_destinataires : dirigeants.map((d) => d.email)) as string[]).filter(Boolean);
      let email = false;
      if (cle && de && destinataires.length) {
        const nom = nomEntreprise(pa?.raison_sociale);
        email = await envoyerBrevo(cle, nom, de, destinataires, `${nom} — rapport de la semaine du ${dfr(r.du)}`, gabarit(r, nom));
      }
      bilan.push({ agence: a.id, email });
    }
    return new Response(JSON.stringify({ rapports: bilan.length }));
  }

  const { data: p } = await admin.from("parametres").select("rapport_hebdo_actif, rapport_destinataires, email_expediteur").eq("id", 1).single();
  if (!p?.rapport_hebdo_actif) return new Response("Rapport désactivé");
  const { data: r, error } = await admin.rpc("rapport_hebdo");
  if (error) return new Response(error.message, { status: 500 });

  const { data: dirigeants } = await admin.from("profils").select("id, email").eq("actif", true).eq("admin_reseau", true); // rapport consolidé : réseau seulement
  const resume = `Signé ${eur(r.ca_signe)} · facturé ${eur(r.ca_facture)} · encaissé ${eur(r.ca_encaisse)} · ${r.sav_en_cours} SAV ouverts`;
  for (const d of dirigeants || []) {
    await admin.from("notifications").insert({ user_id: d.id, titre: `Rapport de la semaine du ${dfr(r.du)}`, message: resume, lien: "/rapports" });
  }

  const brevo = await cleBrevo(admin, null);
  const cle = brevo || (await admin.rpc("config_serveur", { p_nom: "resend_api_key" })).data;
  const destinataires = (p.rapport_destinataires?.length ? p.rapport_destinataires : (dirigeants || []).map((d) => d.email)).filter(Boolean);
  if (!cle || !destinataires.length) return new Response(JSON.stringify({ notification: true, email: false }));

  const html = gabarit(r, APPLI);
  const sujet = `${APPLI} — rapport de la semaine du ${dfr(r.du)}`;
  const ok = brevo
    ? await envoyerBrevo(brevo, APPLI, p.email_expediteur || EXPEDITEUR_DEFAUT, destinataires, sujet, html)
    : (await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `${APPLI} <onboarding@resend.dev>`, to: destinataires, subject: sujet, html }),
    })).ok;
  return new Response(JSON.stringify({ notification: true, email: ok }));
});
