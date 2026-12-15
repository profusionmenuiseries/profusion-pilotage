import { useEffect, useState } from 'react';
import { Share, PlusSquare, MoreVertical, Smartphone } from 'lucide-react';
import { Modal, Bouton } from './ui.jsx';
import { MARQUE } from '../lib/marque.js';

/**
 * Première connexion sur téléphone : propose d'installer l'appli sur l'écran d'accueil (une seule fois par appareil).
 * Android / Chrome : bouton « Installer » natif quand le navigateur le permet ; sinon, la marche à suivre.
 * iPhone / iPad (Safari) : Partager › Sur l'écran d'accueil.
 */
const CLE = 'pilotage-installer-propose';
let invite = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; });
}

const dejaInstallee = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const estMobile = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent));
const estIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent));

export default function InstallerAppli() {
  const [ouvert, setOuvert] = useState(false);
  const [natif, setNatif] = useState(false);
  useEffect(() => {
    let vu = false;
    try { vu = localStorage.getItem(CLE) === '1'; } catch { /* stockage indisponible */ }
    if (vu || dejaInstallee() || !estMobile()) return;
    const t = setTimeout(() => { setNatif(!!invite); setOuvert(true); }, 1500);
    return () => clearTimeout(t);
  }, []);
  const fermer = () => { try { localStorage.setItem(CLE, '1'); } catch { /* rien */ } setOuvert(false); };
  const installer = async () => { try { await invite?.prompt(); } catch { /* refusé */ } invite = null; fermer(); };
  if (!ouvert) return null;
  const ios = estIos();
  return (
    <Modal titre="Installez l’appli sur votre téléphone" onClose={fermer} petit>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <img src={MARQUE.icone} alt="" width={56} height={56} style={{ borderRadius: 12 }} />
        <p style={{ margin: 0 }}>Ajoutez {MARQUE.appli} à votre écran d’accueil : elle s’ouvrira d’un geste, en plein écran, comme une vraie application.</p>
      </div>
      {natif ? (
        <Bouton icone={Smartphone} onClick={installer}>Installer l’appli</Bouton>
      ) : ios ? (
        <ol className="etapes-installation">
          <li>En bas de Safari, touchez <Share size={16} style={{ verticalAlign: '-3px' }} aria-label="Partager" /> <strong>Partager</strong>.</li>
          <li>Faites défiler puis touchez <PlusSquare size={16} style={{ verticalAlign: '-3px' }} aria-hidden /> <strong>Sur l’écran d’accueil</strong>.</li>
          <li>Touchez <strong>Ajouter</strong> en haut à droite.</li>
        </ol>
      ) : (
        <ol className="etapes-installation">
          <li>Dans Chrome, touchez le menu <MoreVertical size={16} style={{ verticalAlign: '-3px' }} aria-label="Menu" /> en haut à droite.</li>
          <li>Touchez <strong>Ajouter à l’écran d’accueil</strong> (ou <strong>Installer l’application</strong>).</li>
          <li>Confirmez avec <strong>Installer</strong>.</li>
        </ol>
      )}
      {ios && <p className="discret">Sur iPhone, l’installation se fait depuis Safari (pas depuis Chrome ni depuis un lien ouvert dans un e-mail).</p>}
      <div className="actions-bas"><Bouton variante="secondaire" onClick={fermer}>Plus tard</Bouton></div>
    </Modal>
  );
}
