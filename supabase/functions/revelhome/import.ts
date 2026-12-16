// Import des projets Revel'Home dans une société (même logique que la passerelle navigateur) :
// projets signés -> clients + dossiers + devis ; projets non signés -> contacts dans « Demandes ». Jamais de doublon.
// Tout est écrit dans l'agence passée en paramètre, et seulement là (cloisonnement).
// deno-lint-ignore-file no-explicit-any
const norm = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const cleTel = (s: string) => String(s || "").replace(/\D/g, "").replace(/^33/, "0").slice(-9);
const RANG = ["prospect", "devis", "devis_signe", "metrage", "commande", "livraison", "planification", "pose_en_cours", "pose", "reception", "facturation", "encaisse", "cloture"];
function etapeApres(actuelle: string | null, nouvelle: string) {
  if (!actuelle) return nouvelle;
  if (actuelle === nouvelle) return actuelle;
  if (nouvelle === "perdu") return ["prospect", "devis"].includes(actuelle) ? "perdu" : actuelle;
  if (actuelle === "perdu") return RANG.indexOf(nouvelle) >= 2 ? nouvelle : actuelle;
  return RANG.indexOf(nouvelle) > RANG.indexOf(actuelle) ? nouvelle : actuelle;
}
// deno-lint-ignore no-explicit-any
function etapeDepuisStatut(statut: string, unSigne: boolean, payes: any[]) {
  const s = norm(statut);
  if (/solde paye/.test(s)) return "encaisse";
  if (/termine/.test(s)) return "cloture";
  if (/solde/.test(s)) return "facturation";
  if (/reception/.test(s)) return "reception";
  if (/perdu/.test(s)) return "perdu";
  if (/archive/.test(s)) return unSigne ? "cloture" : "perdu";
  if (/accepte|acompte paye|devis valide|reglement demande|acompte demande|attention requise/.test(s) && (unSigne || /accepte|acompte|valide|reglement/.test(s))) return "devis_signe";
  if (/acompte paye|devis valide|reglement demande|acompte demande/.test(s) || unSigne || payes.length) return "devis_signe";
  if (/nouveau/.test(s)) return "prospect";
  return "devis";
}
const familleDepuis = (t: string) => {
  const s = norm(t);
  const r: [RegExp, string][] = [[/pergola/, "pergola"], [/\bbso\b|brise soleil/, "bso"], [/store banne|banne/, "store_banne"], [/store/, "store_interieur"], [/volets? roulants?|\bvr\b/, "volets_roulants"], [/volet|persienne/, "volets_battants"], [/garage|sectionnelle/, "porte_garage"], [/porte d entree|porte entree/, "porte_entree"], [/coulissant|baie/, "baie_coulissante"], [/portail/, "portail"], [/cloture/, "cloture"], [/garde corps/, "garde_corps"], [/moustiquaire/, "moustiquaire"], [/\balu/, "menuiserie_alu"], [/\bbois\b/, "menuiserie_bois"], [/pvc|fenetre|menuiserie/, "menuiserie_pvc"]];
  return r.find(([re]) => re.test(s))?.[1] || "autre";
};


// Identifiants possibles d'un projet : ancien numéro Revel'Home (celui de la passerelle et des liens) et identifiant API prj_…
const idsDe = (p: any) => [...new Set([p.id, p.api_id].filter(Boolean).map((x: any) => String(x).replace(/[^\w-]/g, "")))];

export async function importerProjets(admin: any, agence: string, liste: any[], source = "api") {
    // deno-lint-ignore no-explicit-any
  const projets: any[] = liste;
  const { data: equipe } = await admin.from("profils").select("id, prenom, nom, role").eq("actif", true).eq("agence_id", agence);
  // Commercial / responsable du dossier : jamais un poseur (les initiales Revel'Home listent aussi l'équipe de pose)
  const initiales = Object.fromEntries((equipe || []).filter((p: any) => ["direction", "responsable", "commercial", "administration"].includes(p.role)).map((p: any) => [`${(p.prenom || "")[0] || ""}${(p.nom || "")[0] || ""}`.toUpperCase(), p.id]));
  const { data: tousClients } = await admin.from("clients").select("id, nom, prenom, email, telephone").eq("agence_id", agence);
  const parMail = new Map<string, string>(), parTel = new Map<string, string>(), parNom = new Map<string, string>();
  const indexer = (c: { id: string; nom?: string; prenom?: string; email?: string; telephone?: string }) => {
    if (c.email) parMail.set(c.email.toLowerCase(), c.id);
    if (c.telephone) parTel.set(cleTel(c.telephone), c.id);
    parNom.set(norm(`${c.prenom || ""} ${c.nom || ""}`), c.id); parNom.set(norm(`${c.nom || ""} ${c.prenom || ""}`), c.id);
  };
  (tousClients || []).forEach((c: any) => indexer(c));
  const bilan: any = { crees: 0, mis_a_jour: 0, clients_crees: 0, devis: 0, factures: 0, encaissements: 0, erreurs: [] };

  for (const p of projets) {
    try {
      const det = p.detail || {};
      const email = (det.emails || []).find((e: string) => !/menuiseriesdusoleil|revelhome|krafteo/i.test(e)) || null;
      const tel = (det.tels || [])[0] || null;
      // Nom : « Prénom NOM » ou « NOM »
      const brut = String(p.nom || "").trim();
      const mots = brut.split(/\s+/);
      const maj = mots.filter((w) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w));
      const nom = maj.length && maj.length < mots.length ? maj.join(" ") : brut;
      const prenom = maj.length && maj.length < mots.length ? mots.filter((w) => !maj.includes(w)).join(" ") : null;
      // Adresse « rue, CP Ville » (détail) ou « CP VILLE » (liste)
      const adr = String(det.adresse || "");
      const mAdr = adr.match(/^(.*?),?\s*(\d{5})\s+(.+)$/);
      const mListe = String(p.lieu || "").match(/^(\d{5})?\s*(.*)$/);
      const adresse = mAdr ? mAdr[1].trim() || null : (adr && !/^\d{5}/.test(adr) ? adr : null);
      const code_postal = mAdr?.[2] || mListe?.[1] || null;
      const ville = (mAdr?.[3] || mListe?.[2] || "").trim() || null;
      const civ = /M\. et Mme|Mme M\./.test(det.civilite || "") ? "M. et Mme" : /Mme|Madame/.test(det.civilite || "") ? "Mme" : /M\.|Monsieur/.test(det.civilite || "") ? "M." : null;

      // Projets SIGNÉS : dossiers. Les autres : contacts entrants dans « Demandes »
      let clientDeja: string | null = null;
      {
        // deno-lint-ignore no-explicit-any
        const dv0: any[] = (det.devis && det.devis.length ? det.devis : (p.devis || [])).filter((d: { annule?: boolean }) => !d.annule);
        // deno-lint-ignore no-explicit-any
        const payes0 = (det.reglements || []).filter((r: any) => /pay/i.test(r.statut));
        const e0 = etapeDepuisStatut(p.statut, dv0.some((d) => d.signe), payes0);
        const signe0 = RANG.indexOf(e0) >= 2;
        const nums0 = dv0.map((d) => d.numero).filter(Boolean);
        const ids = idsDe(p);
        const { data: deja } = await admin.from("chantiers").select("id, client_id").eq("agence_id", agence).or(`revelhome->>id.in.(${ids.join(",")}),revelhome->>api_id.in.(${ids.join(",")}),and(source_externe.eq.revelhome,ref_externe.in.(${ids.join(",")}))${nums0.length ? `,ref_externe.in.(${nums0.map((n: string) => String(n).replace(/[^\w-]/g, "")).join(",")})` : ""}`).limit(1);
        // Chantiers déjà terminés dans Revel'Home (solde payé, terminé, archivé) : pas de création, seulement la mise à jour
        const fini = /solde paye|termine|archive/.test(norm(p.statut));
        if (!deja?.length && (!signe0 || fini)) {
          // Projet non signé : contact entrant dans « Demandes » (créé ou mis à jour, sans doublon)
          if (!signe0) {
            const st = norm(p.statut);
            const statut = /perdu/.test(st) ? "perdue" : /nouveau/.test(st) ? "nouvelle" : /client invit/.test(st) && !nums0.length ? "contactee" : nums0.length ? "devis_envoye" : "contactee";
            // Contacts (devis non signés) : à défaut de PDF, le TTC de l'API ÷ 1,10 donne un ordre de grandeur HT pour la liste
            // deno-lint-ignore no-explicit-any
            const montant = dv0.reduce((m: number, d: any) => Math.max(m, Number(d.ht_pdf) > 0 ? Number(d.ht_pdf) : d.ttc ? Number(d.ttc) / (1 + (Number(d.tva) || 10) / 100) : Number(d.ttc_api) > 0 ? Number(d.ttc_api) / 1.1 : 0), 0);
            const commercial0 = (p.equipe || []).map((i: string) => initiales[i]).find(Boolean) || null;
            const ligneD: Record<string, unknown> = {
              nom: nom || brut || "Contact Revel'Home", prenom, telephone: tel, email, adresse, code_postal, ville,
              projet: p.titre && !/^\d{6,}/.test(p.titre) ? String(p.titre).slice(0, 500) : null, familles: [familleDepuis(`${p.titre || ""} ${dv0.map((d: { libelle?: string }) => d.libelle || "").join(" ")}`)].filter((f) => f !== "autre"),
              etape_externe: p.statut || null, devis_numero: nums0[nums0.length - 1] || null, montant_ht: montant ? Math.round(montant * 100) / 100 : null,
              derniere_activite: p.date_iso ? `${p.date_iso}T09:00:00Z` : null,
            };
            if (commercial0) ligneD.commercial_id = commercial0;
            const { data: exD } = await admin.from("demandes").select("id, statut").eq("agence_id", agence).eq("source", "revelhome").in("ref_externe", idsDe(p)).limit(1).maybeSingle();
            const RG: Record<string, number> = { nouvelle: 0, contactee: 1, rdv_pris: 2, devis_envoye: 3, convertie: 4, perdue: 4 };
            if (exD) {
              if (p.api) for (const k of ["telephone", "email", "adresse", "code_postal", "ville", "projet", "familles", "devis_numero", "montant_ht", "derniere_activite", "prenom"]) if (ligneD[k] == null || (Array.isArray(ligneD[k]) && !(ligneD[k] as unknown[]).length)) delete ligneD[k];
              const garde = exD.statut === "convertie" || (statut !== "perdue" && (RG[exD.statut] ?? 0) > (RG[statut] ?? 0));
              await admin.from("demandes").update({ ...ligneD, statut: garde ? exD.statut : statut }).eq("id", exD.id);
            } else {
              const { error } = await admin.from("demandes").insert({ ...ligneD, statut, source: "revelhome", ref_externe: String(p.id), agence_id: agence, consentement_rgpd: false, ...(p.date_iso ? { created_at: `${p.date_iso}T09:00:00Z` } : {}) });
              if (error) throw new Error("contact : " + error.message);
            }
            bilan.contacts = (bilan.contacts || 0) + 1;
          } else bilan.ignores = (bilan.ignores || 0) + 1;
          continue;
        }
        clientDeja = deja?.[0]?.client_id || null;
      }

      let clientId = clientDeja || (email && parMail.get(email.toLowerCase())) || (tel && parTel.get(cleTel(tel))) || parNom.get(norm(brut));
      if (!clientId) {
        const { data: c, error } = await admin.from("clients").insert({ type: "particulier", civilite: civ, nom: nom || "Client Revel'Home", prenom, email, telephone: tel, adresse, code_postal, ville, origine: "Revel'Home", agence_id: agence }).select("id, nom, prenom, email, telephone").single();
        if (error) throw new Error("client : " + error.message);
        indexer(c); clientId = c.id; bilan.clients_crees++;
      } else if (email || tel) {
        const { data: ex } = await admin.from("clients").select("email, telephone").eq("id", clientId).single();
        const maj2: Record<string, string> = {};
        if (email && !ex?.email) maj2.email = email;
        if (tel && !ex?.telephone) maj2.telephone = tel;
        if (Object.keys(maj2).length) await admin.from("clients").update(maj2).eq("id", clientId);
      }

      // deno-lint-ignore no-explicit-any
      const tous: any[] = (det.devis && det.devis.length ? det.devis : (p.devis || []).map((d: { numero: string; signe: boolean }) => ({ numero: d.numero, signe: d.signe })));
      const devis = tous.filter((d) => !d.annule);
      // deno-lint-ignore no-explicit-any
      const regl: any[] = det.reglements || [];
      const payes = regl.filter((r) => /pay/i.test(r.statut));
      const unSigne = devis.some((d) => d.signe) || payes.length > 0;
      // Solde demandé = chantier terminé (tout est posé) ; solde payé = encaissé
      const soldePaye = regl.some((r) => r.type === "solde" && /Payé/.test(r.statut || ""));
      // « Préparé » = échéancier automatique de Revel'Home (pas encore envoyé au client) : ne veut PAS dire chantier terminé
      const soldeDemande = regl.some((r) => r.type === "solde" && /Demandé|En attente/.test(r.statut || ""));
      let etapeRh = etapeDepuisStatut(p.statut, unSigne, payes);
      if (soldePaye) etapeRh = etapeApres(etapeRh, "encaisse");
      else if (soldeDemande) etapeRh = etapeApres(etapeRh, "facturation");
      const vues = devis.reduce((s, d) => s + (Number(d.vues) || 0), 0);
      const numeros = devis.map((d) => d.numero).filter(Boolean);
      // Le PDF du devis (ProDevis) fait foi : total HT et taux de TVA réels ; sinon TTC ÷ (1 + TVA indiquée dans Revel'Home)
      const TAUX = [5.5, 10, 20];
      const tva = (d: { tva?: number; tva_pdf?: number; ttc?: number; ht_pdf?: number }) => {
        if (typeof d.tva_pdf === "number" && TAUX.includes(d.tva_pdf)) return d.tva_pdf;
        if (d.ttc && d.ht_pdf) { const eff = (d.ttc / d.ht_pdf - 1) * 100; return TAUX.reduce((a, b) => (Math.abs(b - eff) < Math.abs(a - eff) ? b : a)); }
        return typeof d.tva === "number" ? d.tva : 10;
      };
      const ht = (d: { ttc?: number; tva?: number; ht_pdf?: number }) => (typeof d.ht_pdf === "number" && d.ht_pdf > 0 ? d.ht_pdf : d.ttc ? Math.round((d.ttc / (1 + tva(d) / 100)) * 100) / 100 : 0);
      // deno-lint-ignore no-explicit-any
      let signes: any[] = devis.filter((d) => d.signe);
      // Acompte payé sans devis marqué « signé » : le devis réglé (ou le principal) est considéré comme accepté
      if (!signes.length && payes.length) {
        const ref = payes.map((r) => devis.find((d) => d.numero === r.devis)).find(Boolean) || [...devis].sort((a, b) => (Number(b.ttc) || 0) - (Number(a.ttc) || 0))[0];
        if (ref) { ref.signe = true; ref.signe_le = ref.signe_le || payes.map((r) => r.paye_le).filter(Boolean).sort()[0] || null; signes = [ref]; }
        // Aucun devis dans Revel'Home (devis hors plateforme) : l'acompte est repris quand même
        else signes = [{ numero: null, tva: 10 }];
      }
      // Projet accepté (statut Revel'Home) sans devis marqué accepté en ligne (signature papier) : le devis dont l'acompte est demandé
      const signeParStatut = RANG.indexOf(etapeRh) >= 2;
      if (!signes.length && signeParStatut) {
        const ref = regl.filter((r) => /Demandé|En attente/.test(r.statut || "")).map((r) => devis.find((d) => d.numero === r.devis)).find(Boolean) || (devis.length === 1 ? devis[0] : null);
        if (ref) { ref.signe = true; signes = [ref]; }
      }
      const reference = signes[0] || devis[0] || null;
      const tauxDossier = reference ? tva(reference) : 10;
      const totalSigneHt = signes.reduce((s, d) => s + ht(d), 0);
      // Sans devis signé : on retient le devis le plus élevé (les autres sont souvent des variantes)
      const totalHt = devis.reduce((m, d) => Math.max(m, ht(d)), 0);
      const dates = (k: string) => devis.map((d) => d[k]).filter(Boolean).sort();
      // Date de signature : acceptation du devis, sinon 1er acompte payé, sinon 1re demande d'acompte, sinon date du devis retenu.
      // Jamais la date de la synchronisation (sinon tout l'historique importé tombe dans le mois en cours).
      const dateSignature = signes.map((d) => d.signe_le).filter(Boolean).sort()[0] || payes.map((r) => r.paye_le).filter(Boolean).sort()[0]
        || regl.filter((r) => !signes.length || !r.devis || signes.some((d) => d.numero === r.devis)).map((r) => r.cree_le).filter(Boolean).sort()[0]
        || signes.map((d) => d.date).filter(Boolean).sort().reverse()[0] || devis.map((d) => d.date).filter(Boolean).sort().reverse()[0] || null;
      const estSigne = unSigne || signes.length > 0 || signeParStatut;
      const dateDevis = dates("date")[0] || null;

      // Dossier existant : même projet Revel'Home, ou même n° de devis ProDevis
      const COLS = "id, etape, devis_vues, devis_envoye_le, source_externe, date_signature, date_devis, revelhome";
      let ch = (await admin.from("chantiers").select(COLS).eq("agence_id", agence).eq("source_externe", "revelhome").in("ref_externe", idsDe(p)).limit(1)).data?.[0] || null;
      // Projet déjà relié à un dossier LMS (dossier créé à la main ou depuis ProDevis, puis rattaché)
      if (!ch) ch = (await admin.from("chantiers").select(COLS).eq("agence_id", agence).or(`revelhome->>id.in.(${idsDe(p).join(",")}),revelhome->>api_id.in.(${idsDe(p).join(",")})`).limit(1)).data?.[0] || null;
      if (!ch && numeros.length) {
        const { data: parRef } = await admin.from("chantiers").select(COLS).eq("agence_id", agence).in("ref_externe", numeros).limit(1);
        ch = parRef?.[0] || null;
        if (!ch) {
          const { data: parDevis } = await admin.from("devis_client").select("chantier_id, chantiers!inner(agence_id)").eq("chantiers.agence_id", agence).in("numero", numeros).limit(1);
          if (parDevis?.[0]) ch = (await admin.from("chantiers").select(COLS).eq("id", parDevis[0].chantier_id).single()).data;
        }
      }
      const rh: any = { id: String(p.id), ...(p.api_id ? { api_id: p.api_id } : {}), ...(p.montants_ttc ? { montants_ttc: p.montants_ttc } : {}), statut: p.statut, maj: p.date || null, url: `https://pro.revelhome.app/projet/${p.id}`, titre: p.titre || null,
        reglements: regl.map((r) => ({ type: r.type, devis: r.devis || null, statut: r.statut, ttc: r.ttc ?? null, paye_le: r.paye_le || null })), synchro: new Date().toISOString() };
      const commercial = (p.equipe || []).map((i: string) => initiales[i]).find(Boolean) || null;
      const titre = p.titre && !/^\d{6,}/.test(p.titre) ? p.titre : (devis[0]?.libelle && !/^\d+$/.test(devis[0].libelle) ? devis[0].libelle : `Projet Revel'Home ${p.id}`);
      const prix = Math.round((signes.length ? totalSigneHt : totalHt) * 100) / 100;
      if (!ch) {
        const { data: nv, error } = await admin.from("chantiers").insert({
          client_id: clientId, intitule: titre.slice(0, 200), famille_produit: familleDepuis(`${titre} ${devis.map((d) => d.libelle || "").join(" ")}`),
          adresse, code_postal, ville, etape: etapeRh, devis_envoye_le: ["prospect"].includes(etapeRh) ? null : (dateDevis ? `${dateDevis}T09:00:00Z` : new Date().toISOString()), devis_vues: vues,
          prix_vente_ht: prix, taux_tva: tauxDossier, commercial_id: commercial, responsable_id: commercial, date_devis: dateDevis,
          source_externe: "revelhome", ref_externe: String(p.id), revelhome: rh, agence_id: agence,
          ...(estSigne ? { date_signature: dateSignature || new Date().toISOString().slice(0, 10) } : {}),
        }).select(COLS).single();
        if (error) throw new Error("dossier : " + error.message);
        ch = nv;
        bilan.crees++;
      } else {
        const etape = etapeApres(ch.etape, etapeRh);
        // API : la carte garde les règlements déjà connus (l'API ne les fournit pas)
        if (p.api && ch.revelhome) { rh.reglements = ch.revelhome.reglements || []; rh.url = ch.revelhome.url || rh.url; }
        const majCh: Record<string, unknown> = { etape, revelhome: p.api ? { ...(ch.revelhome || {}), ...rh } : rh, devis_vues: Math.max(ch.devis_vues || 0, vues) };
        // Prix et TVA : Revel'Home fait foi pour ses propres dossiers, et pour tout dossier dont le devis est signé
        if (prix && (signes.length || ch.source_externe === "revelhome")) { majCh.prix_vente_ht = prix; majCh.taux_tva = tauxDossier; }
        if (estSigne && dateSignature && ((ch.source_externe === "revelhome" && !p.api) || !ch.date_signature)) majCh.date_signature = dateSignature;
        if (dateDevis && ((ch.source_externe === "revelhome" && !p.api) || !ch.date_devis)) majCh.date_devis = dateDevis;
        await admin.from("chantiers").update(majCh).eq("id", ch.id);
        bilan.mis_a_jour++;
      }
      for (const d of tous) {
        if (!d.numero) continue;
        const ligne: Record<string, unknown> = { chantier_id: ch.id, numero: d.numero, statut: d.annule ? "refuse" : d.signe ? "signe" : "envoye", source: "revelhome",
          // API : libellé et consultations ne sont pas fournis -> jamais effacés
          ...(p.api && d.libelle === undefined ? {} : { libelle: d.libelle && !/^\d+$/.test(d.libelle) ? d.libelle : null }),
          ...(p.api && d.vues === undefined ? {} : { vues: Number(d.vues) || 0 }), ...(d.ttc ? { montant_ht: ht(d), taux_tva: tva(d) } : {}), ...(d.signe && d.signe_le ? { signe_le: `${d.signe_le}T12:00:00Z` } : {}) };
        const { data: exD } = await admin.from("devis_client").select("id, statut, signe_le").eq("chantier_id", ch.id).eq("numero", d.numero).maybeSingle();
        // Revel'Home indique le(s) devis accepté(s) : il fait foi (une variante marquée à tort « signée » repasse « envoyée »)
        if (exD) {
          const statut = signes.length || exD.statut !== "signe" ? ligne.statut : "signe";
          // API : un devis déjà signé n'est jamais « dé-signé », et sa date de signature n'est jamais effacée
          const majD = p.api ? { ...ligne, statut: exD.statut === "signe" ? "signe" : statut, ...(exD.signe_le ? { signe_le: exD.signe_le } : {}) }
            : { ...ligne, statut, ...(ligne.statut !== "signe" && signes.length ? { signe_le: null } : {}) };
          await admin.from("devis_client").update(majD).eq("id", exD.id);
        }
        else await admin.from("devis_client").insert(ligne);
        bilan.devis++;
      }
      // Un même dossier LMS peut regrouper plusieurs projets Revel'Home (avenant, complément) : prix = tous ses devis acceptés
      if (signes.length) {
        const { data: sg } = await admin.from("devis_client").select("montant_ht").eq("chantier_id", ch.id).eq("statut", "signe");
        const tot = Math.round((sg || []).reduce((t: number, x: any) => t + (Number(x.montant_ht) || 0), 0) * 100) / 100;
        if (tot > 0 && Math.abs(tot - prix) > 0.01) await admin.from("chantiers").update({ prix_vente_ht: tot }).eq("id", ch.id);
      }
      // Le contact (demande) de ce projet, s'il existe, passe en « Convertie » et pointe vers le dossier
      await admin.from("demandes").update({ statut: "convertie", chantier_id: ch.id, etape_externe: p.statut || null }).eq("agence_id", agence).eq("source", "revelhome").in("ref_externe", idsDe(p)).neq("statut", "convertie");
      // Règlements Revel'Home : simple information affichée dans la carte Revel'Home du dossier (« acompte payé le… »).
      // Aucune facture ni encaissement n'est créé. Doublons ignorés, total plafonné au TTC des devis signés.
      const numerosSignes = new Set(signes.map((d) => d.numero));
      const ttcSigne = signes.reduce((s, d) => s + (Number(d.ttc) || ht(d) * (1 + tva(d) / 100)), 0);
      const vusR = new Set<string>();
      let cumul = 0;
      const gardees = new Set<string>();
      // deno-lint-ignore no-explicit-any
      const retenus: any[] = [];
      // Les règlements déjà repris (et payés) passent en premier
      const rangR = (r: { statut?: string }) => (/Payé/.test(r.statut || "") ? 0 : 1);
      const ordre = [...regl].sort((a, b) => rangR(a) - rangR(b) || String(a.paye_le || a.cree_le || "9").localeCompare(String(b.paye_le || b.cree_le || "9")));
      for (const r of ordre) {
        if (!signes.length || !r.ttc || !/Payé|Demandé|En attente/.test(r.statut || "")) continue;
        if (r.devis && !numerosSignes.has(r.devis)) continue;
        const cle = `${r.type}|${r.ttc}|${r.cree_le}|${r.paye_le}|${r.statut}`;
        if (vusR.has(cle)) continue; vusR.add(cle);
        if (ttcSigne && cumul + r.ttc > ttcSigne + 1) continue;
        cumul += r.ttc;
        retenus.push({ type: r.type, devis: r.devis || null, statut: r.statut, ttc: r.ttc, paye_le: r.paye_le || null });
      }
      // Factures « RH-… » créées par une ancienne version de la passerelle : retirées
      const { data: anciennes } = p.api ? { data: [] } : await admin.from("factures").select("id, numero").eq("chantier_id", ch.id).like("numero", "RH-%");
      const aRetirer = (anciennes || []).filter((f: any) => !gardees.has(f.numero)).map((f: any) => f.id);
      if (aRetirer.length) {
        await admin.from("encaissements").delete().in("facture_id", aRetirer);
        await admin.from("factures").delete().in("id", aRetirer);
        bilan.retirees = (bilan.retirees || 0) + aRetirer.length;
      }
      // La carte Revel'Home du dossier n'affiche que les règlements retenus (devis acceptés, sans doublon) ; l'API n'en fournit pas
      if (!p.api) await admin.from("chantiers").update({ revelhome: { ...rh, reglements: retenus } }).eq("id", ch.id);
    } catch (e) { bilan.erreurs.push(`${p.id} : ${(e as Error).message}`); }
  }
  await admin.from("imports").insert({ agence_id: agence, source: "revelhome", fichier: `${source} (${projets.length} projets)`, crees: bilan.crees, mis_a_jour: bilan.mis_a_jour, ignores: (bilan.ignores || 0) + bilan.erreurs.length });
  return bilan;
}
