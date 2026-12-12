/**
 * Glisser-déposer partout : un fichier lâché sur un cadre qui contient un bouton « choisir un fichier »
 * est envoyé à ce bouton, comme si on l'avait choisi. Évite d'ouvrir l'explorateur à chaque fois.
 * Les zones qui gèrent elles-mêmes le dépôt (preventDefault dans leur onDrop) sont laissées tranquilles.
 */
const accepte = (input, f) => {
  const a = (input.accept || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!a.length) return true;
  const nom = f.name.toLowerCase(); const type = (f.type || '').toLowerCase();
  return a.some((x) => (x.startsWith('.') ? nom.endsWith(x) : x.endsWith('/*') ? type.startsWith(x.slice(0, -1)) : type === x));
};

function cible(el, fichiers) {
  for (let n = el instanceof Element ? el : el?.parentElement, i = 0; n && n !== document.body && i < 12; n = n.parentElement, i++) {
    const inputs = [...n.querySelectorAll('input[type=file]')].filter((x) => !x.disabled);
    if (!inputs.length) { if (n.matches('.modal, .carte')) return null; continue; }
    // Le bouton dont le format correspond aux fichiers ; les boutons « photo » (capture) en dernier
    const tri = inputs.sort((a, b) => Number(a.hasAttribute('capture')) - Number(b.hasAttribute('capture')));
    const ok = fichiers ? tri.find((x) => [...fichiers].every((f) => accepte(x, f))) : tri[0];
    if (ok) return { input: ok, zone: n };
    if (n.matches('.modal, .carte, main')) return null;
  }
  return null;
}

let zone = null;
const marquer = (z) => { if (zone && zone !== z) zone.classList.remove('depot-survol'); zone = z; if (z) z.classList.add('depot-survol'); };
const avecFichiers = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
// Pièce jointe glissée depuis un webmail (Gmail, Outlook web…) : le navigateur ne transmet qu'un lien, pas le fichier
export const lienMail = (e) => { const t = [...(e.dataTransfer?.types || [])]; return !t.includes('Files') && (t.includes('DownloadURL') || t.includes('downloadurl') || t.includes('text/uri-list')); };
function avertir(texte) {
  const b = document.createElement('div');
  b.setAttribute('role', 'alert');
  b.style.cssText = 'position:fixed;z-index:99999;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,92vw);background:#1F2226;color:#fff;padding:14px 18px;border-radius:12px;border-top:4px solid #F2B832;font:14px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)';
  b.innerHTML = texte;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 12000);
  b.addEventListener('click', () => b.remove());
}
/** Fichier d'une pièce jointe glissée depuis un webmail (lien seulement). null + mode d'emploi si la messagerie bloque. */
export async function fichierDepuisLien(dataTransfer) {
  const d = dataTransfer.getData('DownloadURL') || '';
  const m = d.match(/^([^:]+):([^:]+):(.+)$/);
  const url = m ? m[3] : (dataTransfer.getData('text/uri-list') || '').split('\n').find((x) => /^https?:/.test(x));
  const nom = m ? m[2] : (url ? decodeURIComponent(url.split('?')[0].split('/').pop() || 'piece-jointe.pdf') : 'piece-jointe.pdf');
  if (url) {
    try {
      const r = await fetch(url, { credentials: 'include' });
      if (r.ok) {
        const blob = await r.blob();
        if (blob.size && !/text\/html/i.test(blob.type)) return new File([blob], /\.[a-z0-9]{2,4}$/i.test(nom) ? nom : `${nom}.pdf`, { type: blob.type || (m ? m[1] : 'application/pdf') });
      }
    } catch { /* bloqué par la messagerie */ }
  }
  avertir("<b>Votre messagerie ne laisse pas passer la pièce jointe directement.</b><br>Dans le mail, cliquez sur l’icône <b>Télécharger</b> de la pièce jointe, puis glissez le fichier depuis la <b>bulle des téléchargements</b> du navigateur (en haut à droite) jusqu’ici.");
  return null;
}
async function depuisLien(e, c) {
  const f = await fichierDepuisLien(e.dataTransfer);
  if (f && accepte(c.input, f)) { const dt = new DataTransfer(); dt.items.add(f); c.input.files = dt.files; c.input.dispatchEvent(new Event('change', { bubbles: true })); }
}

export function activerGlisserDeposer() {
  document.addEventListener('dragover', (e) => {
    if (e.defaultPrevented || !(avecFichiers(e) || lienMail(e))) return;
    const c = cible(e.target, null);
    marquer(c?.zone || null);
    if (c) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) marquer(null); });
  document.addEventListener('drop', (e) => {
    marquer(null);
    if (e.defaultPrevented) return;
    if (!e.dataTransfer?.files?.length && lienMail(e)) {
      const c = cible(e.target, null);
      if (c) { e.preventDefault(); depuisLien(e, c); }
      return;
    }
    if (!e.dataTransfer?.files?.length) return;
    const c = cible(e.target, e.dataTransfer.files);
    if (!c) return;
    e.preventDefault();
    const dt = new DataTransfer();
    [...e.dataTransfer.files].slice(0, c.input.multiple ? 50 : 1).forEach((f) => dt.items.add(f));
    c.input.files = dt.files;
    c.input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // Un fichier lâché à côté d'une zone ne doit pas ouvrir le PDF dans l'onglet et faire perdre la saisie
  window.addEventListener('dragover', (e) => { if (avecFichiers(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (avecFichiers(e)) e.preventDefault(); });
}
