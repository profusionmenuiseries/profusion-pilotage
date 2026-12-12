import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Undo2, MoveUpRight, Type, Pencil, Ruler } from 'lucide-react';
import { Bouton } from '../ui.jsx';

/**
 * Dessin à main levée, ou annotation d'une photo (fond) :
 * crayon, flèche, cote (trait avec traits de fin + valeur), texte, gomme, annuler.
 */
export function Croquis({ fond = null, onValider, onFermer }) {
  const ref = useRef();
  const image = useRef(null);
  const actions = useRef([]);
  const encours = useRef(null);
  const [outil, setOutil] = useState('crayon');
  const [couleur, setCouleur] = useState('#B4432E');
  const [texte, setTexte] = useState('');
  const [nb, setNb] = useState(0);

  const dessiner = useCallback(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(2, 2);
    const W = c.width / 2, H = c.height / 2;
    if (image.current) {
      const im = image.current; const k = Math.min(W / im.width, H / im.height);
      ctx.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
    } else {
      ctx.strokeStyle = '#E3E9ED'; ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }
    const fleche = (x1, y1, x2, y2) => {
      const a = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x2 - 12 * Math.cos(a - 0.4), y2 - 12 * Math.sin(a - 0.4)); ctx.lineTo(x2 - 12 * Math.cos(a + 0.4), y2 - 12 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
    };
    for (const a of [...actions.current, encours.current].filter(Boolean)) {
      ctx.strokeStyle = a.c; ctx.fillStyle = a.c; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = a.t === 'gomme' ? 18 : 2.6;
      if (a.t === 'crayon' || a.t === 'gomme') { ctx.beginPath(); a.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
      else if (a.t === 'fleche' && a.p.length > 1) fleche(...a.p[0], ...a.p[a.p.length - 1]);
      else if (a.t === 'cote' && a.p.length > 1) {
        const [x1, y1] = a.p[0], [x2, y2] = a.p[a.p.length - 1];
        const ang = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(ang) * 7, ny = Math.cos(ang) * 7;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.moveTo(x1 - nx, y1 - ny); ctx.lineTo(x1 + nx, y1 + ny); ctx.moveTo(x2 - nx, y2 - ny); ctx.lineTo(x2 + nx, y2 + ny); ctx.stroke();
        if (a.texte) { ctx.font = '600 15px Archivo, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 8; ctx.strokeText(a.texte, mx, my); ctx.fillText(a.texte, mx, my); }
      } else if (a.t === 'texte') { ctx.font = '600 16px Archivo, sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.strokeText(a.texte, ...a.p[0]); ctx.fillText(a.texte, ...a.p[0]); }
    }
  }, []);

  useEffect(() => {
    const c = ref.current; const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2;
    if (fond) { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { image.current = im; dessiner(); }; im.src = fond; }
    dessiner();
  }, [fond, dessiner]);

  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e) => {
    if (outil === 'texte') { if (texte.trim()) { actions.current.push({ t: 'texte', c: couleur, p: [pos(e)], texte: texte.trim() }); setNb((n) => n + 1); dessiner(); } return; }
    encours.current = { t: outil, c: outil === 'gomme' ? '#fff' : couleur, p: [pos(e)], texte: outil === 'cote' ? texte.trim() : '' };
    ref.current.setPointerCapture(e.pointerId);
  };
  const move = (e) => { if (!encours.current) return; encours.current.p.push(pos(e)); dessiner(); };
  const up = () => { if (encours.current) { actions.current.push(encours.current); encours.current = null; setNb((n) => n + 1); dessiner(); } };
  const annuler = () => { actions.current.pop(); setNb((n) => n + 1); dessiner(); };
  const valider = () => ref.current.toBlob((b) => onValider(new File([b], `${fond ? 'annotation' : 'croquis'}-${Date.now()}.png`, { type: 'image/png' })), 'image/png');
  const outils = [['crayon', Pencil, 'Crayon'], ['fleche', MoveUpRight, 'Flèche'], ['cote', Ruler, 'Cote'], ['texte', Type, 'Texte'], ['gomme', Eraser, 'Gomme']];

  return (
    <div className="croquis">
      <div className="croquis-outils">
        {outils.map(([k, I, nom]) => <button key={k} type="button" className={outil === k ? 'choisi' : ''} onClick={() => setOutil(k)} aria-label={nom} title={nom}><I size={18} /></button>)}
        <span className="croquis-sep" />
        {[['#B4432E', 'Rouge'], ['#0F2A3D', 'Noir'], ['#2A5F8F', 'Bleu'], ['#F2B832', 'Jaune']].map(([c, nom]) => <button key={c} type="button" className={couleur === c ? 'choisi' : ''} style={{ '--c': c }} onClick={() => setCouleur(c)} aria-label={`Couleur ${nom}`}><i /></button>)}
        <button type="button" onClick={annuler} aria-label="Annuler le dernier ajout" title="Annuler"><Undo2 size={18} /></button>
        {(outil === 'texte' || outil === 'cote') && <input className="croquis-texte" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={outil === 'cote' ? 'Valeur de la cote, ex. 1250' : 'Texte, puis touchez le dessin'} aria-label="Texte" />}
      </div>
      <canvas ref={ref} className="croquis-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} data-nb={nb} />
      <div className="actions-bas"><Bouton variante="secondaire" onClick={onFermer}>Annuler</Bouton><Bouton icone={Check} onClick={valider}>{fond ? 'Enregistrer la photo annotée' : 'Enregistrer le croquis'}</Bouton></div>
    </div>
  );
}
