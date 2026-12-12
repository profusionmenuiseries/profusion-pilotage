/**
 * Photos prises sans réseau : gardées sur l'appareil (IndexedDB) puis envoyées au retour de la connexion.
 */
const BASE = 'lms-photos', TABLE = 'attente';

function ouvrir() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE, { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}
async function table(mode, action) {
  const db = await ouvrir();
  return new Promise((ok, ko) => {
    const t = db.transaction(TABLE, mode);
    const r = action(t.objectStore(TABLE));
    t.oncomplete = () => { ok(r?.result); db.close(); };
    t.onerror = () => { ko(t.error); db.close(); };
  });
}

export async function mettreEnAttente(fichier, meta = {}) {
  const id = `ph-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await table('readwrite', (s) => s.put({ id, fichier, nom: fichier.name || 'photo.jpg', type: fichier.type || 'image/jpeg', meta, cree: Date.now() }));
  return id;
}
export const lirePhoto = (id) => table('readonly', (s) => s.get(id));
export const retirerPhoto = (id) => table('readwrite', (s) => s.delete(id));

/** URL locale d'une photo en attente (à libérer avec URL.revokeObjectURL) */
export async function urlPhotoLocale(id) {
  const e = await lirePhoto(id).catch(() => null);
  if (!e) return null;
  const blob = e.fichier instanceof Blob ? e.fichier : new Blob([e.fichier], { type: e.type });
  return URL.createObjectURL(blob);
}
/** Fichier prêt à l'envoi */
export async function fichierEnAttente(id) {
  const e = await lirePhoto(id);
  if (!e) return null;
  return e.fichier instanceof File ? e.fichier : new File([e.fichier], e.nom, { type: e.type });
}
