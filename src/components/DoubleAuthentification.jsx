import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, LogOut } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { erreurReseau, relireProfil } from '../lib/horsLigne.js';
import { Bouton } from './ui.jsx';

/**
 * Double authentification obligatoire (dirigeants, accès aux chiffres, opérateurs ProFusion).
 * L'écran n'est qu'un confort : la base refuse toute donnée tant que le 2e facteur n'est pas validé.
 */
export function GardeDoubleAuth({ children }) {
  const [etat, setEtat] = useState('verif'); // verif | ok | valider | activer | erreur
  const [facteur, setFacteur] = useState(null);
  const [qr, setQr] = useState(null);
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const enCours = useRef(false);
  const etatRef = useRef(etat);
  etatRef.current = etat;

  const verifier = async () => {
    if (enCours.current) return; enCours.current = true;
    try { await verifierInterne(); } finally { enCours.current = false; }
  };
  const verifierInterne = async () => {
    setMsg('');
    const { data: e, error } = await supabase.rpc('etat_mfa');
    // Sans réseau, compte terrain ouvert depuis la copie de l'appareil (jamais un compte à privilèges) : rien à protéger côté base
    if (error && erreurReseau(error)) {
      const { data: s } = await supabase.auth.getSession();
      if (s?.session && relireProfil(s.session.user.id)) { setEtat('ok'); return; }
    }
    if (error) { setEtat('erreur'); setMsg('Impossible de vérifier la sécurité du compte. Réessayez dans un instant.'); return; }
    if (!e?.requis || e?.valide) { setEtat('ok'); return; }
    const { data: f } = await supabase.auth.mfa.listFactors();
    const actif = (f?.totp || []).find((x) => x.status === 'verified');
    if (actif) { setFacteur(actif); setEtat('valider'); return; }
    // Aucun facteur validé : on nettoie les tentatives inachevées puis on en crée un nouveau
    for (const x of f?.all || []) if (x.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: x.id }).catch(() => null);
    const { data: n, error: en } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `ProFusion Pilotage ${new Date().toISOString().slice(0, 10)}` });
    if (en) { setEtat('erreur'); setMsg(en.message); return; }
    setFacteur(n); setQr(n.totp?.qr_code || null); setSecret(n.totp?.secret || ''); setEtat('activer');
  };
  useEffect(() => { verifier(); }, []);
  // Droits modifiés pendant la session (ex. compte passé dirigeant) ou serveur qui exige le 2e facteur : on revérifie
  useEffect(() => {
    // Seulement quand l'accès est ouvert : pendant l'activation, on ne régénère pas le QR code
    const re = () => { if (etatRef.current === 'ok') verifier(); };
    window.addEventListener('profusion:mfa', re);
    window.addEventListener('focus', re);
    return () => { window.removeEventListener('profusion:mfa', re); window.removeEventListener('focus', re); };
  }, []);

  const valider = async (e) => {
    e.preventDefault();
    const c = code.replace(/\D/g, '');
    if (c.length !== 6) return setMsg('Le code fait 6 chiffres.');
    setEnvoi(true); setMsg('');
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur.id, code: c });
    setEnvoi(false);
    if (error) { setCode(''); return setMsg('Code incorrect ou expiré. Prenez le code affiché maintenant dans l’application.'); }
    // Session passée en « aal2 » : on recharge pour que tout l'espace se charge avec les nouveaux droits
    window.location.reload();
  };

  if (etat === 'ok') return children;
  const cadre = (contenu) => (
    <div className="plein-ecran" style={{ display: 'grid', placeItems: 'center', padding: 16 }}>
      <div className="carte" style={{ maxWidth: 440, width: '100%', padding: 24 }}>
        <h2 style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 0 }}><ShieldCheck size={22} /> Double authentification</h2>
        {contenu}
        {msg && <p className="retard" role="alert">{msg}</p>}
        <p style={{ marginBottom: 0 }}><Bouton variante="fantome" taille="petit" icone={LogOut} onClick={() => supabase.auth.signOut()}>Se déconnecter</Bouton></p>
      </div>
    </div>
  );
  const champCode = (
    <form onSubmit={valider} className="pile">
      <label className="champ"><span className="champ-label">Code à 6 chiffres</span>
        <input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }} />
      </label>
      <Bouton type="submit" chargement={envoi}>Valider</Bouton>
    </form>
  );
  if (etat === 'verif') return cadre(<p className="discret">Vérification de la sécurité du compte…</p>);
  if (etat === 'erreur') return cadre(<Bouton onClick={verifier}>Réessayer</Bouton>);
  if (etat === 'valider') return cadre(<>
    <p>Ouvrez votre application d’authentification (Google Authenticator, Microsoft Authenticator…) et saisissez le code affiché.</p>
    {champCode}
    <p className="discret">Téléphone perdu ? Un autre dirigeant de votre société, ou l’équipe ProFusion, peut réinitialiser votre double authentification.</p>
  </>);
  return cadre(<>
    <p>Votre compte donne accès aux données et aux chiffres de l’entreprise : la double authentification est obligatoire.</p>
    <ol style={{ paddingLeft: 18 }}>
      <li>Installez une application d’authentification sur votre téléphone (Google Authenticator, Microsoft Authenticator…).</li>
      <li>Scannez ce QR code avec l’application.</li>
      <li>Saisissez le code à 6 chiffres qu’elle affiche.</li>
    </ol>
    {qr && <img src={qr} alt="QR code à scanner avec l’application d’authentification" width={200} height={200} style={{ display: 'block', margin: '8px auto', background: '#fff', padding: 8, borderRadius: 8 }} />}
    {secret && <p className="discret" style={{ wordBreak: 'break-all' }}>Impossible de scanner ? Saisissez cette clé dans l’application : <code>{secret}</code></p>}
    {champCode}
  </>);
}
