import { supabase, q } from './supabase.js';

export const pushDisponible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const versUint8 = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

export async function etatPush() {
  if (!pushDisponible()) return 'indisponible';
  if (Notification.permission === 'denied') return 'refuse';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'actif' : 'inactif';
}

export async function activerPush(userId) {
  if (!pushDisponible()) throw new Error('Votre navigateur ne gère pas les notifications. Sur iPhone, ajoutez d’abord l’application à l’écran d’accueil.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications refusées. Autorisez-les dans les réglages du navigateur.');
  const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const cle = await q(supabase.rpc('cle_push_publique'));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versUint8(cle) });
  const j = sub.toJSON();
  await supabase.from('push_abonnements').delete().eq('endpoint', j.endpoint);
  await q(supabase.from('push_abonnements').insert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, appareil: navigator.userAgent.slice(0, 120) }));
}

export async function desactiverPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await supabase.from('push_abonnements').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
}
