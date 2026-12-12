import { FAMILLE, cotesPrincipales } from '../../lib/metreCatalogue.js';
import { teinte } from '../../lib/ral.js';
import { urlImageToile } from '../../lib/toiles.js';

const ENCRE = '#0F2A3D';
const COTE = '#B4432E';

/**
 * Schéma coté d'une position, dessiné d'après les valeurs saisies :
 * vantaux, sens (triangle pointé vers les paumelles), coulissement, forme, imposte,
 * coffre et côté moteur, lames, poteaux… Vue indiquée sous le schéma.
 */
export function SchemaPosition({ ligne, taille = 240, cotes = true, legende = true }) {
  const f = FAMILLE[ligne.famille] || FAMILLE.autre;
  const v = ligne.v || {};
  const g = f.groupe;
  const { l: Lb, h: Hb } = cotesPrincipales(ligne);
  const L = Number(Lb) || (g === 'cloture' ? 4000 : 1200), H = Number(Hb) || (g === 'cloture' ? 1000 : 1350);
  const marge = cotes ? 64 : 26;
  const k = Math.min((taille - marge) / L, (taille - marge) / H);
  const w = Math.max(Math.min(36, taille - marge), L * k), h = Math.max(Math.min(30, taille - marge), H * k);
  const x0 = cotes ? 22 : (taille - w) / 2, y0 = cotes ? 22 : (taille - h) / 2 + 2;
  const fin = { stroke: ENCRE, strokeWidth: 1, fill: 'none' };
  const remplissage = teinte(v.coloris_ext) || '#FFFFFF';
  const verre = { fill: '#DCEBF5', stroke: ENCRE, strokeWidth: 1 };
  const e = [];
  const lignesH = (n, x = x0, ww = w, y = y0, hh = h, cle = 'h') => { for (let i = 1; i < n; i++) e.push(<line key={`${cle}${i}`} x1={x} y1={y + (hh * i) / n} x2={x + ww} y2={y + (hh * i) / n} {...fin} />); };
  const lignesV = (n, cle = 'v', y = y0, hh = h) => { for (let i = 1; i < n; i++) e.push(<line key={`${cle}${i}`} x1={x0 + (w * i) / n} y1={y} x2={x0 + (w * i) / n} y2={y + hh} {...fin} />); };
  // Petits-bois : barre claire cernée, dessinée dans chaque vitrage (composition « colonnes x rangées »)
  const petitsBois = (comp, x, y, ww, hh, cle) => {
    if (!comp) return;
    const barre = (x1, y1, x2, y2, k) => { e.push(<line key={`${k}a`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={ENCRE} strokeWidth="3.2" />); e.push(<line key={`${k}b`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={remplissage === '#FFFFFF' ? '#FFFFFF' : remplissage} strokeWidth="1.6" />); };
    if (comp === 'traverse_haute') return barre(x, y + hh / 3, x + ww, y + hh / 3, `${cle}th`);
    if (comp === 'traverse_basse') return barre(x, y + (hh * 2) / 3, x + ww, y + (hh * 2) / 3, `${cle}tb`);
    const [c, r] = String(comp).split('x').map(Number);
    if (!c || !r) return;
    for (let j = 1; j < c; j++) barre(x + (ww * j) / c, y, x + (ww * j) / c, y + hh, `${cle}c${j}`);
    for (let j = 1; j < r; j++) barre(x, y + (hh * j) / r, x + ww, y + (hh * j) / r, `${cle}r${j}`);
  };
  const coffre = (cote) => {
    e.push(<rect key="coffre" x={x0} y={y0 - 11} width={w} height={11} fill="#F2B832" stroke={ENCRE} strokeWidth="1" />);
    if (cote) e.push(<text key="m" x={cote === 'g' ? x0 + 4 : x0 + w - 4} y={y0 - 2.5} fontSize="8" fontWeight="700" fill={ENCRE} textAnchor={cote === 'g' ? 'start' : 'end'}>M</text>);
  };
  let contour = <rect x={x0} y={y0} width={w} height={h} fill={g === 'menuiserie' || g === 'porte' ? remplissage : 'none'} stroke={ENCRE} strokeWidth="2.4" />;

  if (g === 'menuiserie') {
    const forme = v.forme || 'rectangulaire';
    if (forme === 'oeil_de_boeuf') contour = <ellipse cx={x0 + w / 2} cy={y0 + h / 2} rx={w / 2} ry={h / 2} fill="#DCEBF5" stroke={ENCRE} strokeWidth="2.4" />;
    else if (forme === 'cintree') contour = <path d={`M${x0},${y0 + h} L${x0},${y0 + h * 0.22} Q${x0 + w / 2},${y0 - h * 0.18} ${x0 + w},${y0 + h * 0.22} L${x0 + w},${y0 + h} Z`} fill={remplissage} stroke={ENCRE} strokeWidth="2.4" />;
    else if (forme === 'trapeze') contour = <path d={`M${x0},${y0 + h} L${x0},${y0 + h * 0.3} L${x0 + w},${y0} L${x0 + w},${y0 + h} Z`} fill={remplissage} stroke={ENCRE} strokeWidth="2.4" />;
    else if (forme === 'triangle') contour = <path d={`M${x0},${y0 + h} L${x0 + w / 2},${y0} L${x0 + w},${y0 + h} Z`} fill={remplissage} stroke={ENCRE} strokeWidth="2.4" />;
    if (forme === 'rectangulaire') {
      const yImp = v.imposte && v.imposte !== 'non' ? h * 0.24 : 0;
      if (yImp) {
        e.push(<rect key="imp" x={x0 + 5} y={y0 + 5} width={w - 10} height={yImp - 8} {...verre} />);
        e.push(<line key="impl" x1={x0} y1={y0 + yImp} x2={x0 + w} y2={y0 + yImp} stroke={ENCRE} strokeWidth="2" />);
        if (v.imposte === 'ouvrante') e.push(<polyline key="impo" points={`${x0 + 8},${y0 + 8} ${x0 + w / 2},${y0 + yImp - 6} ${x0 + w - 8},${y0 + 8}`} {...fin} />);
      }
      // Allège fixe (en bas) et fixes latéraux : panneaux vitrés fixes, sans symbole
      const H0 = Number(cotesPrincipales(ligne).h) || 0, L0 = Number(cotesPrincipales(ligne).l) || 0;
      const hAll = v.allege_fixe === 'oui' ? Math.min(h * 0.45, Math.max(h * 0.18, H0 && Number(v.hauteur_allege_fixe) ? (h * Number(v.hauteur_allege_fixe)) / H0 : h * 0.25)) : 0;
      const lFix = v.fixe_lateral && v.fixe_lateral !== 'non' ? Math.min(w * 0.35, Math.max(w * 0.14, L0 && Number(v.largeur_fixe_lateral) ? (w * Number(v.largeur_fixe_lateral)) / L0 : w * 0.25)) : 0;
      const fixG = ['g', 'gd'].includes(v.fixe_lateral) ? lFix : 0, fixD = ['d', 'gd'].includes(v.fixe_lateral) ? lFix : 0;
      const panneauFixe = (x, y, ww, hh, k) => { e.push(<rect key={k} x={x + 5} y={y + 5} width={Math.max(0, ww - 10)} height={Math.max(0, hh - 10)} {...verre} />); };
      if (hAll) { panneauFixe(x0 + fixG, y0 + h - hAll, w - fixG - fixD, hAll, 'all'); e.push(<line key="alll" x1={x0 + fixG} y1={y0 + h - hAll} x2={x0 + w - fixD} y2={y0 + h - hAll} stroke={ENCRE} strokeWidth="2" />); }
      if (fixG) { panneauFixe(x0, y0 + yImp, fixG, h - yImp, 'fxg'); e.push(<line key="fxgl" x1={x0 + fixG} y1={y0 + yImp} x2={x0 + fixG} y2={y0 + h} stroke={ENCRE} strokeWidth="2" />); }
      if (fixD) { panneauFixe(x0 + w - fixD, y0 + yImp, fixD, h - yImp, 'fxd'); e.push(<line key="fxdl" x1={x0 + w - fixD} y1={y0 + yImp} x2={x0 + w - fixD} y2={y0 + h} stroke={ENCRE} strokeWidth="2" />); }
      const yA = y0 + yImp, hA = h - yImp - hAll;
      const xs = x0 + fixG, ws = w - fixG - fixD;
      const type = v.type_ouverture || 'francaise';
      const n = type === 'fixe' ? 1 : Math.max(1, Math.min(6, Number(v.vantaux) || 1));
      // Symboles normalisés, vue intérieure (cf. planche « VUE INTÉRIEURE ») :
      // les traits partent du côté des paumelles et se rejoignent du côté de l'ouverture (poignée) ;
      // traits pleins = ouverture vers soi, pointillés = ouverture vers l'autre face (à l'anglaise, à l'italienne, projection).
      const COUL = ['coulissant', 'levant_coulissant', 'galandage'];
      const versExt = type === 'anglaise' || (type === 'francaise' && v.ouverture_vers === 'exterieure');
      const loin = (exterieur) => (exterieur !== (v.vue === 'exterieure') ? '5 4' : undefined); // pointillés si le vantail s'éloigne de l'observateur
      const trait = (pts, k, dash) => e.push(<polyline key={k} points={pts.map((p) => p.join(',')).join(' ')} {...fin} strokeWidth="1.3" strokeDasharray={dash} />);
      const fleche = (x1, y1, x2, y2, k, creuse) => e.push(<line key={k} x1={x1} y1={y1} x2={x2} y2={y2} {...fin} strokeWidth="1.4" markerEnd={creuse ? 'url(#flecheCreuse)' : 'url(#fleche)'} />);
      const poignee = (x, y, k, vertical = true) => e.push(vertical
        ? <rect key={k} x={x - 1.5} y={y - Math.max(5, hA * 0.06)} width="3" height={Math.max(10, hA * 0.12)} rx="1.5" fill={ENCRE} />
        : <rect key={k} x={x - Math.max(5, hA * 0.06)} y={y - 1.5} width={Math.max(10, hA * 0.12)} height="3" rx="1.5" fill={ENCRE} />);
      const nP = type === 'accordeon' ? Math.max(3, n) : n;
      const lP = ws / nP;
      const fixes = new Set((v.vantaux_fixes || []).map(Number));
      const iPrincipal = ((COUL.includes(type) ? v.vantail_service || v.vantail_principal : v.vantail_principal || (v.sens || '').slice(-1)) || 'd') === 'g' ? Math.floor((nP - 1) / 2) : Math.ceil((nP - 1) / 2);
      for (let i = 0; i < nP; i++) {
        const x = xs + i * lP, m = 5, lv = lP;
        const g1 = x + m, d1 = x + lv - m, h1 = yA + m, b1 = yA + hA - m, cx = x + lv / 2, cy = yA + hA / 2;
        e.push(<rect key={`vt${i}`} x={g1} y={h1} width={Math.max(0, lv - 2 * m)} height={Math.max(0, hA - 2 * m)} {...verre} />);
        petitsBois(v.petits_bois, g1, h1, lv - 2 * m, hA - 2 * m, `pb${i}`);
        const principal = nP === 1 || i === iPrincipal;
        if (fixes.has(i + 1)) { if (i > 0) e.push(<line key={`mn${i}`} x1={x} y1={yA} x2={x} y2={yA + hA} stroke={ENCRE} strokeWidth="1.8" />); continue; } // vantail fixe
        if (['francaise', 'anglaise', 'oscillo'].includes(type)) {
          // 1 vantail : paumelles selon le sens ; plusieurs : paumelles sur les côtés extérieurs
          const paumD = nP === 1 ? /_d$/.test(v.sens || 'tirant_d') : i >= nP / 2;
          const xp = paumD ? d1 : g1, xo = paumD ? g1 : d1;
          trait([[xp, h1], [xo, cy], [xp, b1]], `tr${i}`, loin(versExt));
          if (type === 'oscillo' && principal) trait([[g1, b1], [cx, h1], [d1, b1]], `os${i}`); // basculement : paumelles en bas
          if (principal) poignee(paumD ? x + 3 : x + lv - 3, cy, `pg${i}`);
        } else if (type === 'soufflet' || type === 'abattant') {
          trait([[g1, b1], [cx, h1], [d1, b1]], `so${i}`);
          if (principal) poignee(cx, h1 + 2, `pg${i}`, false);
        } else if (type === 'italienne' || type === 'projection') {
          trait([[g1, h1], [cx, b1], [d1, h1]], `it${i}`, loin(true));
          if (type === 'italienne') fleche(cx, h1 + 4, cx, h1 + Math.min(26, hA * 0.25), `fi${i}`);
        } else if (type === 'pivotant' || type === 'basculant') {
          trait([[cx, h1], [g1, cy], [cx, b1], [d1, cy], [cx, h1]], `pv${i}`);
          if (type === 'pivotant') { e.push(<line key={`ax${i}`} x1={cx} y1={yA} x2={cx} y2={yA + hA} {...fin} strokeDasharray="2 3" />); }
          else { e.push(<line key={`ax${i}`} x1={x} y1={cy} x2={x + lv} y2={cy} {...fin} strokeDasharray="2 3" />); }
        } else if (type === 'guillotine') {
          e.push(<line key={`gm${i}`} x1={x} y1={cy} x2={x + lv} y2={cy} stroke={ENCRE} strokeWidth="1.8" />);
          fleche(cx, h1 + 4, cx, cy - 4, `gh${i}`); fleche(cx, b1 - 4, cx, cy + 4, `gb${i}`);
        } else if (type === 'canadienne') {
          trait([[g1, b1], [cx, h1], [d1, b1]], `ca${i}`);
          fleche(cx, b1 - 4, cx, b1 - Math.min(30, hA * 0.3), `fc${i}`);
        } else if (type === 'australienne') {
          trait([[g1, h1], [cx, cy], [d1, h1]], `au1${i}`, '5 4');
          trait([[g1, b1], [cx, cy], [d1, b1]], `au2${i}`);
          fleche(cx, b1 - 4, cx, b1 - Math.min(22, hA * 0.2), `fa${i}`);
        } else if (type === 'accordeon') {
          if (i === 0) { const dir = v.sens_coulissement === 'g' ? -1 : 1; fleche(dir > 0 ? x0 + w - 12 : x0 + 12, cy, dir > 0 ? x0 + 12 : x0 + w - 12, cy, 'facc'); }
        } else if (type === 'oscillo_coulissant') {
          const mobile = i === ((v.vantail_principal || 'd') === 'g' ? 0 : nP - 1);
          if (mobile) { trait([[g1, b1], [cx, h1], [d1, b1]], `oc${i}`); fleche(cx, cy, i === 0 ? d1 - 4 : g1 + 4, cy, `foc${i}`); }
          else { e.push(<line key={`cx${i}`} x1={cx - 6} y1={cy} x2={cx + 6} y2={cy} {...fin} />); e.push(<line key={`cy${i}`} x1={cx} y1={cy - 6} x2={cx} y2={cy + 6} {...fin} />); }
        } else if (COUL.includes(type)) {
          // Flèche = sens d'ouverture du vantail ; « les deux » : chaque vantail glisse vers le centre. Vantail de service : flèche pleine.
          const dir = v.sens_coulissement === 'g' ? -1 : v.sens_coulissement === 'd' ? 1 : (nP === 1 ? 1 : i < nP / 2 ? 1 : -1);
          const lf = Math.min(11, lv * 0.28); fleche(cx - lf * dir, cy, cx + lf * dir, cy, `fl${i}`, nP > 1 && !principal);
          if (nP > 1 && principal) poignee(i === 0 ? x + lv - 3 : x + 3, cy, `pgc${i}`);
        }
        if (i > 0 && !COUL.includes(type)) e.push(<line key={`mn${i}`} x1={x} y1={yA} x2={x} y2={yA + hA} stroke={ENCRE} strokeWidth="1.8" />);
      }
      if (type === 'galandage') e.push(<rect key="gal" x={v.sens_coulissement === 'd' ? x0 + w : x0 - 10} y={yA} width={10} height={hA} fill="#E3E9ED" stroke={ENCRE} strokeDasharray="3 2" />);
    } else if (forme !== 'oeil_de_boeuf') {
      e.push(<text key="fs" x={x0 + w / 2} y={y0 + h * 0.65} textAnchor="middle" fontSize="11" fill={ENCRE}>forme spéciale</text>);
    }
  } else if (g === 'porte') {
    const lat = (v.complements || []).some((c) => /latéral|Tierce/.test(c));
    const wp = lat ? w * 0.7 : w;
    const n = Number(v.vantaux) || 1;
    for (let i = 0; i < n; i++) {
      const x = x0 + (i * wp) / n, lw = wp / n;
      e.push(<rect key={`pt${i}`} x={x + 4} y={y0 + 4} width={lw - 8} height={h - 4} fill={v.vitrage_porte === 'Vitrée' ? '#DCEBF5' : remplissage} stroke={ENCRE} />);
      if (v.vitrage_porte === 'Semi-vitrée') e.push(<rect key={`pv${i}`} x={x + lw * 0.25} y={y0 + h * 0.12} width={lw * 0.5} height={h * 0.35} {...verre} />);
      const sensD = /_d$/.test(v.sens || 'tirant_d');
      const charnD = n === 1 ? sensD : i >= n / 2;
      e.push(<polyline key={`ptr${i}`} points={`${charnD ? x + 8 : x + lw - 8},${y0 + 8} ${charnD ? x + lw - 8 : x + 8},${y0 + h / 2} ${charnD ? x + 8 : x + lw - 8},${y0 + h - 4}`} {...fin} strokeDasharray="5 3" />);
      const poignee = n === 1 ? (sensD ? x + 12 : x + lw - 12) : (i === 0 ? x + lw - 10 : x + 10);
      e.push(<circle key={`pg${i}`} cx={poignee} cy={y0 + h * 0.55} r="3.5" fill={ENCRE} />);
    }
    if (lat) e.push(<rect key="lat" x={x0 + wp + 3} y={y0 + 4} width={w - wp - 7} height={h - 4} {...verre} />);
  } else if (g === 'garage') {
    if (['sectionnelle_plafond', 'sectionnelle_laterale'].includes(v.config_garage)) lignesH(5);
    else if (v.config_garage === 'enroulable') { lignesH(14); coffre(v.cote_moteur); }
    else if (v.config_garage === 'battante') e.push(<line key="bt" x1={x0 + w / 2} y1={y0} x2={x0 + w / 2} y2={y0 + h} stroke={ENCRE} strokeWidth="2" />);
    else lignesV(6, 'gv');
  } else if (g === 'volet_roulant' || g === 'store_vertical') {
    lignesH(g === 'store_vertical' && v.type_store_v !== 'bso' ? 1 : 12);
    coffre(v.cote_moteur);
    if (g === 'store_vertical' && v.type_store_v !== 'bso') e.push(<rect key="toile" x={x0 + 3} y={y0 + 3} width={w - 6} height={h - 6} fill="#D8DDE0" opacity=".5" />);
  } else if (g === 'volet_battant') {
    const n = Number(v.vantaux) || 2;
    for (let i = 1; i < n; i++) e.push(<line key={`vb${i}`} x1={x0 + (w * i) / n} y1={y0} x2={x0 + (w * i) / n} y2={y0 + h} stroke={ENCRE} strokeWidth="1.8" />);
    if (v.remplissage !== 'plein') lignesH(14); else lignesV(n * 4, 'pl');
  } else if (g === 'store_banne') {
    lignesV(8, 'sb');
    e.push(<line key="av" x1={x0 + w + 12} y1={y0} x2={x0 + w + 12} y2={y0 + h} stroke={ENCRE} markerEnd="url(#fleche)" />);
    e.push(<rect key="cf" x={x0} y={y0 - 8} width={w} height={8} fill="#F2B832" stroke={ENCRE} />);
  } else if (g === 'toile') {
    lignesV(6, 'tl');
    e.push(<path key="lb" d={`M${x0},${y0 + h} q${w / 12},10 ${w / 6},0 t${w / 6},0 t${w / 6},0 t${w / 6},0 t${w / 6},0 t${w / 6},0`} {...fin} />);
  } else if (g === 'store_interieur') {
    e.push(<rect key="ti" x={x0 + 3} y={y0 + 3} width={w - 6} height={h - 6} fill="#EDE6D9" stroke="none" />);
    if (v.type_store_int === 'venitien' || v.type_store_int === 'plisse') lignesH(16);
    const xc = v.cote_manoeuvre === 'g' ? x0 + 6 : x0 + w - 6;
    e.push(<line key="ch" x1={xc} y1={y0} x2={xc} y2={y0 + h * 0.6} stroke={ENCRE} strokeDasharray="2 2" />);
  } else if (g === 'moustiquaire') {
    for (let i = 1; i < 10; i++) { e.push(<line key={`mh${i}`} x1={x0} y1={y0 + (h * i) / 10} x2={x0 + w} y2={y0 + (h * i) / 10} stroke="#9AA8B2" strokeWidth=".6" />); e.push(<line key={`mv${i}`} x1={x0 + (w * i) / 10} y1={y0} x2={x0 + (w * i) / 10} y2={y0 + h} stroke="#9AA8B2" strokeWidth=".6" />); }
  } else if (g === 'pergola') {
    lignesH(10, x0, w, y0, h, 'pl');
    const np = Number(v.nb_poteaux) || (v.implantation === 'autoportee' ? 4 : 2);
    const pts = v.implantation === 'autoportee' ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 1], [1, 1]];
    pts.slice(0, Math.max(np, pts.length > np ? np : pts.length)).forEach(([a, b], i) => e.push(<rect key={`po${i}`} x={x0 + a * w - 5} y={y0 + b * h - 5} width="10" height="10" fill={ENCRE} />));
    if (v.implantation === 'adossee') e.push(<rect key="mur" x={x0} y={y0 - 8} width={w} height={6} fill="url(#hachure)" stroke={ENCRE} strokeWidth=".6" />);
  } else if (g === 'portail' || g === 'cloture') {
    const nb = Math.max(6, Math.round(w / 9));
    for (let i = 1; i < nb; i++) e.push(<line key={`b${i}`} x1={x0 + (w * i) / nb} y1={y0 + 4} x2={x0 + (w * i) / nb} y2={y0 + h - 4} {...fin} />);
    if (g === 'portail' && ['coulissant', 'autoportant', 'telescopique'].includes(v.type_portail)) e.push(<line key="fp" x1={x0 + w / 2 + (v.sens_p === 'g' ? 16 : -16)} y1={y0 + h / 2} x2={x0 + w / 2 + (v.sens_p === 'g' ? -16 : 16)} y2={y0 + h / 2} stroke={ENCRE} strokeWidth="2" markerEnd="url(#fleche)" />);
    else if (g === 'portail' && Number(v.vantaux) === 2) e.push(<line key="mp" x1={x0 + w / 2} y1={y0} x2={x0 + w / 2} y2={y0 + h} stroke={ENCRE} strokeWidth="2.4" />);
  }

  const t = (x) => (x ? String(x) : '?');
  const vueTxt = v.vue === 'exterieure' ? 'vue extérieure' : v.vue === 'interieure' ? 'vue intérieure' : g === 'pergola' || g === 'store_banne' ? 'vue de dessus' : '';
  const NOMS_SENS = { tirant_g: 'tirant gauche', tirant_d: 'tirant droit', poussant_g: 'poussant gauche', poussant_d: 'poussant droit' };
  const ouvrantFr = (g === 'menuiserie' && ['francaise', 'anglaise', 'oscillo', undefined].includes(v.type_ouverture)) || g === 'porte';
  const sensTxt = !ouvrantFr ? '' : Number(v.vantaux) > 1 ? (g === 'porte' && v.sens ? `${NOMS_SENS[v.sens] || ''}` : v.sens ? `${NOMS_SENS[v.sens]} (principal)` : v.vantail_principal ? `principal à ${v.vantail_principal === 'g' ? 'gauche' : 'droite'}` : '') : NOMS_SENS[v.sens] || '';
  const vue = [sensTxt, vueTxt].filter(Boolean).join(' · ');
  // Toile choisie : échantillon (image officielle importée) ou teinte, en fond du schéma
  const avecToile = g === 'store_banne' || g === 'toile' || (g === 'store_vertical' && v.type_store_v !== 'bso') || (g === 'pergola' && v.type_pergola === 'toile');
  const toile = avecToile && v.toile && typeof v.toile === 'object' ? v.toile : null;
  const imgToile = toile?.image ? urlImageToile(toile.image) : null;
  const idMotif = `tl-${(ligne.id || ligne.num || 'x').toString().replace(/\W/g, '')}-${taille}`;
  if (toile && (imgToile || toile.teinte_hex)) e.unshift(<rect key="fondtoile" x={x0} y={y0} width={w} height={h} fill={imgToile ? `url(#${idMotif})` : toile.teinte_hex} opacity="0.9" />);
  return (
    <svg className="schema-ouverture" viewBox={`0 0 ${taille} ${taille}`} width={taille} height={taille} role="img" aria-label={`Schéma ${f.nom} ${t(Lb)} × ${t(Hb)} mm`}>
      <defs>
        <marker id="fleche" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill={ENCRE} /></marker>
        <marker id="flecheCreuse" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M0.5,0.5 L8,4.5 L0.5,8.5 z" fill="#fff" stroke={ENCRE} strokeWidth="1" /></marker>
        {imgToile && <pattern id={idMotif} patternUnits="userSpaceOnUse" width="60" height="60"><image href={imgToile} width="60" height="60" preserveAspectRatio="xMidYMid slice" /></pattern>}
        <pattern id="hachure" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke={ENCRE} strokeWidth="1" /></pattern>
      </defs>
      {contour}
      {e}
      {cotes && Hb !== null && (
        <g fontSize="12" fill={COTE} fontWeight="600">
          <line x1={x0} y1={y0 + h + 13} x2={x0 + w} y2={y0 + h + 13} stroke={COTE} />
          <line x1={x0} y1={y0 + h + 8} x2={x0} y2={y0 + h + 18} stroke={COTE} />
          <line x1={x0 + w} y1={y0 + h + 8} x2={x0 + w} y2={y0 + h + 18} stroke={COTE} />
          <text x={x0 + w / 2} y={y0 + h + 29} textAnchor="middle">{t(Lb)}</text>
          {Hb !== null && <>
            <line x1={x0 + w + 13} y1={y0} x2={x0 + w + 13} y2={y0 + h} stroke={COTE} />
            <line x1={x0 + w + 8} y1={y0} x2={x0 + w + 18} y2={y0} stroke={COTE} />
            <line x1={x0 + w + 8} y1={y0 + h} x2={x0 + w + 18} y2={y0 + h} stroke={COTE} />
            <text x={x0 + w + 20} y={y0 + h / 2} transform={`rotate(90 ${x0 + w + 20} ${y0 + h / 2})`} textAnchor="middle">{t(Hb)}</text>
          </>}
        </g>
      )}
      {legende && vue && <text x={x0} y={taille - 4} fontSize="10" fill="#536370">{vue}</text>}
    </svg>
  );
}
