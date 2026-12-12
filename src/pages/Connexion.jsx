import { useEffect, useState } from 'react';
import { supabase, traduireErreur } from '../lib/supabase.js';
import { useAuth } from '../lib/auth.jsx';
import { MARQUE, estProfusion } from '../lib/marque.js';
import { Bouton, Champ } from '../components/ui.jsx';

export default function Connexion({ inactif }) {
  const auth = useAuth();
  const [mode, setMode] = useState('connexion');
  const [premier, setPremier] = useState(false);
  const [f, setF] = useState({ email: '', mdp: '', prenom: '', nom: '' });
  const [msg, setMsg] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => { supabase.rpc('premier_demarrage').then(({ data }) => setPremier(!!data)); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const valider = async (e) => {
    e.preventDefault();
    setEnvoi(true); setMsg(null);
    try {
      if (mode === 'connexion') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim().toLowerCase(), password: f.mdp });
        if (error) throw error;
      } else if (mode === 'creation') {
        if (f.mdp.length < 8) throw new Error('Mot de passe : 8 caractères minimum.');
        const { data, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.mdp, options: { data: { prenom: f.prenom, nom: f.nom } } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, texte: 'Compte créé. Ouvrez le lien de confirmation reçu par e-mail, puis connectez-vous.' });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        setMsg({ ok: true, texte: 'Si ce compte existe, un e-mail de réinitialisation vient d’être envoyé.' });
      }
    } catch (err) { setMsg({ ok: false, texte: traduireErreur(err) }); }
    setEnvoi(false);
  };

  return (
    <div className="connexion">
      <section className="cx-scene" aria-hidden="true">
        <div className="cx-soleil" />
        <div className="cx-fenetre">
          <img src="/visuels/baie-salon.jpg" alt="" />
          <span className="cx-meneau" />
        </div>
        <div className="cx-marque">
          <span className="cx-lms">{estProfusion ? 'ProFusion' : 'LMS'}</span>
          <span className="cx-pilotage">Pilotage</span>
          <span className="cx-trait" />
        </div>
        <p className="cx-pied">{estProfusion ? 'L’appli de gestion des adhérents ProFusion' : 'Menuiseries, fermetures et protections solaires'}</p>
      </section>
      <div className="connexion-form">
        <img src={MARQUE.logo} alt={MARQUE.appli} className="cx-logo" />
        {inactif ? (
          <>
            <h2>Compte en attente</h2>
            <p>Votre compte n’a pas encore été activé par la direction. Contactez votre responsable.</p>
            <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
            <Bouton variante="secondaire" onClick={auth.deconnexion}>Se déconnecter</Bouton>
          </>
        ) : (
          <>
            <div className="cx-titre">
              <h2>{mode === 'connexion' ? 'Bonjour' : mode === 'creation' ? 'Créer le compte Direction' : 'Mot de passe oublié'}</h2>
              <p>{mode === 'connexion' ? 'Connectez-vous pour retrouver vos dossiers, votre planning et vos messages.' : mode === 'oubli' ? 'Indiquez votre e-mail : vous recevrez un lien pour choisir un nouveau mot de passe.' : 'Ce compte pilotera l’entreprise et créera les accès de l’équipe.'}</p>
            </div>
            {premier && mode === 'connexion' && (
              <div className="bandeau bandeau-info">Première utilisation : créez d’abord le compte de la direction.
                <button className="lien" onClick={() => setMode('creation')}>Créer le compte</button></div>
            )}
            <form onSubmit={valider}>
              {mode === 'creation' && (
                <>
                  <Champ label="Prénom"><input id="cx-prenom" value={f.prenom} onChange={set('prenom')} required /></Champ>
                  <Champ label="Nom"><input id="cx-nom" value={f.nom} onChange={set('nom')} required /></Champ>
                </>
              )}
              <Champ label="E-mail"><input id="cx-email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={f.email} onChange={set('email')} required /></Champ>
              {mode !== 'oubli' && <Champ label="Mot de passe"><input id="cx-mdp" type="password" autoComplete={mode === 'creation' ? 'new-password' : 'current-password'} value={f.mdp} onChange={set('mdp')} required /></Champ>}
              {msg && <div className={`bandeau ${msg.ok ? 'bandeau-info' : 'bandeau-erreur'}`}>{msg.texte}</div>}
              <Bouton type="submit" chargement={envoi} className="btn-xl">{mode === 'connexion' ? 'Se connecter' : mode === 'creation' ? 'Créer le compte' : 'Envoyer le lien'}</Bouton>
            </form>
            <div className="cx-liens">
              {mode !== 'connexion' && <button className="lien" onClick={() => setMode('connexion')}>Retour à la connexion</button>}
              {mode === 'connexion' && <button className="lien" onClick={() => setMode('oubli')}>Mot de passe oublié ?</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function NouveauMotDePasse() {
  const auth = useAuth();
  const [mdp, setMdp] = useState('');
  const [msg, setMsg] = useState(null);
  const valider = async (e) => {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: mdp });
    if (error) return setMsg(traduireErreur(error));
    auth.finRecuperation();
  };
  return (
    <div className="plein-ecran">
      <form className="carte" onSubmit={valider} style={{ maxWidth: 400, width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <img src={MARQUE.logo} alt={MARQUE.appli} style={{ width: 200 }} />
        <h2>Choisissez un nouveau mot de passe</h2>
        <Champ label="Nouveau mot de passe" aide="8 caractères minimum"><input id="nmdp" type="password" autoComplete="new-password" minLength={8} value={mdp} onChange={(e) => setMdp(e.target.value)} required /></Champ>
        {msg && <div className="bandeau bandeau-erreur">{msg}</div>}
        <Bouton type="submit">Enregistrer</Bouton>
      </form>
    </div>
  );
}
