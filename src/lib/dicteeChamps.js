// Dictée vocale sur toutes les zones de texte : un petit micro en bas à droite de chaque <textarea>.
// Le texte dicté s'ajoute à la suite ; « point », « virgule », « à la ligne » sont convertis.
const Reco = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const setter = typeof window !== 'undefined' ? Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set : null;
const MIC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>';
const STOP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>';

export function ponctuer(t) {
  let s = ` ${t} `
    .replace(/\s+point d'interrogation\s+/gi, ' ? ').replace(/\s+point d'exclamation\s+/gi, ' ! ')
    .replace(/\s+(?:à la ligne|nouvelle ligne)\s+/gi, '\n').replace(/\s+virgule\s+/gi, ', ').replace(/\s+point\s+/gi, '. ')
    .trim();
  return s.replace(/(^|[.!?]\s+|\n)([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
}
const ecrire = (ta, v) => { setter.call(ta, v); ta.dispatchEvent(new Event('input', { bubbles: true })); };

let enCours = null;
function basculer(ta, btn) {
  if (enCours) { const r = enCours; enCours = null; r.stop(); if (r._ta === ta) return; }
  const r = new Reco();
  r.lang = 'fr-FR'; r.continuous = true; r.interimResults = false; r._ta = ta;
  const base = ta.value || '';
  let acquis = '';
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) acquis += e.results[i][0].transcript;
    const sep = base && !/\s$/.test(base) ? ' ' : '';
    ecrire(ta, base + (acquis.trim() ? sep + ponctuer(acquis.trim()) : ''));
  };
  const fin = () => { btn.classList.remove('ecoute'); btn.innerHTML = MIC; btn.title = 'Dicter au micro'; if (enCours === r) enCours = null; };
  r.onend = fin; r.onerror = fin;
  try { r.start(); } catch { return; }
  enCours = r; btn.classList.add('ecoute'); btn.innerHTML = STOP; btn.title = 'Arrêter la dictée';
}

function equiper(ta) {
  if (ta.dataset.dictee || ta.dataset.sansDictee !== undefined || ta.disabled || ta.readOnly) return;
  ta.dataset.dictee = '1';
  const parent = ta.parentElement;
  if (!parent) return;
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'dictee-flottant'; btn.innerHTML = MIC; btn.title = 'Dicter au micro'; btn.setAttribute('aria-label', 'Dicter au micro');
  btn.addEventListener('click', (e) => { e.preventDefault(); basculer(ta, btn); ta.focus(); });
  ta.classList.add('avec-dictee');
  ta.insertAdjacentElement('afterend', btn);
  // Place le micro sur le coin bas-droit de la zone de texte
  const placer = () => { btn.style.top = `${ta.offsetTop + ta.offsetHeight - 34}px`; btn.style.left = `${ta.offsetLeft + ta.offsetWidth - 34}px`; };
  placer();
  if ('ResizeObserver' in window) new ResizeObserver(placer).observe(ta);
}

export function activerDictee() {
  if (!Reco || !setter) return;
  const tout = () => document.querySelectorAll('textarea').forEach(equiper);
  tout();
  new MutationObserver(tout).observe(document.body, { childList: true, subtree: true });
}
