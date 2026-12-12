/* LMS PILOTAGE — passerelle planning Krafteo -> LMS Pilotage
   S'exécute dans l'onglet Krafteo (votre session) : lit les rendez-vous et les envoie au planning LMS.
   Aucun mot de passe n'est lu ni transmis. Code passerelle : LMS Pilotage > Paramètres > Passerelles. */
/* Lecture du planning : 6 mois en arrière, 6 mois en avant ; répétitions dépliées ; n° de devis du dossier */
window.__lmsLireKrafteo = async (get, etat = () => {}) => {
  const debut = new Date(); debut.setMonth(debut.getMonth() - 6, 1); debut.setHours(0, 0, 0, 0);
  const fin = new Date(); fin.setMonth(fin.getMonth() + 7, 1); fin.setHours(0, 0, 0, 0);
  const bruts = new Map();
  for (let d = new Date(debut); d < fin; d.setMonth(d.getMonth() + 1)) {
    const a = new Date(d), b = new Date(d); b.setMonth(b.getMonth() + 1);
    etat(`Lecture du planning : ${a.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}…`);
    const l = await get(`/event-calendar?startAt=${a.toISOString()}&endAt=${b.toISOString()}&includeEventDossierAssigned=false`);
    // RDV commerciaux, métrages, poses et finitions (pas l'administratif, les congés…)
    (Array.isArray(l) ? l : l.data || []).filter((e) => ['commerce', 'metrage', 'pose', 'finition'].includes(e.agenda?.agendaCategory?.slug)).forEach((e) => bruts.set(e.id, e));
  }
  // Répétitions (RRULE simple : quotidienne / hebdomadaire / mensuelle, INTERVAL, BYDAY, UNTIL, COUNT)
  const JOURS = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };
  const deplier = (e) => {
    const s = new Date(e.start_date), dur = new Date(e.end_date) - s;
    if (!e.rrule) return [{ debut: s, fin: new Date(s.getTime() + dur), ref: String(e.id) }];
    const r = Object.fromEntries((e.rrule.split('\n').find((x) => x.startsWith('RRULE:')) || '').slice(6).split(';').filter(Boolean).map((x) => x.split('=')));
    const pas = Number(r.INTERVAL || 1);
    const jusqua = r.UNTIL ? new Date(r.UNTIL.replace(/^(\d{4})(\d\d)(\d\d)(T(\d\d)(\d\d)(\d\d))?Z?$/, (m, y, mo, d, t, h = '23', mi = '59', se = '59') => `${y}-${mo}-${d}T${h}:${mi}:${se}Z`)) : e.recurrentEndDate ? new Date(e.recurrentEndDate) : fin;
    const exclues = new Set((e.rruleExdates || []).map((x) => new Date(x).toISOString().slice(0, 10)));
    const jours = r.BYDAY ? r.BYDAY.split(',').map((j) => JOURS[j.slice(-2)]) : [s.getUTCDay()];
    const out = []; let n = 0;
    for (let t = new Date(s); t <= jusqua && t < fin && n < 2000; t = new Date(t.getTime() + 86400000)) {
      const ecart = Math.floor((Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate())) / 86400000);
      let ok = false;
      if (r.FREQ === 'DAILY') ok = ecart % pas === 0;
      else if (r.FREQ === 'WEEKLY') ok = jours.includes(t.getUTCDay()) && Math.floor((ecart + ((s.getUTCDay() + 6) % 7)) / 7) % pas === 0;
      else if (r.FREQ === 'MONTHLY') ok = t.getUTCDate() === s.getUTCDate() && ((t.getUTCFullYear() - s.getUTCFullYear()) * 12 + t.getUTCMonth() - s.getUTCMonth()) % pas === 0;
      else ok = ecart === 0;
      if (!ok) continue;
      n++; if (r.COUNT && n > Number(r.COUNT)) break;
      const jour = t.toISOString().slice(0, 10);
      if (exclues.has(jour) || t < debut) continue;
      out.push({ debut: new Date(t), fin: new Date(t.getTime() + dur), ref: `${e.id}-${jour}` });
    }
    return out;
  };
  // N° de devis de chaque dossier Krafteo
  const dossiers = new Map();
  const ids = [...new Set([...bruts.values()].map((e) => e.dossier?.id).filter(Boolean))];
  let i = 0;
  const ouvrier = async () => { while (i < ids.length) { const id = ids[i++]; etat(`Lecture des dossiers : ${i} / ${ids.length}`); try { dossiers.set(id, await get('/dossier/' + id)); } catch { dossiers.set(id, null); } } };
  await Promise.all([ouvrier(), ouvrier(), ouvrier()]);
  const adresse = (a) => (a ? [a.street, a.postal_code, a.city].filter(Boolean).join(' ') : null);
  const sortie = [];
  for (const e of bruts.values()) {
    const d = e.dossier ? dossiers.get(e.dossier.id) : null;
    const client = d?.customer || e.dossier?.customer;
    const nomClient = client ? [client.first_name, client.last_name].filter(Boolean).join(' ') : '';
    for (const o of deplier(e)) {
      sortie.push({
        ref: o.ref, debut: o.debut.toISOString(), fin: o.fin.toISOString(),
        titre: (e.title || '').replace(/ - null$/, '').trim() || nomClient || e.agenda?.label,
        description: e.description || null, statut: e.status, prive: !!e.isPrivate,
        categorie: e.agenda?.agendaCategory?.slug || null, agenda: e.agenda?.label || null,
        adresse: adresse(e.address) || adresse(d?.address) || adresse(d?.customer?.address) || null,
        intervenants: (e.users || []).map((u) => [u.first_name, u.last_name].filter(Boolean).join(' ').trim()),
        emails: (e.users || []).map((u) => u.email).filter(Boolean),
        devis: (d?.quote || []).map((q) => q.reference).filter(Boolean),
        client: client?.last_name || null,
      });
    }
  }
  return sortie;
};

/* Contacts entrants : dossiers Krafteo en qualification / devis (fiche créée, RDV commercial, devis envoyé, lu, accepté, refusé…) */
window.__lmsLireContactsKrafteo = async (get, etat = () => {}) => {
  const ETAPES = [5, 2, 3, 6, 7, 40, 8, 9, 10, 11, 42, 43, 41, 12, 13, 14];
  const liste = new Map();
  for (const s of ETAPES) {
    for (let off = 0; off < 3000; off += 100) {
      etat(`Lecture des contacts entrants (étape ${s})…`);
      const l = await get(`/dossier?stages[0]=${s}&limit=100&offset=${off}`);
      const t = Array.isArray(l) ? l : l.data || [];
      t.forEach((d) => liste.set(d.id, d));
      if (t.length < 100) break;
    }
  }
  const ids = [...liste.keys()];
  const details = new Map();
  let i = 0;
  const ouvrier = async () => { while (i < ids.length) { const id = ids[i++]; etat(`Lecture des contacts : ${i} / ${ids.length}`); try { details.set(id, await get('/dossier/' + id)); } catch { details.set(id, null); } } };
  await Promise.all([ouvrier(), ouvrier(), ouvrier()]);
  return ids.map((id) => {
    const l = liste.get(id), d = details.get(id) || l;
    const c = d.customer || l.customer || {};
    const a = d.address || c.address || {};
    const devis = (d.quote || []).filter((q) => q.reference);
    const dernier = devis.filter((q) => Number(q.amount_excl_tax) > 0).pop() || devis[devis.length - 1];
    return {
      ref: String(id), etape: d.currentStage?.stage_id ?? l.currentStage?.stage_id ?? null, etape_nom: d.currentStage?.stage?.name || l.currentStage?.stage?.name || null,
      nom: c.last_name || c.legal_name || d.name || 'Sans nom', prenom: c.first_name || null, telephone: c.phone_number || c.landline_number || null, email: c.email || null,
      adresse: a.street || null, code_postal: a.postal_code || null, ville: a.city || null, description: d.description || null,
      devis: [...new Set(devis.map((q) => q.reference))], montant_ht: dernier ? Number(dernier.amount_excl_tax) || null : null,
      emails: (d.assignedUsers || []).map((u) => u.email).filter(Boolean), cree: d.created_at || null, maj: d.updated_at || null,
    };
  });
};

(() => {
  // Krafteo n'est plus synchronisé (10/11/2026) : contacts importés depuis Revel'Home, planning géré directement dans LMS
  alert('Krafteo n’est plus synchronisé : les contacts arrivent depuis Revel\u2019Home (même favori, cliqué dans Revel\u2019Home) et le planning se gère dans LMS Pilotage.');
})();
