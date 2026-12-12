// LMS PILOTAGE — Espace client (lien sécurisé envoyé au client, sans compte)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { nomEntreprise, LOGO_DEFAUT, PROFUSION } from "./marque.ts";
import { construirePdf, logoPng, eurFr, dateFr, type Bloc } from "./pdf.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const ETAPES = ["prospect", "devis", "devis_signe", "metrage", "commande", "livraison", "planification", "pose", "reception", "facturation", "encaisse", "cloture"];

async function sha256(t: string | Uint8Array) {
  const h = await crypto.subtle.digest("SHA-256", (typeof t === "string" ? new TextEncoder().encode(t) : t) as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    const jeton = String(body.jeton || "");
    if (!/^[a-f0-9]{36}$/.test(jeton)) return json({ error: "Lien invalide." }, 404);
    const { data: c } = await admin.from("chantiers").select("*, clients(civilite, nom, prenom, email, telephone, adresse, code_postal, ville)").eq("jeton_client", jeton).eq("espace_client_actif", true).maybeSingle();
    if (!c) return json({ error: "Ce lien n'est plus actif. Contactez votre interlocuteur habituel." }, 404);
    const action = body.action || "lire";
    // Réglages de la société propriétaire du dossier ; coordonnées bancaires et CGV jamais empruntées à une autre société
    const paramSociete = async () => {
      const [{ data: g }, { data: pa }] = await Promise.all([
        admin.from("parametres").select("attestation_tva_actif, acompte_pct").eq("id", 1).single(),
        admin.from("parametres_agence").select("*").eq("agence_id", c.agence_id).maybeSingle(),
      ]);
      return {
        iban: pa?.iban || null, bic: pa?.bic || null, titulaire_compte: pa?.titulaire_compte || pa?.raison_sociale || null, cgv: pa?.cgv || null, lien_paiement: pa?.lien_paiement || null,
        attestation_tva_actif: pa?.attestation_tva_actif ?? g?.attestation_tva_actif, acompte_pct: pa?.acompte_pct ?? g?.acompte_pct,
        raison_sociale: nomEntreprise(pa?.raison_sociale), logo_url: pa?.reglages?.logo_url || null, telephone: pa?.telephone || null, email: pa?.email || null, adresse: pa?.adresse || null,
      };
    };
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const navigateur = req.headers.get("user-agent")?.slice(0, 300) || null;
    const notifier = async (titre: string, message: string) => {
      const ids = new Set<string>([c.commercial_id, c.responsable_id].filter(Boolean));
      if (c.agence_id) {
        // ProFusion : uniquement la direction de la société du dossier (jamais d'autre adhérent)
        const rq = admin.from("profils").select("id").eq("actif", true).eq("role", "direction");
        const { data: d } = await (PROFUSION ? rq.eq("agence_id", c.agence_id) : rq.or(`admin_reseau.eq.true,agence_id.eq.${c.agence_id}`));
        (d || []).forEach((x) => ids.add(x.id));
      }
      for (const id of ids) await admin.from("notifications").insert({ user_id: id, titre, message, lien: `/chantiers/${c.id}` });
    };

    if (action === "lire") {
      // Suivi de lecture (sauf aperçu par l'équipe ; un rechargement dans les 2 minutes ne compte pas)
      if (!body.apercu && (!c.espace_vu_le || Date.now() - new Date(c.espace_vu_le).getTime() > 120000)) {
        const enDevis = ["prospect", "devis"].includes(c.etape) && !c.devis_accepte_le;
        await admin.from("consultations_client").insert({ chantier_id: c.id, type: "espace", ip, navigateur });
        await admin.from("chantiers").update({
          espace_vues: (c.espace_vues || 0) + 1, espace_vu_le: new Date().toISOString(),
          ...(enDevis ? { devis_vues: (c.devis_vues || 0) + 1, devis_vu_le: new Date().toISOString() } : {}),
        }).eq("id", c.id);
        const qui = [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(" ");
        if (enDevis && !c.devis_vues) await notifier("Devis ouvert par le client", `${c.numero} — ${qui} vient d'ouvrir son devis`);
        else if (enDevis && (c.devis_vues || 0) + 1 === 3) await notifier("Client intéressé : 3e consultation du devis", `${c.numero} — ${qui} a ouvert son devis 3 fois. C'est le bon moment pour l'appeler.`);
      }
      const [evts, docs, msgs, factures, avis, param, com, devis] = await Promise.all([
        admin.from("evenements").select("titre, categorie, debut, fin, statut").eq("chantier_id", c.id).eq("prive", false).neq("statut", "annule").order("debut"),
        admin.from("pieces_jointes").select("id, nom, mime, dossier, chemin, created_at").eq("entite", "chantier").eq("entite_id", c.id).eq("partage_client", true).order("created_at", { ascending: false }),
        admin.from("messages_client").select("id, de_client, texte, created_at, auteur_id").eq("chantier_id", c.id).order("created_at"),
        admin.from("factures").select("id, numero, type, date_facture, date_echeance, montant_ttc, encaissements(montant_ttc)").eq("chantier_id", c.id).order("date_facture"),
        admin.from("avis_clients").select("note, commentaire, created_at").eq("chantier_id", c.id).maybeSingle(),
        paramSociete().then((data) => ({ data })),
        c.commercial_id ? admin.from("profils").select("prenom, nom, telephone, email").eq("id", c.commercial_id).maybeSingle() : Promise.resolve({ data: null }),
        admin.from("devis_client").select("id, numero, libelle, montant_ht, taux_tva, statut, signe_le, signe_nom, piece_jointe_id, vues").eq("chantier_id", c.id).order("created_at"),
      ]);
      return json({
        chantier: {
          numero: c.numero, intitule: c.intitule, etape: c.etape, etape_index: ETAPES.indexOf(c.etape), adresse: [c.adresse, c.code_postal, c.ville].filter(Boolean).join(" "),
          date_pose_prevue: c.date_pose_prevue, prix_vente_ht: c.prix_vente_ht, taux_tva: c.taux_tva, prix_vente_ttc: Math.round(c.prix_vente_ht * (1 + c.taux_tva / 100) * 100) / 100,
          devis_accepte_le: c.devis_accepte_le, devis_accepte_nom: c.devis_accepte_nom, peut_accepter: !(devis.data || []).length && ["prospect", "devis"].includes(c.etape) && !c.devis_accepte_le,
          peut_noter: ["reception", "facturation", "encaisse", "cloture"].includes(c.etape),
        },
        client: c.clients,
        contact: com.data,
        rendez_vous: evts.data || [],
        documents: (docs.data || []).map((d) => ({ id: d.id, nom: d.nom, mime: d.mime, dossier: d.dossier, date: d.created_at })),
        messages: (msgs.data || []).map((m) => ({ id: m.id, de_client: m.de_client, texte: m.texte, date: m.created_at })),
        factures: (factures.data || []).map((f) => ({ id: f.id, numero: f.numero, type: f.type, date: f.date_facture, echeance: f.date_echeance, montant_ttc: f.montant_ttc, regle: (f.encaissements || []).reduce((s: number, e: { montant_ttc: number }) => s + Number(e.montant_ttc), 0) })),
        devis: (devis.data || []).map((d) => ({ id: d.id, numero: d.numero, libelle: d.libelle, montant_ht: Number(d.montant_ht), taux_tva: Number(d.taux_tva), montant_ttc: Math.round(Number(d.montant_ht) * (1 + Number(d.taux_tva) / 100) * 100) / 100, statut: d.statut, signe_le: d.signe_le, signe_nom: d.signe_nom, pdf: !!d.piece_jointe_id })),
        societe: { nom: param.data?.raison_sociale, logo_url: param.data?.logo_url || null, telephone: param.data?.telephone, email: param.data?.email, adresse: param.data?.adresse },
        attestation_tva: param.data?.attestation_tva_actif !== false, acompte_pct: Number(param.data?.acompte_pct ?? 50),
        avis: avis.data, reglement: { iban: param.data?.iban, bic: param.data?.bic, titulaire: param.data?.titulaire_compte || param.data?.raison_sociale, lien_paiement: param.data?.lien_paiement || null }, cgv: param.data?.cgv,
      });
    }

    if (action === "accepter") {
      const param = await paramSociete();
      const { data: tous } = await admin.from("devis_client").select("*").eq("chantier_id", c.id);
      const avecDevis = (tous || []).length > 0;
      const dv = avecDevis ? (tous || []).find((x) => x.id === body.devis_id) : null;
      if (avecDevis && !dv) return json({ error: "Choisissez le devis à signer." }, 400);
      if (dv && dv.statut === "signe") return json({ error: "Ce devis est déjà signé." }, 400);
      if (!avecDevis && (!["prospect", "devis"].includes(c.etape) || c.devis_accepte_le)) return json({ error: "Ce devis a déjà été traité." }, 400);
      const nom = String(body.nom || "").trim();
      const signature = String(body.signature || "");
      if (nom.length < 3 || !body.bon_pour_accord || !signature.startsWith("data:image/png;base64,")) return json({ error: "Nom, mention « Bon pour accord » et signature obligatoires." }, 400);
      if (param?.cgv && !body.cgv) return json({ error: "Merci d'accepter les conditions générales de vente." }, 400);
      const ht = Number(dv ? dv.montant_ht : c.prix_vente_ht) || 0;
      const tva = Number(dv ? dv.taux_tva : c.taux_tva) || 0;
      const ttc = Math.round(ht * (1 + tva / 100) * 100) / 100;
      const attestationRequise = param?.attestation_tva_actif !== false && tva < 20;
      const att = body.attestation || {};
      if (attestationRequise && (!att.plus_de_2_ans || !att.usage_habitation || !att.pas_neuf || !att.nature_locaux)) return json({ error: "Merci de compléter l'attestation de TVA à taux réduit." }, 400);
      const octets = Uint8Array.from(atob(signature.split(",")[1]), (x) => x.charCodeAt(0));
      if (octets.length > 600_000) return json({ error: "Signature trop volumineuse." }, 400);
      const maintenant = new Date().toISOString();
      const numero = dv?.numero || c.numero;
      const chemin = `chantier/${c.id}/signature-devis-${Date.now()}.png`;
      await admin.storage.from("documents").upload(chemin, octets, { contentType: "image/png" });
      // Empreinte du devis PDF lui-même : prouve QUEL document a été signé (toute modification ultérieure du fichier se verrait)
      let empreinteDocument: string | null = null;
      if (dv?.piece_jointe_id) {
        const { data: pj } = await admin.from("pieces_jointes").select("chemin").eq("id", dv.piece_jointe_id).maybeSingle();
        if (pj?.chemin) {
          const { data: fichier } = await admin.storage.from("documents").download(pj.chemin);
          if (fichier) empreinteDocument = await sha256(new Uint8Array(await fichier.arrayBuffer()));
        }
      }
      const trace = {
        empreinte_document: empreinteDocument,
        date: maintenant, nom, ip, navigateur, montant_ht: ht, montant_ttc: ttc, taux_tva: tva, numero, devis_id: dv?.id || null, intitule: dv?.libelle || c.intitule,
        signature: chemin, cgv_acceptees: !!body.cgv, attestation_tva: attestationRequise ? att : null,
        empreinte: await sha256(`${numero}|${ht}|${ttc}|${nom}|${maintenant}|${signature.length}|${JSON.stringify(att)}`),
      };
      // PDF de preuve : bon pour accord + attestation TVA + signature
      const client = c.clients || {};
      const blocs: Bloc[] = [
        { t: "titre", texte: "Bon pour accord" },
        { t: "ligne", gauche: "Client", droite: [client.civilite, client.prenom, client.nom].filter(Boolean).join(" ") },
        { t: "ligne", gauche: "Adresse des travaux", droite: [c.adresse, c.code_postal, c.ville].filter(Boolean).join(" ") || "—" },
        { t: "ligne", gauche: "Devis", droite: `${numero}${dv?.libelle ? " — " + dv.libelle : ""}` },
        { t: "ligne", gauche: "Montant HT", droite: eurFr(ht) },
        { t: "ligne", gauche: `TVA ${String(tva).replace(".", ",")} %`, droite: eurFr(ttc - ht) },
        { t: "ligne", gauche: "Montant TTC", droite: eurFr(ttc) },
        { t: "espace" },
        { t: "case", coche: true, texte: `Bon pour accord : j'accepte le devis ${numero} d'un montant de ${eurFr(ttc)} TTC.` },
      ];
      if (param?.cgv) blocs.push({ t: "case", coche: true, texte: "J'ai lu et j'accepte les conditions générales de vente." });
      if (attestationRequise) {
        blocs.push({ t: "titre", texte: `Attestation simplifiée — TVA à taux réduit (${String(tva).replace(".", ",")} %)` },
          { t: "texte", texte: "Article 279-0 bis et 278-0 bis A du code général des impôts. Je soussigné(e), client des travaux ci-dessus, atteste que :" },
          { t: "case", coche: !!att.plus_de_2_ans, texte: "les locaux sont achevés depuis plus de deux ans ;" },
          { t: "case", coche: !!att.usage_habitation, texte: `ils sont affectés à l'habitation (${att.nature_locaux === "appartement" ? "appartement individuel" : att.nature_locaux === "parties_communes" ? "parties communes" : "maison ou immeuble individuel"}) ;` },
          { t: "case", coche: !!att.pas_neuf, texte: "les travaux n'aboutissent pas à la production d'un immeuble neuf et n'augmentent pas la surface de plancher de plus de 10 %." },
          { t: "texte", texte: "Je conserve une copie de cette attestation ainsi que les factures jusqu'au 31 décembre de la cinquième année suivant la réalisation des travaux.", taille: 9 });
      }
      blocs.push({ t: "titre", texte: "Signature électronique" },
        { t: "texte", texte: `Signé par ${nom} le ${dateFr(maintenant)} (heure de Paris).` },
        { t: "image", png: octets, largeur: 220, legende: `Adresse de connexion : ${ip || "—"} · Empreinte : ${trace.empreinte.slice(0, 32)}…` },
        { t: "texte", texte: `Navigateur : ${navigateur || "—"}`, taille: 7, couleur: [0.45, 0.45, 0.45] });
      if (empreinteDocument) blocs.push({ t: "texte", texte: `Empreinte SHA-256 du devis signé : ${empreinteDocument}`, taille: 7, couleur: [0.45, 0.45, 0.45] });
      try {
        const pdf = await construirePdf({ titre: "Accord signé", reference: `Dossier ${c.numero}`, date: dateFr(maintenant), entreprise: param.raison_sociale }, blocs, await logoPng(param.logo_url || LOGO_DEFAUT));
        const cheminPdf = `chantier/${c.id}/accord-${numero}-${Date.now()}.pdf`;
        await admin.storage.from("documents").upload(cheminPdf, pdf, { contentType: "application/pdf" });
        await admin.from("pieces_jointes").insert({ entite: "chantier", entite_id: c.id, chemin: cheminPdf, nom: `Accord signé - devis ${numero}.pdf`, mime: "application/pdf", taille: pdf.length, dossier: "attestations", partage_client: true });
        (trace as Record<string, unknown>).pdf = cheminPdf;
      } catch (e) { (trace as Record<string, unknown>).pdf_erreur = (e as Error).message; }
      await admin.from("pieces_jointes").insert({ entite: "chantier", entite_id: c.id, chemin, nom: `Signature devis ${numero}.png`, mime: "image/png", dossier: "signature", partage_client: false });
      // Mise à jour du dossier
      const maj: Record<string, unknown> = {};
      if (["prospect", "devis"].includes(c.etape)) { maj.etape = "devis_signe"; maj.date_signature = maintenant.slice(0, 10); }
      if (!c.devis_accepte_le) { maj.devis_accepte_le = maintenant; maj.devis_accepte_nom = nom; maj.devis_accepte_trace = trace; }
      if (dv) {
        await admin.from("devis_client").update({ statut: "signe", signe_le: maintenant, signe_nom: nom, trace }).eq("id", dv.id);
        const signes = (tous || []).filter((x) => x.statut === "signe" || x.id === dv.id);
        maj.prix_vente_ht = signes.reduce((s, x) => s + Number(x.montant_ht), 0);
        maj.taux_tva = tva;
      }
      if (Object.keys(maj).length) await admin.from("chantiers").update(maj).eq("id", c.id);
      // Appel d'acompte automatique
      const pctAcompte = Number(param?.acompte_pct ?? 50);
      if (pctAcompte > 0 && ht > 0) {
        await admin.from("factures").insert({ chantier_id: c.id, numero: `ACOMPTE-${numero}`, type: "acompte", date_facture: maintenant.slice(0, 10),
          date_echeance: new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10), montant_ht: Math.round(ht * pctAcompte) / 100, taux_tva: tva, est_demo: !!c.est_demo });
      }
      await notifier("Devis signé en ligne", `${c.numero} — ${nom} a signé le devis ${numero} en ligne`);
      return json({ ok: true, acompte: pctAcompte > 0 ? Math.round(ttc * pctAcompte) / 100 : 0 });
    }

    if (action === "devis_pdf") {
      const { data: dv } = await admin.from("devis_client").select("id, numero, vues, piece_jointe_id, pieces_jointes(chemin, nom)").eq("id", String(body.id || "")).eq("chantier_id", c.id).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const pj: any = dv?.pieces_jointes;
      if (!dv || !pj?.chemin) return json({ error: "Le PDF de ce devis n'est pas encore disponible." }, 404);
      const { data: s } = await admin.storage.from("documents").createSignedUrl(pj.chemin, 900);
      if (!body.apercu) {
        await admin.from("devis_client").update({ vues: (dv.vues || 0) + 1, vu_le: new Date().toISOString() }).eq("id", dv.id);
        await admin.from("chantiers").update({ devis_vues: (c.devis_vues || 0) + 1, devis_vu_le: new Date().toISOString() }).eq("id", c.id);
        await admin.from("consultations_client").insert({ chantier_id: c.id, type: "document", piece_jointe_id: dv.piece_jointe_id, document_nom: pj.nom, ip, navigateur });
        if (!dv.vues) await notifier("Devis lu par le client", `${c.numero} — le client a ouvert le devis ${dv.numero || ""}`);
      }
      return json({ url: s?.signedUrl });
    }

    if (action === "document") {
      const { data: d } = await admin.from("pieces_jointes").select("id, nom, chemin, dossier").eq("id", String(body.id || "")).eq("entite", "chantier").eq("entite_id", c.id).eq("partage_client", true).maybeSingle();
      if (!d) return json({ error: "Document introuvable." }, 404);
      const { data: s } = await admin.storage.from("documents").createSignedUrl(d.chemin, 900);
      if (!body.apercu) {
        await admin.from("consultations_client").insert({ chantier_id: c.id, type: "document", piece_jointe_id: d.id, document_nom: d.nom, ip, navigateur });
        if (d.dossier === "devis" && ["prospect", "devis"].includes(c.etape)) {
          const qui = [c.clients?.prenom, c.clients?.nom].filter(Boolean).join(" ");
          const { count } = await admin.from("consultations_client").select("id", { count: "exact", head: true }).eq("chantier_id", c.id).eq("piece_jointe_id", d.id);
          if (count === 1) await notifier("Devis PDF lu par le client", `${c.numero} — ${qui} a ouvert « ${d.nom} »`);
        }
      }
      return json({ url: s?.signedUrl });
    }

    if (action === "message") {
      const texte = String(body.texte || "").trim().slice(0, 2000);
      if (!texte) return json({ error: "Message vide." }, 400);
      await admin.from("messages_client").insert({ chantier_id: c.id, de_client: true, texte });
      await notifier("Nouveau message client", `${c.numero} : ${texte.slice(0, 80)}`);
      return json({ ok: true });
    }

    if (action === "avis") {
      if (!["reception", "facturation", "encaisse", "cloture"].includes(c.etape)) return json({ error: "Vous pourrez donner votre avis à la fin du chantier." }, 400);
      const note = Math.round(Number(body.note));
      if (!(note >= 1 && note <= 5)) return json({ error: "Note de 1 à 5." }, 400);
      const { error } = await admin.from("avis_clients").insert({ chantier_id: c.id, note, commentaire: String(body.commentaire || "").slice(0, 2000) || null });
      if (error) return json({ error: "Vous avez déjà donné votre avis, merci !" }, 400);
      await notifier("Nouvel avis client", `${c.numero} : ${note}/5`);
      return json({ ok: true });
    }

    return json({ error: "Action inconnue." }, 400);
  } catch (e) {
    return json({ error: "Erreur : " + (e as Error).message }, 500);
  }
});
