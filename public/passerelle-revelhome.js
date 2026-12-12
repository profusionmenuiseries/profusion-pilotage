/* LMS PILOTAGE — passerelle Revel'Home -> LMS Pilotage
   S'exécute dans l'onglet Revel'Home (votre session) : lit vos projets et les envoie à LMS Pilotage.
   Aucun mot de passe n'est lu ni transmis. Le code passerelle est fourni dans LMS Pilotage > Paramètres > Passerelles. */
(async () => {
  // Instance appelante : LMS Pilotage ou ProFusion Pilotage (déduite de l'adresse d'où ce script est chargé)
  const SRC = (document.currentScript && document.currentScript.src) || '';
  const PROFUSION = /profusion/i.test(SRC);
  const CLE = PROFUSION ? 'profusion-passerelle' : 'lms-passerelle';
  // Même favori dans Krafteo : synchronisation du planning (métrages et poses uniquement)
  if (location.hostname === 'app.krafteo.com') { alert('Krafteo n’est plus synchronisé : cliquez ce favori depuis Revel\u2019Home (contacts, devis, clients signés).'); return; }
  if (location.hostname !== 'pro.revelhome.app') {
    if (confirm("Ce favori se clique depuis Revel'Home (clients signés) (contacts, devis et clients signés).\n\nOK : ouvrir Revel'Home maintenant. Une fois la liste des projets affichée, cliquez de nouveau sur « Envoyer vers LMS ».")) location.href = 'https://pro.revelhome.app/projects/all?d%5BsortBy%5D=updated_at&d%5BsortOrder%5D=desc&f%5BincludeTerminated%5D=1';
    return;
  }
  if (window.__lmsPasserelle) return; window.__lmsPasserelle = true;
  const FONCTION = PROFUSION ? 'https://funlmyruqluliggxiksh.supabase.co/functions/v1/passerelle-revelhome' : 'https://ivyaorkxieqtarhftoyv.supabase.co/functions/v1/passerelle-revelhome';
  let code = ''; try { code = localStorage.getItem(CLE) || ''; } catch { /* */ }
  if (!code) { code = (prompt('Code passerelle LMS Pilotage (Paramètres > Passerelles) :') || '').trim(); if (!code) { window.__lmsPasserelle = false; return; } }
  const boite = document.createElement('div');
  boite.style.cssText = 'position:fixed;z-index:999999;right:20px;bottom:20px;width:340px;background:#1F2226;color:#fff;border-radius:14px;padding:16px 18px;font:14px/1.4 Arial,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);border-top:4px solid #F2B832';
  boite.innerHTML = '<strong style="letter-spacing:.06em">LMS PILOTAGE · passerelle</strong><div id="lms-etat" style="margin-top:8px">Préparation…</div><div style="background:#3a3f45;border-radius:6px;height:8px;margin-top:10px;overflow:hidden"><div id="lms-barre" style="background:#F2B832;height:8px;width:0%"></div></div>';
  document.body.appendChild(boite);
  const etat = (t, p) => { boite.querySelector('#lms-etat').textContent = t; if (p !== undefined) boite.querySelector('#lms-barre').style.width = p + '%'; };
  try {
    const envoyer = async (projets) => {
      const r = await fetch(FONCTION, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-passerelle': code }, body: JSON.stringify({ projets }) });
      const j = await r.json(); if (r.status === 403) { try { localStorage.removeItem(CLE); } catch { /* */ } throw new Error('Code passerelle refusé : vérifiez-le dans LMS Pilotage.'); }
      return j;
    };
    // 1. Liste des projets (page « Tous les projets », chargée en entier)
    if (!location.pathname.startsWith('/projects/all') || !location.search.includes('includeTerminated')) { window.__lmsPasserelle = false; boite.remove(); etat('Ouverture de la liste des projets…'); location.href = '/projects/all?d%5BsortBy%5D=updated_at&d%5BsortOrder%5D=desc&f%5BincludeTerminated%5D=1'; alert('Liste des projets ouverte : cliquez à nouveau sur le favori « Envoyer vers LMS ».'); return; }
    const liste = [...document.querySelectorAll('[data-controller~="live"]')].find((e) => e.getAttribute('data-live-name-value') === 'pro:project-list');
    const compte = () => document.querySelectorAll('[id^="project-"]').length;
    if (liste?.__component) for (let i = 0; i < 60; i++) { const av = compte(); etat(`Lecture de la liste… ${av} projets`); try { await liste.__component.action('more'); } catch { /* */ } await new Promise((r) => setTimeout(r, 500)); if (compte() === av) break; }
    const ligne = (row) => {
      const cols = [...row.children[2].children].map((c) => [...c.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => e.textContent.trim()));
      const dv = (cols[3] || []).filter((x) => /^\d{6,}[a-z]?/.test(x));
      return { id: row.id.slice(8), nom: cols[0]?.[0] || '', lieu: cols[0]?.[1] || '', statut: cols[1]?.[0] || '', date: cols[1]?.[1] || '', titre: (cols[2] || [])[0] || null, equipe: (cols[2] || []).filter((x) => /^[A-Z]{2}$/.test(x)), devis: dv.map((x) => ({ numero: x.match(/^\d{6,}[a-z]?/)[0], signe: /✓/.test(x) })) };
    };
    const MOIS = { janv: 1, janvier: 1, fevr: 2, fevrier: 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6, juil: 7, juillet: 7, aout: 8, sept: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12 };
    const dateIso = (s) => { const m = String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').match(/(\d{1,2}) ([a-z]+)\.? (\d{4})/i); if (!m || !MOIS[m[2].toLowerCase()]) return null; return `${m[3]}-${String(MOIS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
    const euros = (s) => { const m = String(s || '').match(/(?<![\d,.])(\d{1,3}(?:[\s  ]\d{3})*,\d{2}) €/); return m ? Number(m[1].replace(/[\s  ]/g, '').replace(',', '.')) : null; };
    const texte = (el) => { const x = el.cloneNode(true); x.querySelectorAll('script,style,svg,template,[role=menu]').forEach((e) => e.remove()); return x.textContent.replace(/\s+/g, ' ').trim(); };
    // Texte d'une carte sans ses fenêtres (aperçu PDF, déplacement…) : « Accepté Actions du devis Le 20 novembre 2026 112608338c 4 766,13 € Signé via Revel'Home »
    const texteCarte = (el) => { const x = el.cloneNode(true); x.querySelectorAll('script,style,svg,template,[role=menu],dialog,[role=dialog],form,.modal').forEach((e) => e.remove()); return x.textContent.replace(/https?:\S+/g, '').replace(/\s+/g, ' ').trim(); };
    const page = async (url) => new DOMParser().parseFromString(await (await fetch(url, { credentials: 'include' })).text(), 'text/html');
    // Lecture des PDF de devis (total HT et TVA réels)
    let pdfjs = null;
    const lirePdf = async (url) => {
      if (!pdfjs) { pdfjs = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.0.379/pdf.worker.min.mjs'; }
      const doc = await pdfjs.getDocument({ data: await (await fetch(url)).arrayBuffer() }).promise;
      let t = ''; for (let i = 1; i <= doc.numPages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + ' ';
      t = t.replace(/\s+/g, ' ');
      const ht = euros((t.match(/Total HT ?: ?([\d\s\u00a0\u202f]+,\d{2}) ?€/) || [])[1] + ' €');
      const taux = [...t.matchAll(/Total TVA \d \((\d+(?:,\d+)?) ?%\) ?= ?([\d\s\u00a0\u202f]+,\d{2}) ?€/g)].map((m) => ({ taux: Number(m[1].replace(',', '.')), montant: euros(m[2] + ' €') || 0 })).sort((a, b) => b.montant - a.montant);
      return { ht_pdf: ht, tva_pdf: taux[0]?.montant > 0 ? taux[0].taux : (ht ? 0 : undefined) };
    };
    const detail = async (id) => {
      const html = await (await fetch('/projet/' + id, { credentials: 'include' })).text();
      const d = new DOMParser().parseFromString(html, 'text/html');
      const pdfs = [...html.matchAll(/title&quot;:&quot;([^&]*?)&quot;,&quot;downloadUrl&quot;:&quot;(https:[^&]*)/g)].map((m) => ({ titre: m[1], url: m[2].replace(/\\\//g, '/') }));
      const cf = (h) => { let r = parseInt(h.substr(0, 2), 16), s = ''; for (let i = 2; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.substr(i, 2), 16) ^ r); return s; };
      const emails = [...d.querySelectorAll('[data-cfemail]')].map((e) => cf(e.getAttribute('data-cfemail')));
      const tels = [...d.querySelectorAll('a[href^="tel:"]')].map((a) => { const n = a.getAttribute('href').slice(4).replace(/\D/g, '').replace(/^33(?=\d{9}$)/, '0'); return n.length === 10 ? n.replace(/(\d{2})(?=\d)/g, '$1 ') : a.getAttribute('href').slice(4); });
      // Devis : montant TTC exact et taux de TVA lus dans la fiche du devis
      const vus = new Set(); const devis = [];
      for (const c of d.querySelectorAll('[data-quote-card]')) {
        const modif = c.querySelector('[data-fetch*="/modify"]')?.getAttribute('data-fetch');
        const t = texteCarte(c);
        if (!modif || vus.has(modif)) continue; vus.add(modif);
        let numero = null, libelle = null, ttc = euros(t), tva = 20, date = dateIso(t.match(/(?:Ajouté|Envoyé) le (.{5,20}?\d{4})/)?.[1]);
        try {
          const f = await page(modif);
          const v = (n) => f.querySelector(`[name="modify_quote[${n}]"]`);
          numero = v('reference')?.value?.trim() || null; libelle = v('title')?.value?.trim() || null;
          const m = Number(String(v('amount')?.value || '').replace(/\s/g, '').replace(',', '.')); if (m) ttc = m;
          tva = v('attestationTva10Enabled')?.checked ? 10 : v('attestationTvaEnabled')?.checked ? 5.5 : 20;
          date = v('createdAt')?.value || date;
        } catch { /* fiche illisible : on garde la carte */ }
        const num = numero || t.match(/\b(\d{5,}[a-zA-Z]{0,2})\b/)?.[1] || null;
        // Statut de la carte : « Accepté » (signé en ligne) ou ancien libellé « Signé »
        const signe = /^(Accepté|Signé)(?=\s|$)/.test(t) || /Signé via|Signé le/.test(t);
        let lu = {};
        const pdf = num && pdfs.find((x) => /^devis/i.test(x.titre) && x.titre.includes(num));
        if (pdf) { try { lu = await lirePdf(pdf.url); } catch { /* PDF illisible */ } }
        if (lu.tva_pdf === 0) delete lu.tva_pdf;
        devis.push({ ...lu, numero: num, libelle, ttc, tva, date, vues: Number(t.match(/(\d+) (?:vues?|visites?)/)?.[1] || 0), signe, signe_le: signe ? dateIso((t.match(/(?:Signé|Accepté) le (.{5,20}?\d{4})/) || t.match(/^(?:Accepté|Signé)\s.*?\sLe (.{5,20}?\d{4})/))?.[1]) : null, annule: /^(Annulé|Refusé)/.test(t) });
      }
      // Règlements : montant, statut, dates
      const vusR = new Set(); const reglements = [];
      for (const c of d.querySelectorAll('[data-payment-card]')) {
        const rid = [...c.querySelectorAll('[data-fetch],[hx-get],[hx-post],a')].map((e) => e.getAttribute('data-fetch') || e.getAttribute('hx-get') || e.getAttribute('hx-post') || e.getAttribute('href') || '').map((u) => u.match(/payments?\/([A-Za-z0-9]{8,})/)?.[1]).find(Boolean);
        const t = texteCarte(c);
        // « Réglé Actions du règlement 12 novembre 2026 112608322 250,01 € Acompte - 50 % … » ; « Demandé … Créé le 27 novembre 2026 »
        const st = t.match(/^(Réglé|Payé|Préparé|Demandé|En attente|Annulé|Remboursé|Échoué|Expiré)/)?.[1] || t.match(/€ (Payé|Préparé|Demandé|En attente|Annulé|Remboursé|Échoué)/)?.[1];
        if (!st) continue;
        const statut = st === 'Réglé' ? 'Payé' : st;
        // Même règlement affiché plusieurs fois (relances) : un seul par devis / montant / date de paiement
        const cle = rid || (statut === 'Payé' ? [statut, t.match(/(?:^|\s)(\d{5,}[a-zA-Z]{0,2})(?=\s)/)?.[1], euros(t), t.match(/règlement (\d{1,2} \S+ \d{4})/)?.[1]].join('|') : t); if (vusR.has(cle)) continue; vusR.add(cle);
        reglements.push({ id: rid || null, type: /\bSolde\b/i.test(t) ? 'solde' : 'acompte', devis: t.match(/devis nº\s?(\d+[a-z]?)/)?.[1] || t.match(/(?:^|\s)(\d{5,}[a-zA-Z]{0,2})(?=\s)/)?.[1] || null, ttc: euros(t), statut, mode: t.match(/(Virement|Carte bancaire|CB|Chèque|Espèces|Prélèvement)/)?.[1] || null, cree_le: dateIso(t.match(/Créé le (.{5,20}?\d{4})/)?.[1]), paye_le: statut === 'Payé' ? dateIso((t.match(/Payé le (.{5,20}?\d{4})/) || t.match(/règlement (\d{1,2} \S+ \d{4})/))?.[1]) : null });
      }
      d.querySelectorAll('script,style,svg,template').forEach((e) => e.remove());
      const t = (d.querySelector('main') || d.body).textContent.replace(/\s+/g, ' ');
      return {
        emails, tels, adresse: t.match(/Adresse du chantier (.+?) (?:Équipe|Google Maps)/)?.[1] || null,
        civilite: t.match(/(M\. et Mme|Mme M\.|Mme|M\.|Madame|Monsieur)\s+(.{1,60}?) Envoyer une nouvelle invitation/)?.[1] || null,
        devis, reglements,
      };
    };
    window.__lmsDetail = detail;
    // Synchronisation complète la première fois, puis seulement les projets modifiés depuis la dernière fois
    // Mémoire propre à chaque société (un même navigateur peut servir pour Fréjus et pour AJL)
    const sfx = '-' + String(code).slice(-8);
    let derniere = 0; try { derniere = Number(localStorage.getItem('lms-passerelle-date' + sfx) || 0); } catch { /* */ }
    const quand = (s) => { const i = dateIso(s); return i ? new Date(i).getTime() : Date.now(); };
    let file = [...document.querySelectorAll('[id^="project-"]')].map(ligne);
    // Tous les projets : les signés deviennent des dossiers, les autres des contacts dans « Demandes ».
    // Archivés : ignorés ; perdus : seulement ceux des 3 derniers mois
    file = file.filter((p) => !/archiv/i.test(p.statut || '') && (!/perdu/i.test(p.statut || '') || quand(p.date) >= Date.now() - 90 * 86400000));
    file.forEach((p) => { p.date_iso = dateIso(p.date) || null; });
    // Première synchronisation des contacts : tout est repris une fois, ensuite seulement ce qui a bougé
    let contactsFaits = false; try { contactsFaits = !!localStorage.getItem('lms-passerelle-contacts' + sfx); } catch { /* */ }
    // Lecture des devis acceptés / règlements corrigée (nov. 2026) : une relecture complète une fois
    let v3 = false; try { v3 = !!localStorage.getItem('lms-passerelle-v3' + sfx); } catch { /* */ }
    if (derniere && contactsFaits && v3 && !window.__lmsTout) file = file.filter((p) => quand(p.date) >= derniere - 2 * 86400000);
    const bilan = { crees: 0, mis_a_jour: 0, clients_crees: 0, ignores: 0, erreurs: 0 };
    let fait = 0, i = 0, tampon = [];
    const vider = async () => { if (!tampon.length) return; const lot = tampon; tampon = []; const r = await envoyer(lot); bilan.crees += r.crees || 0; bilan.mis_a_jour += r.mis_a_jour || 0; bilan.clients_crees += r.clients_crees || 0; bilan.ignores += r.ignores || 0; bilan.contacts = (bilan.contacts || 0) + (r.contacts || 0); bilan.erreurs += (r.erreurs || []).length; };
    const ouvrier = async () => {
      while (i < file.length) {
        const p = file[i++];
        try { p.detail = await detail(p.id); } catch { p.detail = {}; }
        if (/ - \d{2}\.\d{2}$/.test(p.titre || '') && p.detail.devis?.[0]?.libelle) p.titre = p.detail.devis[0].libelle;
        tampon.push(p); fait++;
        etat(`Envoi vers LMS Pilotage… ${fait} / ${file.length} projets`, Math.round((fait / Math.max(1, file.length)) * 100));
        if (tampon.length >= 20) await vider();
      }
    };
    await Promise.all([ouvrier(), ouvrier(), ouvrier()]);
    await vider();
    try { localStorage.setItem(CLE, code); localStorage.setItem('lms-passerelle-date' + sfx, String(Date.now())); localStorage.setItem('lms-passerelle-contacts' + sfx, '1'); localStorage.setItem('lms-passerelle-v3' + sfx, '1'); } catch { /* */ }
    etat(`Terminé : ${bilan.crees} dossier(s) créé(s), ${bilan.mis_a_jour} mis à jour, ${bilan.clients_crees} client(s) créé(s)${bilan.contacts ? `, ${bilan.contacts} contact(s) dans « Demandes »` : ''}${bilan.erreurs ? `, ${bilan.erreurs} erreur(s)` : ''}.`, 100);
  } catch (e) { etat('Erreur : ' + e.message); }
  setTimeout(() => { boite.remove(); window.__lmsPasserelle = false; }, 15000);
})();
