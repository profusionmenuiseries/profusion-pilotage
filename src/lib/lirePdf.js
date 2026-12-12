/**
 * Texte d'un PDF. Si le PDF est une image (ex. « Microsoft Print to PDF »), lecture des caractères (OCR)
 * avec le moteur hébergé par l'application. toutesPages : toutes les pages (métré), sinon 1re et dernière (client, totaux).
 */
/** Texte remis dans l'ordre de lecture (lignes de haut en bas, de gauche à droite) : « IMPONIBILE €: 242.03 » et non l'inverse */
export function lignesVisuelles(items) {
  const lignes = [];
  for (const i of items.filter((x) => x.str && x.str.trim())) {
    const y = i.transform[5]; const x = i.transform[4];
    let l = lignes.find((k) => Math.abs(k.y - y) <= Math.max(2, (i.height || 8) * 0.35));
    if (!l) { l = { y, items: [] }; lignes.push(l); }
    l.items.push({ x, s: i.str });
  }
  return lignes.sort((a, b) => b.y - a.y).map((l) => l.items.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(' ')).join('\n');
}

export async function textePdf(f, onEtat = () => {}, { toutesPages = false, parLignes = false } = {}) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await Promise.race([
    pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise,
    new Promise((_, ko) => setTimeout(() => ko(new Error('délai de lecture dépassé')), 25000)),
  ]);
  let t = '';
  for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    if (parLignes) t += lignesVisuelles(c.items) + '\n';
    else t += c.items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  if (t.replace(/\s/g, '').length > 60) return t;
  // PDF « imprimé » en image (ex. Microsoft Print to PDF) : on lit les pages par reconnaissance de caractères.
  // Première page (client) et dernière (totaux) suffisent.
  const pages = toutesPages ? Array.from({ length: Math.min(doc.numPages, 12) }, (_, i) => i + 1) : [...new Set([1, doc.numPages])];
  const { createWorker } = await import('tesseract.js');
  onEtat(`Le document est scanné : lecture des caractères en cours (environ ${pages.length * 8} secondes)…`);
  // Moteur et dictionnaire français hébergés avec l'application (aucun service extérieur)
  const ocr = await createWorker('fra', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr/lang', gzip: true });
  let lu = '';
  try {
    for (const n of pages) {
      const page = await doc.getPage(n);
      // Haute définition : les petits chiffres d'un tableau (« 1,50 », « 79,5x95,5 ») se lisent bien mieux
      const vue = page.getViewport({ scale: 4 });
      const canvas = document.createElement('canvas');
      canvas.width = vue.width; canvas.height = vue.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vue }).promise;
      onEtat(`Lecture de la page ${n} sur ${doc.numPages}…`);
      lu += (await ocrRedresse(ocr, canvas, onEtat)) + '\n';
    }
  } finally { await ocr.terminate(); }
  return lu;
}


/**
 * En-tête de la 1re page lu par reconnaissance de caractères : utile quand le nom du fournisseur
 * n'existe que dans son logo / papier à en-tête (image), comme sur les ARC Palagina.
 */
export async function texteEntetePdf(f, onEtat = () => {}) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const vue = page.getViewport({ scale: 3 });
  const plein = document.createElement('canvas');
  plein.width = vue.width; plein.height = vue.height;
  await page.render({ canvasContext: plein.getContext('2d'), viewport: vue }).promise;
  const haut = Math.round(vue.height * 0.16);
  const canvas = document.createElement('canvas');
  canvas.width = vue.width; canvas.height = haut;
  canvas.getContext('2d').drawImage(plein, 0, 0, vue.width, haut, 0, 0, vue.width, haut);
  onEtat('Lecture de l’en-tête du fournisseur…');
  const { createWorker } = await import('tesseract.js');
  const ocr = await createWorker('fra', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr/lang', gzip: true });
  try { return (await ocr.recognize(canvas)).data.text || ''; } finally { await ocr.terminate(); }
}

/** Page tournée d'un quart (scan d'un document à l'italienne) : on lit dans le bon sens */
function tourner(canvas, sens) {
  const c = document.createElement('canvas');
  c.width = canvas.height; c.height = canvas.width;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate((sens * Math.PI) / 2);
  x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}
async function ocrRedresse(ocr, canvas, onEtat = () => {}) {
  let meilleur = (await ocr.recognize(canvas)).data;
  if (meilleur.confidence >= 70 && (meilleur.text || '').replace(/\s/g, '').length > 200) return meilleur.text || '';
  for (const sens of [1, -1, 2]) {
    onEtat('Le document semble tourné : redressement…');
    const d = (await ocr.recognize(sens === 2 ? tourner(tourner(canvas, 1), 1) : tourner(canvas, sens))).data;
    if (d.confidence > meilleur.confidence) meilleur = d;
    if (meilleur.confidence >= 75) break;
  }
  return meilleur.text || '';
}

/** Photo ou image scannée (JPG, PNG…) : lecture des caractères, redressée si besoin */
export async function texteImage(f, onEtat = () => {}) {
  const img = await createImageBitmap(f);
  // Agrandie si trop petite (photo de téléphone compressée), réduite si énorme
  const ech = Math.max(0.5, Math.min(3, 3400 / Math.max(img.width, img.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * ech); canvas.height = Math.round(img.height * ech);
  const x = canvas.getContext('2d');
  x.filter = 'grayscale(1) contrast(1.25)';
  x.drawImage(img, 0, 0, canvas.width, canvas.height);
  onEtat('Lecture de l’image en cours (environ 10 secondes)…');
  const { createWorker } = await import('tesseract.js');
  const ocr = await createWorker('fra', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr/lang', gzip: true });
  try { return await ocrRedresse(ocr, canvas, onEtat); } finally { await ocr.terminate(); }
}
