import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X, AlertTriangle, CheckCircle2, Loader2, Camera, Images, Undo2, Eye, EyeOff } from 'lucide-react';

/* ---------- Notifications éphémères (toasts) ---------- */
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, message, type, cree: Date.now() }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), type === 'erreur' ? 6000 : type === 'ok' ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.type === 'erreur' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            <span>{t.message}</span>
            {/* Flèche retour : annule l'action qui vient d'être faite (si elle date de ce message) */}
            {t.type === 'ok' && <button type="button" className="toast-annuler" onClick={() => { setItems((x) => x.filter((i) => i.id !== t.id)); window.dispatchEvent(new CustomEvent('lms:annuler', { detail: { depuis: t.cree - 20000 } })); }}><Undo2 size={15} /> Annuler</button>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/* ---------- Confirmation intégrée ---------- */
const ConfirmCtx = createContext(async () => false);
export function ConfirmProvider({ children }) {
  const [etat, setEtat] = useState(null);
  const confirmer = useCallback((message, { titre = 'Confirmer', libelle = 'Confirmer', danger = false } = {}) =>
    new Promise((resolve) => setEtat({ message, titre, libelle, danger, resolve })), []);
  const fermer = (v) => { etat?.resolve(v); setEtat(null); };
  return (
    <ConfirmCtx.Provider value={confirmer}>
      {children}
      {etat && (
        <Modal titre={etat.titre} onClose={() => fermer(false)} petit>
          <p className="confirm-texte">{etat.message}</p>
          <div className="actions-bas">
            <Bouton variante="secondaire" onClick={() => fermer(false)}>Annuler</Bouton>
            <Bouton variante={etat.danger ? 'danger' : 'primaire'} onClick={() => fermer(true)} autoFocus>{etat.libelle}</Bouton>
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

/* ---------- Éléments ---------- */
export function Bouton({ variante = 'primaire', taille, icone: Icone, chargement, children, className = '', ...p }) {
  return (
    <button className={`btn btn-${variante} ${taille ? 'btn-' + taille : ''} ${className}`} disabled={chargement || p.disabled} {...p}>
      {chargement ? <Loader2 size={16} className="spin" /> : Icone ? <Icone size={taille === 'xl' ? 22 : 16} /> : null}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Badge({ ton = 'neutre', children, title }) {
  return <span className={`badge badge-${ton}`} title={title}>{children}</span>;
}

export function Modal({ titre, onClose, children, large, petit }) {
  useEffect(() => {
    const f = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', f);
    document.body.classList.add('modal-ouverte');
    return () => { window.removeEventListener('keydown', f); document.body.classList.remove('modal-ouverte'); };
  }, [onClose]);
  // Fermeture en cliquant à côté : jamais sur la barre de défilement (qui appartient au fond), jamais si l'appui a commencé
  // dans la fenêtre (sélection de texte qui déborde), et jamais quand une saisie est en cours (on ne perd pas les produits saisis).
  const appuiSurFond = useRef(false);
  const saisie = useRef(false);
  const surBarreDefilement = (e) => e.clientX >= e.currentTarget.getBoundingClientRect().left + e.currentTarget.clientWidth;
  return (
    <div className="modal-fond"
      onMouseDown={(e) => { appuiSurFond.current = e.target === e.currentTarget && !surBarreDefilement(e); }}
      onMouseUp={(e) => { const ok = appuiSurFond.current && e.target === e.currentTarget && !surBarreDefilement(e); appuiSurFond.current = false; if (ok && !saisie.current) onClose?.(); }}>
      <div className={`modal ${large ? 'modal-large' : ''} ${petit ? 'modal-petit' : ''}`} role="dialog" aria-modal="true" aria-label={titre}
        onInput={() => { saisie.current = true; }} onChange={() => { saisie.current = true; }}>
        <header className="modal-tete">
          <h2>{titre}</h2>
          <button className="icone-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button>
        </header>
        <div className="modal-corps">{children}</div>
      </div>
    </div>
  );
}

export function Champ({ label, aide, erreur, children, large }) {
  return (
    <label className={`champ ${large ? 'champ-large' : ''}`}>
      <span className="champ-label">{label}</span>
      {children}
      {aide && <span className="champ-aide">{aide}</span>}
      {erreur && <span className="champ-erreur">{erreur}</span>}
    </label>
  );
}

export function Chargement({ texte = 'Chargement…' }) {
  return <div className="etat-chargement"><Loader2 className="spin" size={20} /> {texte}</div>;
}
export function Erreur({ message, onReessayer }) {
  if (!message) return null;
  return (
    <div className="bandeau bandeau-erreur">
      <AlertTriangle size={18} /> <span>{message}</span>
      {onReessayer && <button className="lien" onClick={onReessayer}>Réessayer</button>}
    </div>
  );
}
export function Vide({ icone: Icone, titre, texte, action }) {
  return (
    <div className="vide">
      {Icone && <Icone size={28} />}
      <strong>{titre}</strong>
      {texte && <p>{texte}</p>}
      {action}
    </div>
  );
}

export function Onglets({ valeur, onChange, options }) {
  return (
    <div className="onglets" role="tablist">
      {options.map(([k, l, nb]) => (
        <button key={k} role="tab" aria-selected={valeur === k} className={valeur === k ? 'actif' : ''} onClick={() => onChange(k)}>
          {l}{nb !== undefined && <span className="onglet-nb">{nb}</span>}
        </button>
      ))}
    </div>
  );
}

/** Photo d'en-tête selon la rubrique (visuels du réseau) */
const VISUELS = [
  ['/taches', 'poseur', 'Organisation'], ['/planning', 'facade-volets', 'Organisation'], ['/sav', 'porte-entree', 'Qualité'],
  ['/pointage', 'poseur', 'Équipes'], ['/clients', 'baie-salon', 'Relation client'], ['/chantiers', 'facade-volets', 'Chantiers'],
  ['/rentabilite', 'pergola', 'Finances'], ['/tresorerie', 'store-banne', 'Finances'], ['/commandes', 'volets-battants', 'Achats'],
  ['/fournisseurs', 'pergola', 'Achats'], ['/rapports', 'store-banne', 'Pilotage'], ['/objectifs', 'baie-salon', 'Pilotage'],
  ['/parametres', 'facade-volets', 'Réglages'], ['/demandes', 'baie-salon', 'Commercial'], ['/suivi', 'facade-volets', 'Suivi'], ['/import-devis', 'facade-volets', 'Commercial'], ['/comptes-rendus', 'poseur', 'Terrain'], ['/notifications', 'volets-battants', 'Suivi'], ['/', 'baie-salon', 'Pilotage'],
];

export function EnTete({ titre, sousTitre, children, image, rubrique, compact }) {
  const loc = useLocation();
  const v = VISUELS.find(([p]) => (p === '/' ? loc.pathname === '/' : loc.pathname.startsWith(p)));
  // Les photos sont réservées à l'accueil et aux dossiers : les autres pages ont un en-tête sobre
  const img = image || null;
  if (!img || compact) {
    return (
      <div className="page-tete">
        <div>
          <h1>{titre}</h1>
          {sousTitre && <p className="sous-titre">{sousTitre}</p>}
        </div>
        {children && <div className="page-actions">{children}</div>}
      </div>
    );
  }
  return (
    <section className="hero">
      <img src={img} alt="" className="hero-img" />
      <div className="hero-voile" aria-hidden="true" />
      <div className="hero-contenu">
        <div className="hero-texte">
          <h1>{titre}</h1>
          {sousTitre && <p>{sousTitre}</p>}
        </div>
        {children && <div className="hero-actions">{children}</div>}
      </div>
    </section>
  );
}

export function SelectUtilisateur({ equipe, value, onChange, vide = '— Non attribué —', filtre, id }) {
  return (
    <select id={id} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{vide}</option>
      {equipe.filter((u) => u.actif && (!filtre || filtre(u))).map((u) => (
        <option key={u.id} value={u.id}>{`${u.prenom} ${u.nom}`.trim() || u.email}</option>
      ))}
    </select>
  );
}

export function Avatar({ p, taille = 28 }) {
  if (!p) return null;
  const ini = ((p.prenom?.[0] || '') + (p.nom?.[0] || '')).toUpperCase() || (p.email?.[0] || '?').toUpperCase();
  return <span className="avatar" style={{ width: taille, height: taille, fontSize: taille * 0.4, background: p.couleur || '#F2B705' }} title={`${p.prenom} ${p.nom}`}>{ini}</span>;
}

/** Ajout de photos sur téléphone : deux boutons, l'appareil photo OU la galerie (photos déjà prises) */
export function BoutonsPhotos({ onFichiers, video = false, libelle = 'Prendre une photo', nombre = 0, grand = false, disabled = false }) {
  const accept = video ? 'image/*,video/*' : 'image/*';
  const prendre = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFichiers(f); };
  const cls = `btn btn-secondaire ${disabled ? 'desactive' : ''}`;
  const style = grand ? { justifyContent: 'center', padding: 14, flex: 1 } : undefined;
  return (
    <span className="boutons-photos">
      <label className={cls} style={style}><Camera size={18} /> {libelle}{nombre ? ` (${nombre})` : ''}
        <input type="file" accept={accept} capture="environment" hidden disabled={disabled} onChange={prendre} />
      </label>
      <label className={cls} style={style}><Images size={18} /> Galerie
        <input type="file" accept={accept} multiple hidden disabled={disabled} onChange={prendre} />
      </label>
    </span>
  );
}


/** Champ mot de passe (ou clé) avec un bouton « œil » pour afficher ou masquer ce qui a été tapé */
export function MotDePasse({ className = '', ...props }) {
  const [voir, setVoir] = useState(false);
  return (
    <span className="mdp-champ">
      <input {...props} type={voir ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={className} />
      <button type="button" className="mdp-oeil" onClick={() => setVoir((v) => !v)} aria-label={voir ? 'Masquer' : 'Afficher ce qui a été tapé'} aria-pressed={voir} title={voir ? 'Masquer' : 'Afficher'}>
        {voir ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </span>
  );
}
