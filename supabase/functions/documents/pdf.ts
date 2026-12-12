// Génération de PDF simples (accord signé, attestation TVA, PV de réception) — pdf-lib, polices standard
import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage } from "npm:pdf-lib@1.17.1";

const propre = (s: unknown) => String(s ?? "").normalize("NFC").replace(/[^\x20-\x7E\xA0-\xFF€’‘“”–—…œŒ•]/g, "?");

export type Bloc =
  | { t: "titre"; texte: string }
  | { t: "sous"; texte: string }
  | { t: "texte"; texte: string; gras?: boolean; taille?: number; couleur?: [number, number, number] }
  | { t: "ligne"; gauche: string; droite: string }
  | { t: "case"; texte: string; coche: boolean }
  | { t: "espace"; h?: number }
  | { t: "image"; png: Uint8Array; largeur: number; legende?: string };

export async function construirePdf(entete: { titre: string; reference: string; date: string; entreprise?: string }, blocs: Bloc[], logo?: Uint8Array | null) {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const L = 595, H = 842, M = 50;
  let page: PDFPage = doc.addPage([L, H]);
  let y = H - M;
  const nouvellePage = () => { page = doc.addPage([L, H]); y = H - M; };
  const place = (h: number) => { if (y - h < M + 30) nouvellePage(); };
  const lignes = (texte: string, font: PDFFont, taille: number, largeur: number) => {
    const out: string[] = [];
    for (const para of propre(texte).split("\n")) {
      let cur = "";
      for (const mot of para.split(" ")) {
        const essai = cur ? cur + " " + mot : mot;
        if (font.widthOfTextAtSize(essai, taille) > largeur && cur) { out.push(cur); cur = mot; } else cur = essai;
      }
      out.push(cur);
    }
    return out;
  };
  // En-tête
  page.drawRectangle({ x: 0, y: H - 70, width: L, height: 70, color: rgb(0.12, 0.13, 0.15) });
  page.drawRectangle({ x: 0, y: H - 74, width: L, height: 4, color: rgb(0.95, 0.72, 0.2) });
  if (logo) {
    try { let img; try { img = await doc.embedPng(logo); } catch { img = await doc.embedJpg(logo); } const k = 46 / img.height; page.drawRectangle({ x: M - 6, y: H - 64, width: img.width * k + 12, height: 58, color: rgb(1, 1, 1) }); page.drawImage(img, { x: M, y: H - 60, width: img.width * k, height: 46 }); } catch { /* logo facultatif */ }
  }
  // Nom de la société qui émet le document (chaque adhérent sous son propre nom)
  const nomSoc = propre((entete.entreprise || "Les Menuiseries du Soleil").toUpperCase());
  page.drawText(nomSoc, { x: L - M - fb.widthOfTextAtSize(nomSoc, 11), y: H - 32, size: 11, font: fb, color: rgb(1, 1, 1) });
  if (!entete.entreprise || entete.entreprise === "Les Menuiseries du Soleil") {
    page.drawText(propre("Menuiseries · Fermetures · Protections solaires · Fréjus"), { x: L - M - f.widthOfTextAtSize(propre("Menuiseries · Fermetures · Protections solaires · Fréjus"), 8), y: H - 48, size: 8, font: f, color: rgb(0.85, 0.85, 0.85) });
  }
  y = H - 110;
  page.drawText(propre(entete.titre), { x: M, y, size: 18, font: fb, color: rgb(0.12, 0.13, 0.15) }); y -= 18;
  page.drawText(propre(`${entete.reference} — ${entete.date}`), { x: M, y, size: 10, font: f, color: rgb(0.37, 0.39, 0.42) }); y -= 24;

  for (const b of blocs) {
    if (b.t === "espace") { y -= b.h ?? 10; continue; }
    if (b.t === "titre" || b.t === "sous") {
      const s = b.t === "titre" ? 13 : 11;
      place(s + 14); y -= 6;
      page.drawText(propre(b.texte), { x: M, y, size: s, font: fb, color: rgb(0.12, 0.13, 0.15) });
      if (b.t === "titre") page.drawRectangle({ x: M, y: y - 5, width: 36, height: 2, color: rgb(0.95, 0.72, 0.2) });
      y -= s + 8; continue;
    }
    if (b.t === "texte") {
      const s = b.taille ?? 10; const font = b.gras ? fb : f;
      for (const l of lignes(b.texte, font, s, L - 2 * M)) { place(s + 4); page.drawText(l, { x: M, y, size: s, font, color: b.couleur ? rgb(...b.couleur) : rgb(0.15, 0.16, 0.18) }); y -= s + 4; }
      y -= 2; continue;
    }
    if (b.t === "ligne") {
      place(16);
      page.drawText(propre(b.gauche), { x: M, y, size: 10, font: f, color: rgb(0.37, 0.39, 0.42) });
      const d = propre(b.droite); page.drawText(d, { x: L - M - fb.widthOfTextAtSize(d, 10), y, size: 10, font: fb });
      page.drawLine({ start: { x: M, y: y - 4 }, end: { x: L - M, y: y - 4 }, thickness: 0.5, color: rgb(0.9, 0.9, 0.9) });
      y -= 16; continue;
    }
    if (b.t === "case") {
      const ls = lignes(b.texte, f, 10, L - 2 * M - 18);
      place(ls.length * 14 + 4);
      page.drawRectangle({ x: M, y: y - 2, width: 10, height: 10, borderColor: rgb(0.3, 0.3, 0.3), borderWidth: 1 });
      if (b.coche) page.drawText("X", { x: M + 2, y: y, size: 9, font: fb });
      ls.forEach((l, i) => page.drawText(l, { x: M + 18, y: y - i * 13, size: 10, font: f }));
      y -= ls.length * 13 + 6; continue;
    }
    if (b.t === "image") {
      const img = await doc.embedPng(b.png);
      const k = b.largeur / img.width; const h = img.height * k;
      place(h + 26);
      page.drawRectangle({ x: M, y: y - h - 4, width: b.largeur + 8, height: h + 8, borderColor: rgb(0.85, 0.85, 0.85), borderWidth: 1 });
      page.drawImage(img, { x: M + 4, y: y - h, width: b.largeur, height: h });
      y -= h + 12;
      if (b.legende) { page.drawText(propre(b.legende), { x: M, y, size: 8, font: f, color: rgb(0.4, 0.4, 0.4) }); y -= 14; }
    }
  }
  // Pied de page
  const pages = doc.getPages();
  pages.forEach((p, i) => p.drawText(propre(`${entete.entreprise || "Les Menuiseries du Soleil"} — document généré électroniquement — page ${i + 1}/${pages.length}`), { x: M, y: 24, size: 7, font: f, color: rgb(0.55, 0.55, 0.55) }));
  return await doc.save();
}

export async function logoPng(url = "https://lms-pilotage.vercel.app/logo.png") {
  try { const r = await fetch(url); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; } catch { return null; }
}
export const eurFr = (v: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(Number(v) || 0).replace(/ | /g, " ");
export const dateFr = (d: string | Date) => new Date(d).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" });
