// PROFUSION PILOTAGE / LMS PILOTAGE — connexion à l'API publique Revel'Home (https://api.revelhome.app, version 2026.12-beta1)
// Actions :
//   tester        (direction de la société)          : vérifie la clé (GET /v1/me) et note le résultat
//   synchroniser  (direction de la société)          : importe les projets modifiés depuis la dernière synchro
//   toutes        (planification, secret serveur)     : synchronise chaque société dont la connexion est « ok »
// La clé de chaque société est lue dans le coffre par le serveur (cle_connexion) : jamais transmise au navigateur.
// Tout ce qui est importé est écrit dans la société propriétaire de la clé, et seulement là.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { mfaManquant, MSG_MFA } from "./marque.ts";
import { importerProjets } from "./import.ts";

const API = "https://api.revelhome.app";
const VERSION = "2026.12-beta1";
// « amount » = montant TTC en euros (vérifié le 15/12/2026 sur 7 devis LMDS sur 8). Le taux de TVA n'est pas fourni :
// le HT n'est donc pas recalculé ; les TTC sont gardés dans la carte Revel'Home du dossier (montants_ttc).
const MONTANTS_FIABLES = false;
// Projets traités par appel (le reste est repris à l'appel suivant : la liste est triée par date de modification)
const LOT = 100;
// Version qui renvoie encore les anciens numéros de projet (période de transition Revel'Home) : sert à reconnaître
// les dossiers et contacts déjà importés par la passerelle, enregistrés sous l'ancien numéro
const VERSION_ANCIENS_IDS = "2026.07-beta1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-lms-secret", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const STATUTS: Record<string, string> = {
  created: "Nouveau", contact_invited: "Client invité", quote_saved: "Devis enregistré", quote_read: "Devis lu",
  accepted: "Accepté", payment_requested: "Règlement demandé", deposit_paid: "Acompte payé",
  reception_pending: "Réception en attente", reception_reserves: "Réception avec réserves", reception_completed: "Réception signée",
  balance_paid: "Solde payé", holdback_paid: "Solde payé", complete: "Terminé", needs_attention: "Attention requise",
  lost: "Perdu", canceled: "Archivé",
};

async function appel(cle: string, chemin: string, version = VERSION) {
  const r = await fetch(`${API}${chemin}`, { headers: { Authorization: `Bearer ${cle}`, "X-API-Version": version, Accept: "application/json" } });
  const texte = await r.text();
  let corps: any = null;
  try { corps = JSON.parse(texte); } catch { /* corps non JSON */ }
  if (!r.ok) {
    const msg = r.status === 401 ? "Clé refusée par Revel'Home (inconnue ou révoquée)" : r.status === 429 ? "Trop d'appels, réessayez dans une minute" : `Revel'Home ${r.status} ${String(corps?.message || corps?.error || texte).slice(0, 120)}`;
    throw new Error(msg);
  }
  return corps;
}

// Projet de l'API -> forme attendue par l'import (identique à la passerelle navigateur)
function versImport(p: any, ancien: string | null) {
  const contacts = Array.isArray(p.contacts) ? p.contacts : [];
  const client = contacts.find((c: any) => c.role === "client") || contacts[0] || {};
  const nomClient = client.category === "company" && client.company_name
    ? String(client.company_name)
    : [client.firstname, String(client.lastname || "").toUpperCase()].filter(Boolean).join(" ");
  const civ = /madame/i.test(client.title || "") ? "Mme" : /monsieur/i.test(client.title || "") ? "M." : "";
  const initiales = (Array.isArray(p.assigned_to) ? p.assigned_to : []).map((a: any) => `${(a.firstname || "")[0] || ""}${(a.lastname || "")[0] || ""}`.toUpperCase());
  const devis = (Array.isArray(p.quotes) ? p.quotes : []).map((q: any) => ({
    numero: q.reference || q.external_id || String(q.id),
    ttc_api: Number(q.amount) || null,
    signe: !!q.accepted_at,
    signe_le: q.accepted_at ? String(q.accepted_at).slice(0, 10) : null,
    date: p.created_at ? String(p.created_at).slice(0, 10) : null,
    ...(MONTANTS_FIABLES && Number(q.amount) > 0 ? { ttc: Number(q.amount) } : {}),
  }));
  return {
    // L'ancien numéro reste l'identifiant de référence (celui de la passerelle et des liens Revel'Home)
    id: ancien || String(p.id),
    api_id: String(p.id),
    api: true,
    montants_ttc: devis.filter((d: any) => d.ttc_api).map((d: any) => ({ numero: d.numero, ttc: d.ttc_api })),
    nom: nomClient || p.name,
    titre: p.name || null,
    statut: STATUTS[p.status] || p.status || "",
    lieu: [p.postal_code, p.city].filter(Boolean).join(" "),
    date: p.updated_at || null,
    date_iso: p.created_at ? String(p.created_at).slice(0, 10) : null,
    equipe: initiales,
    devis,
    detail: {
      adresse: [p.street_address, [p.postal_code, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      emails: client.email ? [client.email] : [],
      tels: client.phone_number ? [client.phone_number] : [],
      civilite: civ,
      devis,
      reglements: [],
    },
  };
}

// Liste des projets (version actuelle) + anciens numéros rapprochés, sans rien écrire
async function lireProjets(admin: any, cle: string, depuis: string | null, max: number) {
  const projets: any[] = [];
  let curseur: string | null = null;
  do {
    const qs = new URLSearchParams({ limit: "100" });
    if (depuis) qs.set("updated_since", depuis);
    if (curseur) qs.set("cursor", curseur);
    const page = await appel(cle, `/v1/projects?${qs}`);
    for (const p of page?.data || []) if (!projets.some((x) => x.id === p.id)) projets.push(p);
    curseur = page?.has_more ? page.next_cursor : null;
  } while (curseur && projets.length < max);
  const signature = (p: any) => `${p.created_at}|${(p.quotes || []).map((q: any) => q.external_id || q.reference).sort().join(",")}|${p.street_address || ""}|${p.postal_code || ""}`;
  const anciens = new Map<string, string>();
  let c2: string | null = null, n = 0;
  do {
    const qs = new URLSearchParams({ limit: "100" });
    if (depuis) qs.set("updated_since", depuis);
    if (c2) qs.set("cursor", c2);
    const page = await appel(cle, `/v1/projects?${qs}`, VERSION_ANCIENS_IDS);
    for (const p of page?.data || []) if (p.id != null && !String(p.id).startsWith("prj_")) anciens.set(signature(p), String(p.id));
    c2 = page?.has_more ? page.next_cursor : null; n += (page?.data || []).length;
  } while (c2 && n < max + 100);
  return projets.map((p) => ({ brut: p, ancien: anciens.get(signature(p)) || null, reste: !!curseur }));
}

async function simuler(admin: any, agence: string, max: number) {
  const cle = (await admin.rpc("cle_connexion", { p_agence: agence, p_service: "revelhome" })).data as string | null;
  if (!cle) throw new Error("pas de clé");
  const liste = await lireProjets(admin, cle, null, max);
  const r: any = { projets: liste.length, avec_ancien_numero: 0, dossier_reconnu: 0, contact_reconnu: 0, serait_cree: 0, exemples_crees: [] as any[] };
  for (const { brut, ancien } of liste) {
    if (ancien) r.avec_ancien_numero++;
    const ids = [ancien, brut.id].filter(Boolean).map((x: any) => String(x).replace(/[^\w-]/g, ""));
    const refs = (brut.quotes || []).map((q: any) => String(q.reference || "").replace(/[^\w-]/g, "")).filter(Boolean);
    const { data: ch } = await admin.from("chantiers").select("id").eq("agence_id", agence).or(`revelhome->>id.in.(${ids.join(",")}),revelhome->>api_id.in.(${ids.join(",")}),ref_externe.in.(${[...ids, ...refs].join(",")})`).limit(1);
    if (ch?.length) { r.dossier_reconnu++; continue; }
    if (refs.length) {
      const { data: dv } = await admin.from("devis_client").select("chantier_id, chantiers!inner(agence_id)").eq("chantiers.agence_id", agence).in("numero", refs).limit(1);
      if (dv?.length) { r.dossier_reconnu++; continue; }
    }
    const { data: de } = await admin.from("demandes").select("id").eq("agence_id", agence).eq("source", "revelhome").in("ref_externe", ids).limit(1);
    if (de?.length) { r.contact_reconnu++; continue; }
    r.serait_cree++;
    if (r.exemples_crees.length < 10) r.exemples_crees.push({ api: brut.id, ancien, statut: brut.status, cree_le: brut.created_at, devis: refs });
  }
  return r;
}

async function synchroniser(admin: any, agence: string, complet = false) {
  const cle = (await admin.rpc("cle_connexion", { p_agence: agence, p_service: "revelhome" })).data as string | null;
  if (!cle) throw new Error("Aucune clé Revel'Home enregistrée pour cette société");
  const { data: cnx } = await admin.from("connexions_agence").select("synchro_depuis, statut").eq("agence_id", agence).eq("service", "revelhome").single();
  if (cnx?.statut !== "ok") throw new Error("Synchronisation suspendue : testez d'abord la connexion");
  // Synchro incrémentale : depuis la plus récente modification déjà reçue, moins 1 seconde (dédoublonnage par id).
  // (une marge plus large relit sans fin les mêmes projets quand Revel'Home en modifie des centaines d'un coup)
  const depuis = !complet && cnx?.synchro_depuis ? new Date(new Date(cnx.synchro_depuis).getTime() - 1000).toISOString() : null;
  const projets: any[] = [];
  let curseur: string | null = null, plusRecent: string | null = cnx?.synchro_depuis || null;
  do {
    const qs = new URLSearchParams({ limit: "100" });
    if (depuis) qs.set("updated_since", depuis);
    if (curseur) qs.set("cursor", curseur);
    const page = await appel(cle, `/v1/projects?${qs}`);
    for (const p of page?.data || []) {
      if (!projets.some((x) => x.id === p.id)) projets.push(p);
      if (p.updated_at && (!plusRecent || p.updated_at > plusRecent)) plusRecent = p.updated_at;
    }
    curseur = page?.has_more ? page.next_cursor : null;
    // Lot plein mais aucune avancée (tous modifiés à la même seconde) : on lit la page suivante pour ne pas tourner en rond
  } while (curseur && (projets.length < LOT || (!!cnx?.synchro_depuis && !!plusRecent && plusRecent <= cnx.synchro_depuis && projets.length < 2000)));
  const reste = !!curseur;
  // Anciens numéros des mêmes projets (même liste, même ordre, autre version) : rapprochés par dates et devis
  const signature = (p: any) => `${p.created_at}|${(p.quotes || []).map((q: any) => q.external_id || q.reference).sort().join(",")}|${p.street_address || ""}|${p.postal_code || ""}`;
  const anciens = new Map<string, string>();
  try {
    let c2: string | null = null, n = 0;
    do {
      const qs = new URLSearchParams({ limit: "100" });
      if (depuis) qs.set("updated_since", depuis);
      if (c2) qs.set("cursor", c2);
      const page = await appel(cle, `/v1/projects?${qs}`, VERSION_ANCIENS_IDS);
      for (const p of page?.data || []) if (p.id != null && !String(p.id).startsWith("prj_")) anciens.set(signature(p), String(p.id));
      c2 = page?.has_more ? page.next_cursor : null; n += (page?.data || []).length;
    } while (c2 && n < projets.length + 100);
  } catch { /* version retirée par Revel'Home : on continue avec les identifiants prj_ */ }
  const bilan: any = { reste, projets: projets.length, crees: 0, mis_a_jour: 0, contacts: 0, devis: 0, erreurs: [] as string[] };
  // Les projets supprimés ne sont pas listés par l'API ; les projets de la liste donnent déjà le détail complet
  for (let i = 0; i < projets.length; i += 50) {
    const b = await importerProjets(admin, agence, projets.slice(i, i + 50).map((p) => versImport(p, anciens.get(signature(p)) || null)), "API Revel'Home");
    for (const k of ["crees", "mis_a_jour", "contacts", "devis", "clients_crees", "ignores"]) bilan[k] = (bilan[k] || 0) + (b[k] || 0);
    bilan.erreurs.push(...(b.erreurs || []));
  }
  await admin.from("connexions_agence").update({ synchro_depuis: plusRecent, derniere_synchro: new Date().toISOString(), bilan_synchro: { ...bilan, erreurs: bilan.erreurs.slice(0, 10) } })
    .eq("agence_id", agence).eq("service", "revelhome");
  return bilan;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    const body = await req.json().catch(() => ({}));
    const secret = (await admin.rpc("config_serveur", { p_nom: "lms_cron_secret" })).data;
    const serveur = !!secret && req.headers.get("x-lms-secret") === secret;

    // Simulation (serveur uniquement) : ce que ferait une synchronisation, sans rien écrire
    if (serveur && body.action === "simulation" && body.agence_id) {
      try { return json(await simuler(admin, body.agence_id, Math.min(Number(body.max) || 300, 2000))); }
      catch (e) { return json({ erreur: (e as Error).message }, 500); }
    }

    // Planification : toutes les sociétés dont la connexion fonctionne
    if (serveur && body.action === "toutes") {
      const { data: cnx } = await admin.from("connexions_agence").select("agence_id").eq("service", "revelhome").eq("statut", "ok");
      const res: any[] = [];
      for (const c of cnx || []) {
        try { const b = await synchroniser(admin, c.agence_id); res.push({ agence: c.agence_id, projets: b.projets, erreurs: b.erreurs.length }); }
        catch (e) {
          await admin.rpc("noter_test_connexion", { p_agence: c.agence_id, p_service: "revelhome", p_ok: false, p_message: (e as Error).message });
          res.push({ agence: c.agence_id, erreur: (e as Error).message });
        }
      }
      return json({ ok: true, societes: res.length, detail: res });
    }

    // Utilisateur connecté : direction de la société concernée uniquement
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Session invalide, reconnectez-vous." }, 401);
    if (await mfaManquant(jwt)) return json({ error: MSG_MFA, mfa: true }, 403);
    const { data: moi } = await admin.from("profils").select("role, actif, agence_id").eq("id", u.user.id).single();
    if (!moi?.actif || moi.role !== "direction") return json({ error: "Réservé à la direction de la société." }, 403);
    let agence = moi.agence_id as string | null;
    if (body.agence_id && body.agence_id !== moi.agence_id) {
      const { data: ags } = await admin.from("agences").select("id, societe_id").in("id", [body.agence_id, moi.agence_id].filter(Boolean));
      const cible = (ags || []).find((x: any) => x.id === body.agence_id), mienne = (ags || []).find((x: any) => x.id === moi.agence_id);
      if (!cible || !mienne || !cible.societe_id || cible.societe_id !== mienne.societe_id) return json({ error: "Cette agence n'appartient pas à votre société." }, 403);
      agence = body.agence_id;
    }
    if (!agence) return json({ error: "Aucune société rattachée à votre compte." }, 400);

    if (body.action === "tester") {
      const cle = (await admin.rpc("cle_connexion", { p_agence: agence, p_service: "revelhome" })).data as string | null;
      if (!cle) return json({ ok: false, message: "Aucune clé enregistrée." });
      try {
        const me = await appel(cle, "/v1/me");
        const message = `Connecté à l'organisation « ${String(me?.name || "?").slice(0, 80)} »`;
        await admin.rpc("noter_test_connexion", { p_agence: agence, p_service: "revelhome", p_ok: true, p_message: message });
        return json({ ok: true, message });
      } catch (e) {
        await admin.rpc("noter_test_connexion", { p_agence: agence, p_service: "revelhome", p_ok: false, p_message: (e as Error).message });
        return json({ ok: false, message: (e as Error).message });
      }
    }

    if (body.action === "synchroniser") {
      try {
        const bilan = await synchroniser(admin, agence, !!body.complet);
        return json({ ok: true, ...bilan, erreurs: bilan.erreurs.slice(0, 10) });
      } catch (e) {
        await admin.rpc("noter_test_connexion", { p_agence: agence, p_service: "revelhome", p_ok: false, p_message: (e as Error).message });
        return json({ ok: false, message: (e as Error).message });
      }
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
