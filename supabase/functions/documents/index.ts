// LMS PILOTAGE — documents générés : PV de réception et attestation de fin de travaux signés sur place (PDF partagé au client)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { construirePdf, logoPng, dateFr, type Bloc } from "./pdf.ts";
import { nomEntreprise, LOGO_DEFAUT, mfaManquant, MSG_MFA } from "./marque.ts";

// Raison sociale et logo de la société propriétaire du dossier (chaque adhérent signe sous son propre nom)
// deno-lint-ignore no-explicit-any
async function societe(admin: any, agence: string | null) {
  const { data: pa } = agence ? await admin.from("parametres_agence").select("raison_sociale, reglages").eq("agence_id", agence).maybeSingle() : { data: null };
  return { nom: nomEntreprise(pa?.raison_sociale), logo: pa?.reglages?.logo_url || LOGO_DEFAUT };
}

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const jourFr = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" });
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const auth = req.headers.get("Authorization") || "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await user.auth.getUser();
    if (!u?.user) return json({ error: "Connexion requise." }, 401);
    if (await mfaManquant(auth.replace("Bearer ", ""))) return json({ error: MSG_MFA, mfa: true }, 403);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (body.action === "pv") {
      // Droit d'accès contrôlé par la base avec le jeton de l'utilisateur
      const { data: visible } = await user.rpc("chantier_visible", { p_id: body.chantier_id });
      if (!visible) return json({ error: "Chantier introuvable ou accès refusé." }, 403);
      const signature = String(body.signature || "");
      const nom = String(body.nom || "").trim();
      if (nom.length < 3 || !signature.startsWith("data:image/png;base64,")) return json({ error: "Nom du client et signature obligatoires." }, 400);
      const octets = Uint8Array.from(atob(signature.split(",")[1]), (x) => x.charCodeAt(0));
      const { data: c } = await admin.from("chantiers").select("id, agence_id, numero, intitule, etape, adresse, code_postal, ville, est_demo, commercial_id, responsable_id, clients(civilite, nom, prenom)").eq("id", body.chantier_id).single();
      const { data: p } = await admin.rpc("parametres_agence_effectifs", { p_agence: c!.agence_id });
      const { data: auteur } = await admin.from("profils").select("prenom, nom").eq("id", u.user.id).single();
      const points: { libelle: string; ok: boolean }[] = Array.isArray(body.points) ? body.points.slice(0, 30) : [];
      const reserves = String(body.reserves || "").trim().slice(0, 4000);
      const maintenant = new Date();
      const echeance = reserves ? new Date(maintenant.getTime() + (Number(p?.delai_reserves_semaines) || 4) * 7 * 86400000).toISOString().slice(0, 10) : null;
      // deno-lint-ignore no-explicit-any
      const cl: any = c!.clients || {};
      const blocs: Bloc[] = [
        { t: "ligne", gauche: "Client", droite: [cl.civilite, cl.prenom, cl.nom].filter(Boolean).join(" ") },
        { t: "ligne", gauche: "Adresse des travaux", droite: [c!.adresse, c!.code_postal, c!.ville].filter(Boolean).join(" ") || "—" },
        { t: "ligne", gauche: "Travaux", droite: c!.intitule || "—" },
        { t: "ligne", gauche: "Représentant de l'entreprise", droite: `${auteur?.prenom || ""} ${auteur?.nom || ""}`.trim() },
        { t: "titre", texte: "Points de vérification" },
        ...points.map((x) => ({ t: "case", coche: !!x.ok, texte: String(x.libelle) }) as Bloc),
        { t: "titre", texte: reserves ? "Réception prononcée avec réserves" : "Réception prononcée sans réserve" },
        { t: "texte", texte: reserves ? `Réserves :\n${reserves}\n\nL'entreprise s'engage à lever ces réserves avant le ${echeance!.split("-").reverse().join("/")}.` : "Le client déclare accepter les travaux sans réserve. Cette date marque le point de départ des garanties légales (parfait achèvement, biennale, décennale le cas échéant)." },
        { t: "titre", texte: "Signature du client" },
        { t: "texte", texte: `Signé par ${nom} le ${dateFr(maintenant)} (heure de Paris).` },
        { t: "image", png: octets, largeur: 220 },
      ];
      const pdf = await construirePdf({ titre: "Procès-verbal de réception", reference: `Dossier ${c!.numero}`, date: dateFr(maintenant), entreprise: (await societe(admin, c!.agence_id)).nom }, blocs, await logoPng((await societe(admin, c!.agence_id)).logo));
      const ts = Date.now();
      const cheminPdf = `chantier/${c!.id}/pv-reception-${ts}.pdf`;
      await admin.storage.from("documents").upload(cheminPdf, pdf, { contentType: "application/pdf" });
      await admin.storage.from("documents").upload(`chantier/${c!.id}/signature-pv-${ts}.png`, octets, { contentType: "image/png" });
      await admin.from("pieces_jointes").insert({ entite: "chantier", entite_id: c!.id, chemin: cheminPdf, nom: `PV de réception ${c!.numero}.pdf`, mime: "application/pdf", taille: pdf.length, dossier: "pv_reception", partage_client: true, auteur_id: u.user.id });
      await admin.from("chantiers").update({ pv_points: points, pv_signe_le: maintenant.toISOString(), reserves: reserves || null, reserves_echeance: echeance, signature_client: `chantier/${c!.id}/signature-pv-${ts}.png`, ...(["planification", "pose", "livraison", "commande"].includes(c!.etape) ? { etape: "reception", date_fin_reelle: maintenant.toISOString().slice(0, 10) } : {}) }).eq("id", c!.id);
      if (reserves) {
        await admin.from("taches").insert({ titre: `Lever les réserves — ${c!.numero}`, description: reserves, chantier_id: c!.id, responsable_id: c!.responsable_id || c!.commercial_id || u.user.id, priorite: "haute", echeance, est_demo: !!c!.est_demo });
      }
      return json({ ok: true, reserves: !!reserves, echeance });
    }
    if (body.action === "fin_travaux") {
      // Attestation de fin de travaux signée par le client sur la tablette ou le téléphone du poseur
      const { data: visible } = await user.rpc("chantier_visible", { p_id: body.chantier_id });
      if (!visible) return json({ error: "Chantier introuvable ou accès refusé." }, 403);
      const signature = String(body.signature || "");
      const nom = String(body.nom || "").trim();
      if (nom.length < 3 || !signature.startsWith("data:image/png;base64,")) return json({ error: "Nom du client et signature obligatoires." }, 400);
      const octets = Uint8Array.from(atob(signature.split(",")[1]), (x) => x.charCodeAt(0));
      const { data: c } = await admin.from("chantiers").select("id, agence_id, numero, intitule, adresse, code_postal, ville, date_signature, clients(civilite, nom, prenom)").eq("id", body.chantier_id).single();
      const { data: devis } = await admin.from("devis_client").select("numero").eq("chantier_id", body.chantier_id).eq("statut", "signe");
      const { data: auteur } = await admin.from("profils").select("prenom, nom").eq("id", u.user.id).single();
      const maintenant = new Date();
      const fin = body.date_fin ? new Date(body.date_fin) : maintenant;
      // deno-lint-ignore no-explicit-any
      const cl: any = c!.clients || {};
      const nomClient = [cl.civilite, cl.prenom, cl.nom].filter(Boolean).join(" ");
      const refs = (devis || []).map((d) => d.numero).filter(Boolean).join(", ");
      const blocs: Bloc[] = [
        { t: "ligne", gauche: "Client", droite: nomClient || nom },
        { t: "ligne", gauche: "Adresse des travaux", droite: [c!.adresse, c!.code_postal, c!.ville].filter(Boolean).join(" ") || "—" },
        { t: "ligne", gauche: "Nature des travaux", droite: c!.intitule || "—" },
        ...(refs ? [{ t: "ligne", gauche: "Devis accepté(s)", droite: refs } as Bloc] : []),
        { t: "ligne", gauche: "Date de fin des travaux", droite: jourFr(fin) },
        { t: "ligne", gauche: "Entreprise", droite: `${(await societe(admin, c!.agence_id)).nom}, représentée par ${`${auteur?.prenom || ""} ${auteur?.nom || ""}`.trim()}` },
        { t: "titre", texte: "Attestation" },
        { t: "texte", texte: `Je soussigné(e) ${nom}, atteste que les travaux décrits ci-dessus${refs ? `, objet du devis n° ${refs},` : ""} ont été réalisés et achevés le ${jourFr(fin)} à l'adresse indiquée.${body.observations ? `\n\nObservations : ${String(body.observations).slice(0, 2000)}` : ""}` },
        { t: "titre", texte: "Signature du client" },
        { t: "texte", texte: `Signé par ${nom} le ${dateFr(maintenant)} (heure de Paris).` },
        { t: "image", png: octets, largeur: 220 },
      ];
      const pdf = await construirePdf({ titre: "Attestation de fin de travaux", reference: `Dossier ${c!.numero}`, date: dateFr(maintenant), entreprise: (await societe(admin, c!.agence_id)).nom }, blocs, await logoPng((await societe(admin, c!.agence_id)).logo));
      const ts = Date.now();
      const chemin = `chantier/${c!.id}/attestation-fin-travaux-${ts}.pdf`;
      await admin.storage.from("documents").upload(chemin, pdf, { contentType: "application/pdf" });
      await admin.from("pieces_jointes").insert({ entite: "chantier", entite_id: c!.id, chemin, nom: `Attestation de fin de travaux ${c!.numero}.pdf`, mime: "application/pdf", taille: pdf.length, dossier: "attestations", partage_client: true, auteur_id: u.user.id });
      await admin.from("chantiers").update({ date_fin_reelle: fin.toISOString().slice(0, 10) }).eq("id", c!.id);
      return json({ ok: true });
    }
    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
