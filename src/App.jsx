import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth.jsx';
import { ToastProvider, ConfirmProvider, Chargement } from './components/ui.jsx';
import { ActionsProvider } from './components/Actions.jsx';
import Layout from './components/Layout.jsx';
import Connexion, { NouveauMotDePasse } from './pages/Connexion.jsx';
import { GardeDoubleAuth } from './components/DoubleAuthentification.jsx';
import TableauDeBord from './pages/TableauDeBord.jsx';
import Accueil from './pages/Accueil.jsx';
import Carte from './pages/Carte.jsx';
import MaJournee from './pages/MaJournee.jsx';
import Metre from './pages/Metre.jsx';
import Taches from './pages/Taches.jsx';
import Planning from './pages/Planning.jsx';
import { SavListe, SavDetail } from './pages/Sav.jsx';
import Pointage from './pages/Pointage.jsx';
import { ClientsListe, ClientDetail } from './pages/Clients.jsx';
import { ChantiersListe, ChantierDetail } from './pages/Chantiers.jsx';
import Rentabilite from './pages/Rentabilite.jsx';
import Objectifs from './pages/Objectifs.jsx';
import Parametres from './pages/Parametres.jsx';
import Notifications from './pages/Notifications.jsx';
import { CommandesPage, FournisseursPage } from './pages/Achats.jsx';
import Tresorerie from './pages/Tresorerie.jsx';
import Anomalies from './pages/Anomalies.jsx';
import PointLundi from './pages/PointLundi.jsx';
import Rapports from './pages/Rapports.jsx';
import { EspaceClient, DemandePublique, RendezVousPublic } from './pages/Public.jsx';
import Demandes from './pages/Demandes.jsx';
import ComptesRendus from './pages/ComptesRendus.jsx';
import ImportDevis from './pages/ImportDevis.jsx';
import Messagerie from './pages/Messagerie.jsx';
import Chat from './pages/Chat.jsx';
import Stock from './pages/Stock.jsx';
import Suivi from './pages/Suivi.jsx';
import Resultat from './pages/Resultat.jsx';
import Console from './pages/Console.jsx';
import { estProfusion } from './lib/marque.js';

function Routage() {
  const a = useAuth();
  if (a.chargement) return <div className="plein-ecran"><Chargement /></div>;
  if (!a.session) return <Connexion />;
  if (a.recuperation) return <NouveauMotDePasse />;
  // Instance ProFusion : double authentification obligatoire pour les comptes à privilèges (vérifiée aussi par la base)
  if (estProfusion) return <GardeDoubleAuth><RoutageSuite /></GardeDoubleAuth>;
  return <RoutageSuite />;
}

function RoutageSuite() {
  const a = useAuth();
  // Instance ProFusion : l'équipe ProFusion (sans agence) arrive sur la console d'ouverture des accès
  if (estProfusion && !a.profil?.agence_id) return <Console />;
  if (!a.profil?.actif) return <Connexion inactif />;
  return (
    <ActionsProvider>
      <Layout>
        <Routes>
          <Route path="/" element={a.estTerrain ? <MaJournee /> : <Accueil />} />
          <Route path="/tableau-de-bord" element={a.voitChiffres ? <TableauDeBord /> : <Navigate to="/" />} />
          <Route path="/ma-journee" element={<MaJournee />} />
          <Route path="/taches" element={<Taches />} />
          <Route path="/taches/:id" element={<Taches />} />
          <Route path="/planning" element={<Planning />} />
          <Route path="/carte" element={<Carte />} />
          <Route path="/sav" element={<SavListe />} />
          <Route path="/sav/:id" element={<SavDetail />} />
          <Route path="/pointage" element={<Pointage />} />
          <Route path="/clients" element={<ClientsListe />} />
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/chantiers" element={<ChantiersListe />} />
          <Route path="/chantiers/:id" element={<ChantierDetail />} />
          <Route path="/rentabilite" element={a.voitChiffres ? <Rentabilite /> : <Navigate to="/" />} />
          <Route path="/objectifs" element={a.voitChiffres ? <Objectifs /> : <Navigate to="/" />} />
          <Route path="/parametres" element={a.estDirection ? <Parametres /> : <Navigate to="/" />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/commandes" element={a.voitChiffres ? <CommandesPage /> : <Navigate to="/" />} />
          <Route path="/fournisseurs" element={a.voitChiffres ? <FournisseursPage /> : <Navigate to="/" />} />
          <Route path="/tresorerie" element={a.voitChiffres ? <Tresorerie /> : <Navigate to="/" />} />
          <Route path="/anomalies" element={estProfusion && a.voitChiffres ? <Anomalies /> : <Navigate to="/" />} />
          <Route path="/point-du-lundi" element={estProfusion && a.voitChiffres ? <PointLundi /> : <Navigate to="/" />} />
          <Route path="/rapports" element={a.estReseau ? <Rapports /> : <Navigate to="/" />} />
          <Route path="/demandes" element={!a.estTerrain ? <Demandes /> : <Navigate to="/" />} />
          <Route path="/import-devis" element={!a.estTerrain ? <ImportDevis /> : <Navigate to="/" />} />
          <Route path="/resultat" element={a.voitChiffres ? <Resultat /> : <Navigate to="/" />} />
          <Route path="/suivi" element={!a.estTerrain ? <Suivi /> : <Navigate to="/" />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/stock" element={<Stock />} />
          <Route path="/messagerie" element={!a.estTerrain ? <Messagerie /> : <Navigate to="/" />} />
          <Route path="/comptes-rendus" element={<ComptesRendus />} />
          <Route path="/metre/:id" element={a.role === 'poseur' || a.estSousTraitant ? <Navigate to="/" /> : <Metre />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </Layout>
    </ActionsProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ConfirmProvider>
          <Routes>
            <Route path="/espace/:jeton" element={<EspaceClient />} />
            <Route path="/demande" element={<DemandePublique />} />
            <Route path="/rendez-vous" element={<RendezVousPublic />} />
            <Route path="*" element={<AuthProvider><Routage /></AuthProvider>} />
          </Routes>
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
