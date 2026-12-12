// LMS PILOTAGE — passerelle Krafteo -> LMS : reçoit les rendez-vous du planning Krafteo (lus dans la session de l'utilisateur)
// et les crée / met à jour dans le planning, rattachés au bon dossier par le n° de devis ProDevis. Sans doublon.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info, x-passerelle", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
// Repris : RDV commerciaux, métrages, poses, finitions. L'administratif, les congés… restent dans Krafteo
const CATEGORIE: Record<string, string> = { commerce: "rdv_commercial", metrage: "metrage", pose: "pose", finition: "finition" };
// Étape du dossier Krafteo -> statut de la demande (contact entrant) dans LMS
const STATUT_ETAPE: Record<number, string> = { 5: "nouvelle", 2: "rdv_pris", 3: "rdv_pris", 6: "rdv_pris", 7: "contactee", 8: "devis_envoye", 9: "devis_envoye", 10: "devis_envoye", 11: "devis_envoye", 42: "devis_envoye", 43: "devis_envoye", 12: "convertie", 13: "convertie", 14: "convertie", 40: "perdue", 41: "perdue" };
const RANG: Record<string, number> = { nouvelle: 0, contactee: 1, rdv_pris: 2, devis_envoye: 3, convertie: 4, perdue: 4 };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    // Le code passerelle désigne l'agence (société) : tout ce qui est importé lui appartient, et seulement à elle
    const code = String(req.headers.get("x-passerelle") || body.jeton || "");
    const agence = code ? (await admin.rpc("agence_passerelle", { p_jeton: code })).data as string | null : null;
    if (!agence) return json({ error: "Accès refusé" }, 403);
    // deno-lint-ignore no-explicit-any
    const evts: any[] = (Array.isArray(body.evenements) ? body.evenements : []).filter((e: { categorie?: string }) => CATEGORIE[e.categorie || ""]).slice(0, 400);
    const { data: equipe } = await admin.from("profils").select("id, email").eq("actif", true).eq("agence_id", agence);
    // Adresse complète, sinon partie avant @ (Krafteo en .fr, LMS en .com)
    const parMailExact = new Map((equipe || []).map((p) => [String(p.email || "").toLowerCase(), p.id]));
    const parLocal = new Map((equipe || []).map((p) => [String(p.email || "").toLowerCase().split("@")[0], p.id]));
    const parMail = { get: (m: string) => parMailExact.get(m) || parLocal.get(String(m).split("@")[0]) };
    const bilan = { crees: 0, mis_a_jour: 0, rattaches: 0, retires: 0, contacts_crees: 0, contacts_maj: 0, erreurs: [] as string[] };
    const cacheDossier = new Map<string, { chantier_id: string | null; client_id: string | null; adresse: string | null }>();
    const maintenant = Date.now();

    for (const e of evts) {
      try {
        // Dossier LMS : par n° de devis ProDevis, sinon par n° de projet / référence
        let lien = { chantier_id: null as string | null, client_id: null as string | null, adresse: null as string | null };
        const refs: string[] = (e.devis || []).filter(Boolean);
        const cle = refs.join(",");
        if (refs.length) {
          if (cacheDossier.has(cle)) lien = cacheDossier.get(cle)!;
          else {
            const { data: dv } = await admin.from("devis_client").select("chantier_id, chantiers!inner(agence_id)").eq("chantiers.agence_id", agence).in("numero", refs).limit(1);
            let chId = dv?.[0]?.chantier_id || null;
            if (!chId) { const { data: c2 } = await admin.from("chantiers").select("id").eq("agence_id", agence).in("ref_externe", refs).limit(1); chId = c2?.[0]?.id || null; }
            if (chId) {
              const { data: ch } = await admin.from("chantiers").select("id, client_id, adresse, code_postal, ville").eq("id", chId).single();
              lien = { chantier_id: ch?.id || null, client_id: ch?.client_id || null, adresse: [ch?.adresse, ch?.code_postal, ch?.ville].filter(Boolean).join(" ") || null };
            }
            cacheDossier.set(cle, lien);
          }
        }
        // Sans n° de devis : n° présent dans le titre, puis nom du client s'il ne correspond qu'à un seul dossier
        if (!lien.chantier_id) {
          const nums = [...`${e.titre || ""} ${e.description || ""}`.matchAll(/\b(\d{6,}[a-z]?)\b/gi)].map((m) => m[1]);
          let chId: string | null = null;
          if (nums.length) {
            const { data: c1 } = await admin.from("chantiers").select("id").eq("agence_id", agence).in("ref_externe", nums).limit(1);
            chId = c1?.[0]?.id || null;
            if (!chId) { const { data: d1 } = await admin.from("devis_client").select("chantier_id, chantiers!inner(agence_id)").eq("chantiers.agence_id", agence).in("numero", nums).limit(1); chId = d1?.[0]?.chantier_id || null; }
          }
          const nom = String(e.client || String(e.titre || "").split(/\s[-–]\s/)[0] || "").trim();
          if (!chId && nom.length >= 3) {
            const { data: cl } = await admin.from("clients").select("id, chantiers(id, etape)").eq("agence_id", agence).ilike("nom", nom.split(/\s+/).pop() || nom);
            const chs = (cl || []).flatMap((c: { chantiers: { id: string; etape: string }[] }) => (c.chantiers || []).filter((x) => x.etape !== "perdu"));
            if (chs.length === 1) chId = chs[0].id;
          }
          if (chId) {
            const { data: ch } = await admin.from("chantiers").select("id, client_id, adresse, code_postal, ville").eq("id", chId).single();
            lien = { chantier_id: ch?.id || null, client_id: ch?.client_id || null, adresse: [ch?.adresse, ch?.code_postal, ch?.ville].filter(Boolean).join(" ") || null };
          }
        }
        if (lien.chantier_id) bilan.rattaches++;
        const debut = new Date(e.debut), fin = new Date(e.fin);
        if (!(fin > debut)) fin.setTime(debut.getTime() + 3600000);
        const categorie = CATEGORIE[e.categorie];
        // Rendez-vous positionné mais pas encore confirmé dans Krafteo : « à confirmer » (hachuré)
        // Statuts Krafteo : confirmed, to_confirm, finish, cancelled
        const aConfirmer = /to[_ -]?confirm/i.test(String(e.statut || ""));
        const statut = e.statut === "cancelled" ? "annule" : e.statut === "finish" || fin.getTime() < maintenant ? "termine" : aConfirmer ? "a_confirmer" : "prevu";
        const responsable = (e.emails || []).map((m: string) => parMail.get(String(m).toLowerCase())).find(Boolean) || null;
        const ligne: Record<string, any> = {
          titre: String(e.titre || e.agenda || "Rendez-vous").slice(0, 200), categorie, debut: debut.toISOString(), fin: fin.toISOString(),
          adresse: e.adresse || lien.adresse || null, chantier_id: lien.chantier_id, client_id: lien.client_id, instructions: e.description || null,
          statut, prive: !!e.prive, intervenants: e.intervenants || [], responsable_id: responsable, source_externe: "krafteo", ref_externe: String(e.ref), agence_id: agence,
        };
        let { data: ex } = await admin.from("evenements").select("id, statut").eq("agence_id", agence).eq("source_externe", "krafteo").eq("ref_externe", String(e.ref)).maybeSingle();
        if (!ex) {
          // Même rendez-vous déjà saisi dans LMS (même type, même jour, même dossier ou même nom) : on le reprend au lieu d'en créer un second
          const jour = new Date(debut.getTime() + 3600000).toISOString().slice(0, 10);
          const d0 = new Date(jour + "T00:00:00+01:00"), d1 = new Date(d0.getTime() + 86400000);
          const { data: cand } = await admin.from("evenements").select("id, statut, titre, chantier_id").eq("agence_id", agence).eq("categorie", categorie).is("source_externe", null).neq("statut", "annule").gte("debut", d0.toISOString()).lt("debut", d1.toISOString());
          const nomCle = (t: string) => String(t || "").replace(/^(SAV|POSE|METRAGE)\s+/i, "").split(/[\s—–-]+/)[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
          const cle = nomCle(e.client || e.titre);
          const mots = (t: string) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/\s[—–-]\s/)[0].split(/[^A-Z]+/);
          const meme = (cand || []).find((x) => (lien.chantier_id && x.chantier_id === lien.chantier_id) || (cle.length >= 3 && (nomCle(x.titre) === cle || mots(x.titre).includes(cle))));
          if (meme) ex = { id: meme.id, statut: meme.statut };
        }
        if (ex) {
          // On ne vide pas ce que LMS sait déjà (dossier, responsable, adresse…)
          for (const k of ["chantier_id", "client_id", "responsable_id", "adresse", "instructions"] as const) if (ligne[k] == null) delete (ligne as Record<string, unknown>)[k];
          if (!ligne.intervenants?.length) delete (ligne as Record<string, unknown>).intervenants;
          // Un rendez-vous marqué terminé (ou confirmé) dans LMS le reste
          await admin.from("evenements").update({ ...ligne, statut: ex.statut === "termine" && statut !== "annule" ? "termine" : ex.statut === "prevu" && statut === "a_confirmer" ? "prevu" : statut }).eq("id", ex.id);
          bilan.mis_a_jour++;
        } else {
          const { error } = await admin.from("evenements").insert(ligne);
          if (error) throw new Error(error.message);
          bilan.crees++;
        }
      } catch (err) { bilan.erreurs.push(`${e.ref} : ${(err as Error).message}`); }
    }
    // Anciens imports d'autres catégories (réunions, congés…) : retirés du planning LMS
    if (evts.length) {
      const { count: autres } = await admin.from("evenements").delete({ count: "exact" }).eq("agence_id", agence).eq("source_externe", "krafteo").not("categorie", "in", "(rdv_commercial,metrage,pose,finition)");
      if (autres) bilan.retires += autres;
    }

    // Contacts entrants (dossiers Krafteo en qualification / devis) -> demandes de travaux
    // deno-lint-ignore no-explicit-any
    const contacts: any[] = (Array.isArray(body.contacts) ? body.contacts : []).slice(0, 300);
    for (const c of contacts) {
      try {
        const k = STATUT_ETAPE[Number(c.etape)] || "nouvelle";
        const refs: string[] = (c.devis || []).filter(Boolean).map(String);
        let chantier: string | null = null;
        if (refs.length) {
          const { data: dv } = await admin.from("devis_client").select("chantier_id, chantiers!inner(agence_id)").eq("chantiers.agence_id", agence).in("numero", refs).limit(1);
          chantier = dv?.[0]?.chantier_id || null;
          if (!chantier) { const { data: c2 } = await admin.from("chantiers").select("id").eq("agence_id", agence).in("ref_externe", refs).limit(1); chantier = c2?.[0]?.id || null; }
        }
        const commercial = (c.emails || []).map((m: string) => parMail.get(String(m).toLowerCase())).find(Boolean) || null;
        const ligne: Record<string, unknown> = {
          nom: String(c.nom || "Sans nom").slice(0, 120), prenom: c.prenom || null, telephone: c.telephone || null, email: c.email || null,
          adresse: c.adresse || null, code_postal: c.code_postal || null, ville: c.ville || null,
          etape_externe: c.etape_nom || null, devis_numero: refs[refs.length - 1] || null, montant_ht: c.montant_ht || null,
          derniere_activite: c.maj || c.cree || null,
        };
        if (c.description) ligne.projet = String(c.description).slice(0, 2000);
        if (commercial) ligne.commercial_id = commercial;
        if (chantier) ligne.chantier_id = chantier;
        const { data: ex } = await admin.from("demandes").select("id, statut, chantier_id").eq("agence_id", agence).eq("source", "krafteo").eq("ref_externe", String(c.ref)).maybeSingle();
        if (ex) {
          // Krafteo fait avancer la demande ; une demande convertie dans LMS ne recule jamais, un statut plus avancé saisi dans LMS est gardé
          let statut = ex.statut;
          if (ex.statut !== "convertie" && (k === "perdue" || (RANG[k] ?? 0) >= (RANG[ex.statut] ?? 0))) statut = k;
          await admin.from("demandes").update({ ...ligne, statut }).eq("id", ex.id);
          bilan.contacts_maj++;
        } else {
          const { error } = await admin.from("demandes").insert({ ...ligne, statut: k, source: "krafteo", ref_externe: String(c.ref), agence_id: agence, familles: [], consentement_rgpd: false, ...(c.cree ? { created_at: c.cree } : {}) });
          if (error) throw new Error(error.message);
          bilan.contacts_crees++;
        }
      } catch (err) { bilan.erreurs.push(`contact ${c.ref} : ${(err as Error).message}`); }
    }
    // Miroir : sur la période envoyée, les rendez-vous Krafteo supprimés dans Krafteo sont retirés
    if (body.du && body.au && body.complet) {
      const refs = new Set(evts.map((e) => String(e.ref)));
      const { data: existants } = await admin.from("evenements").select("id, ref_externe").eq("agence_id", agence).eq("source_externe", "krafteo").gte("debut", body.du).lt("debut", body.au);
      const aRetirer = (existants || []).filter((x) => !refs.has(String(x.ref_externe))).map((x) => x.id);
      if (aRetirer.length) { await admin.from("evenements").delete().in("id", aRetirer); bilan.retires = aRetirer.length; }
    }
    if (evts.length) await admin.from("imports").insert({ agence_id: agence, source: "krafteo", fichier: `planning (${evts.length} rendez-vous)`, crees: bilan.crees, mis_a_jour: bilan.mis_a_jour, ignores: bilan.erreurs.length });
    if (contacts.length) await admin.from("imports").insert({ agence_id: agence, source: "krafteo", fichier: `contacts entrants (${contacts.length})`, crees: bilan.contacts_crees, mis_a_jour: bilan.contacts_maj, ignores: 0 });
    return json({ ok: true, ...bilan });
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
