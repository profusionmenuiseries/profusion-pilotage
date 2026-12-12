import { Link } from 'react-router-dom';
import { FileDown, CalendarPlus, ClipboardCheck } from 'lucide-react';
import { ETAPES, ETAPE_LABEL, VISUEL_FAMILLE, etapeAffichee } from '../lib/constantes.js';

/** Photo du produit du dossier (pergola, volets, baie…), pour reconnaître un dossier d'un coup d'œil */
export function Vignette({ famille, taille = 44, className = '' }) {
  return <img className={`vignette ${className}`} src={VISUEL_FAMILLE(famille)} alt="" width={taille} height={taille} loading="lazy" style={{ width: taille, height: taille }} />;
}

/** Avancement du dossier sur les 8 étapes du parcours */
export function Progression({ etape, avecLibelle = true }) {
  const i = ETAPES.findIndex(([k]) => k === etapeAffichee(etape));
  const perdu = etape === 'perdu';
  return (
    <div className={`progression ${perdu ? 'perdu' : ''} ${i === ETAPES.length - 1 ? 'fini' : ''}`}>
      {avecLibelle && <span className="progression-libelle">{ETAPE_LABEL[etape]}</span>}
      <span className="progression-barre" aria-label={`Étape ${i + 1} sur ${ETAPES.length}`}>
        {ETAPES.map(([k], n) => <i key={k} className={!perdu && n <= i ? 'fait' : ''} />)}
      </span>
    </div>
  );
}

/** Premier écran quand il n'y a encore aucun dossier : les trois gestes qui font vivre l'appli */
export function PremiersPas({ peutDeposer = true }) {
  const pas = [
    ['/visuels/baie-salon.jpg', FileDown, 'Déposez le devis signé', 'Le PDF ProDevis crée le client, le dossier et les montants, sans rien ressaisir.', peutDeposer ? '/import-devis' : null, 'Déposer un devis'],
    ['/visuels/facade-volets.jpg', CalendarPlus, 'Programmez métrage et pose', 'Dans le planning, chaque rendez-vous est relié au dossier et apparaît sur la carte.', '/planning', 'Ouvrir le planning'],
    ['/visuels/poseur.jpg', ClipboardCheck, 'Le poseur fait son rapport', 'Photos et compte rendu depuis son téléphone : le dossier avance tout seul.', null, null],
  ];
  return (
    <section className="premiers-pas">
      <div className="pp-tete">
        <h2>Votre premier dossier en trois gestes</h2>
        <p>Tout part du devis signé. Ensuite, chaque étape se suit ici, de la commande à la fin de chantier.</p>
      </div>
      <ol className="pp-liste">
        {pas.map(([img, Icone, titre, texte, lien, action]) => (
          <li key={titre}>
            <img src={img} alt="" loading="lazy" />
            <div className="pp-corps">
              <span className="pp-icone"><Icone size={18} /></span>
              <strong>{titre}</strong>
              <p>{texte}</p>
              {lien && <Link to={lien} className="btn btn-primaire">{action}</Link>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
