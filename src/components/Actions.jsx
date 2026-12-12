import { createContext, useCallback, useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from './ui.jsx';
import { TacheForm, SavForm, ClientForm, EvenementForm, ChantierForm } from './Formulaires.jsx';

const Ctx = createContext({ ouvrir: () => {} });

export function ActionsProvider({ children }) {
  const [ouvert, setOuvert] = useState(null);
  const nav = useNavigate();
  const ouvrir = useCallback((type, defauts = {}) => setOuvert({ type, defauts }), []);
  const fermer = () => setOuvert(null);
  return (
    <Ctx.Provider value={{ ouvrir }}>
      {children}
      {ouvert?.type === 'tache' && <Modal titre="Nouvelle tâche" onClose={fermer}><TacheForm defauts={ouvert.defauts} onFini={fermer} /></Modal>}
      {ouvert?.type === 'probleme' && (
        <Modal titre="Signaler un problème chantier" onClose={fermer}>
          <TacheForm defauts={{ categorie: 'probleme_chantier', priorite: 'haute', titre: 'Problème chantier : ', ...ouvert.defauts }} onFini={fermer} />
        </Modal>
      )}
      {ouvert?.type === 'sav' && <Modal titre="Déclarer un SAV" onClose={fermer}><SavForm defauts={ouvert.defauts} onFini={(id) => { fermer(); if (id) nav(`/sav/${id}`); }} /></Modal>}
      {ouvert?.type === 'dossier' && <Modal titre="Nouveau dossier" onClose={fermer} large><ChantierForm clientId={ouvert.defauts?.client_id} onFini={(id) => { fermer(); if (id) nav(`/chantiers/${id}`); }} /></Modal>}
      {ouvert?.type === 'client' && <Modal titre="Nouveau client" onClose={fermer}><ClientForm onFini={(id) => { fermer(); if (id) nav(`/clients/${id}`); }} /></Modal>}
      {ouvert?.type === 'evenement' && <Modal titre="Planifier" onClose={fermer}><EvenementForm defauts={ouvert.defauts} onFini={fermer} /></Modal>}
    </Ctx.Provider>
  );
}
export const useActions = () => useContext(Ctx);
