// Lecture d'une facture client (PDF ProDevis ou autre) : n°, dates, montants, taux de TVA, type.
const montant = (s) => { const v = Number(String(s).replace(/[\s  ]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
const MT = '(-?\\d{1,3}(?:[\\s\\u00a0\\u202f.]\\d{3})*(?:,\\d{2})|-?\\d+(?:,\\d{2}))';
const DATE = '(\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4})';
const iso = (d) => { if (!d) return null; const [j, m, a] = d.split(/[\/.\-]/).map(Number); const an = a < 100 ? 2000 + a : a; if (!j || !m || !an || m > 12 || j > 31) return null; return `${an}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`; };
const dernier = (texte, re) => { let r = null; for (const m of texte.matchAll(re)) r = m; return r; };

export function analyserFactureClient(texte) {
  const t = String(texte || '').replace(/ | /g, ' ');
  const debut = t.slice(0, 1500);
  const type = /\bavoir\b/i.test(debut) ? 'avoir' : /situation/i.test(debut) ? 'situation' : /acompte/i.test(debut) && !/solde/i.test(debut) ? 'acompte' : 'solde';
  const num = t.match(/num[ée]ro\s*de\s*facture\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/_.]{2,})/i)
    || t.match(/^\s*facture\s+(?:n[°o º]\s*)?([A-Z]{0,4}[-_ ]?\d[A-Z0-9\-\/_.]{3,})\s*$/im)
    || t.match(/factur[e]?\s*(?:d['’]\s*acompte|de\s+situation|de\s+solde|d['’]\s*avoir)?\s*(?:n[°o º]|num[ée]ro|ref\.?)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/_.]{2,})/i)
    || t.match(/\b((?:FA|FC|FAC|F)[-_ ]?\d{2,4}[-_ ]?\d{2,6})\b/)
    || t.match(/\bAVOIR\s*(?:n[°o]|num[ée]ro)\s*[:.]?\s*([A-Z0-9][A-Z0-9\-\/_.]{2,})/i);
  const dIso = t.match(/date\s*(?:de\s*(?:la\s*)?)?facture\s*[:.]?\s*(\d{4})-(\d{2})-(\d{2})/i);
  const date = dIso ? [null, `${dIso[3]}/${dIso[2]}/${dIso[1]}`] : t.match(new RegExp(`(?:date\\s*(?:de\\s*(?:la\\s*)?facture)?|factur[ée]e?\\s*le|émise\\s*le|du)\\s*[:.]?\\s*${DATE}`, 'i')) || t.match(new RegExp(DATE));
  const ech = t.match(new RegExp(`(?:échéance|echeance|à\\s*régler\\s*(?:avant\\s*)?le|date\\s*limite(?:\\s*de\\s*paiement)?|payable\\s*(?:avant\\s*)?le)\\D{0,25}${DATE}`, 'i'));
  // Montants : on prend la dernière occurrence (le récapitulatif en bas de page)
  let ht = dernier(t, new RegExp(`total\\s*(?:net\\s*)?h\\.?\\s*t\\.?(?:\\s*\\(?€\\)?)?\\s*[:]?\\s*${MT}`, 'gi'));
  let ttc = dernier(t, new RegExp(`(?:net\\s*à\\s*payer|total\\s*t\\.?\\s*t\\.?\\s*c\\.?|montant\\s*t\\.?\\s*t\\.?\\s*c\\.?|reste\\s*à\\s*payer)(?:\\s*\\(?€\\)?)?\\s*[:]?\\s*${MT}`, 'gi'));
  if (type === 'acompte') {
    const ac = dernier(t, new RegExp(`acompte[^\\n]{0,80}?${MT}\\s*€?\\s*(?:h\\.?t|ht)`, 'gi'));
    if (ac) ht = ac;
  }
  const taux = {};
  for (const m of t.matchAll(/(?:tva|t\.v\.a\.?)[^\n%]{0,20}?(5[,.]5|10|20)\s*%/gi)) taux[m[1].replace('.', ',')] = (taux[m[1].replace('.', ',')] || 0) + 1;
  for (const m of t.matchAll(/\b(5,5|10|20)\s*%/g)) taux[m[1]] = (taux[m[1]] || 0) + 0.5;
  const tvaTxt = Object.entries(taux).sort((a, b) => b[1] - a[1])[0]?.[0];
  const tva = tvaTxt ? Number(tvaTxt.replace(',', '.')) : null;
  let vht = ht ? montant(ht[1]) : null;
  const vttc = ttc ? montant(ttc[1]) : null;
  if (!vht && vttc && tva) vht = Math.round((vttc / (1 + tva / 100)) * 100) / 100;
  return {
    type, numero: num ? num[1].replace(/[.,;]$/, '') : null,
    date: iso(date?.[1]), echeance: iso(ech?.[1]),
    ht: vht !== null ? Math.abs(vht) : null, ttc: vttc !== null ? Math.abs(vttc) : null, tva,
  };
}
