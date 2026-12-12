-- LMS PILOTAGE — Phase 1 — Schéma principal
create extension if not exists pgcrypto;

-- ============ Types ============
create type role_utilisateur as enum ('direction','responsable','commercial','administration','metreur','poseur');
create type priorite_t as enum ('basse','normale','haute','urgente');
create type statut_tache as enum ('a_faire','en_cours','en_attente','termine');
create type etape_chantier as enum ('prospect','devis','devis_signe','metrage','commande','livraison','planification','pose','reception','facturation','encaisse','cloture','perdu');
create type statut_sav as enum ('nouveau','a_analyser','attente_fournisseur','piece_commandee','a_programmer','programmee','en_cours','resolu','cloture');
create type type_sav as enum ('garantie','fournisseur','erreur_pose','erreur_metrage','defaut_produit','degradation_client','depannage_facturable','a_determiner');
create type categorie_evt as enum ('rdv_commercial','metrage','pose','depannage','sav','livraison','reunion','conge','absence','formation');
create type type_pointage as enum ('debut_journee','debut_pause','fin_pause','fin_journee');
create type statut_pointage as enum ('valide','en_attente','refuse');

-- ============ Référentiels ============
create table agences (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  adresse text,
  created_at timestamptz not null default now()
);

create table profils (
  id uuid primary key references auth.users(id) on delete cascade,
  prenom text not null default '',
  nom text not null default '',
  email text,
  telephone text,
  role role_utilisateur not null default 'poseur',
  agence_id uuid references agences(id),
  actif boolean not null default true,
  cout_horaire_charge numeric(10,2),          -- € / h chargé
  contrat_heures numeric(4,1) not null default 35, -- 35 ou 39
  couleur text default '#F2B705',
  created_at timestamptz not null default now()
);

create table parametres (
  id int primary key default 1 check (id = 1),
  annee int not null default extract(year from now())::int,
  objectif_ca_annuel numeric(12,2) not null default 550000,
  objectif_prudent numeric(12,2) not null default 480000,
  objectif_ambitieux numeric(12,2) not null default 650000,
  taux_marge_cible numeric(5,2) not null default 35,
  charges_fixes_mensuelles numeric(12,2) not null default 0,
  tresorerie_disponible numeric(12,2),
  tresorerie_date date,
  cout_horaire_defaut numeric(10,2) not null default 38,
  seuil_vert numeric(5,2) not null default 35,    -- taux de marge (sur PV) ≥ → vert
  seuil_orange numeric(5,2) not null default 25,  -- ≥ → orange, sinon rouge
  quote_part_frais_generaux numeric(5,2) not null default 0, -- % du PV HT
  delai_relance_devis_jours int not null default 7,
  updated_at timestamptz not null default now()
);
insert into parametres (id) values (1);

-- ============ Clients & chantiers ============
create table clients (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'particulier' check (type in ('particulier','professionnel')),
  civilite text,
  nom text not null,
  prenom text,
  societe text,
  email text,
  telephone text,
  telephone2 text,
  adresse text,
  code_postal text,
  ville text,
  commentaires text,
  origine text,
  agence_id uuid references agences(id),
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence chantier_seq;
create table chantiers (
  id uuid primary key default gen_random_uuid(),
  numero text unique,
  client_id uuid not null references clients(id) on delete restrict,
  intitule text not null,
  famille_produit text not null default 'menuiserie_pvc',
  description text,
  adresse text,
  code_postal text,
  ville text,
  etape etape_chantier not null default 'prospect',
  etape_depuis timestamptz not null default now(),
  commercial_id uuid references profils(id),
  responsable_id uuid references profils(id),
  agence_id uuid references agences(id),
  date_devis date,
  date_relance date,
  date_signature date,
  date_pose_prevue date,
  date_fin_reelle date,
  motif_perte text,
  -- Rentabilité
  prix_vente_ht numeric(12,2) not null default 0,
  taux_tva numeric(4,2) not null default 10,
  achats_ht numeric(12,2) not null default 0,
  sous_traitance_ht numeric(12,2) not null default 0,
  livraison_ht numeric(12,2) not null default 0,
  consommables_ht numeric(12,2) not null default 0,
  autres_couts_ht numeric(12,2) not null default 0,
  deplacements_ht numeric(12,2) not null default 0,
  heures_prevues numeric(8,2) not null default 0,
  heures_reelles_manuelles numeric(8,2), -- si renseigné, remplace les heures pointées
  -- Terrain
  instructions text,
  materiel text,
  checklist_avant jsonb not null default '{}'::jsonb,
  checklist_apres jsonb not null default '{}'::jsonb,
  reserves text,
  signature_client text,
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on chantiers(client_id);
create index on chantiers(commercial_id);
create index on chantiers(etape);
create index on chantiers(date_signature);

create table factures (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  numero text,
  type text not null default 'solde' check (type in ('acompte','situation','solde','avoir')),
  date_facture date not null default current_date,
  date_echeance date,
  montant_ht numeric(12,2) not null,
  taux_tva numeric(4,2) not null default 10,
  montant_ttc numeric(12,2) generated always as (round(montant_ht * (1 + taux_tva/100), 2)) stored,
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on factures(chantier_id);

create table encaissements (
  id uuid primary key default gen_random_uuid(),
  facture_id uuid not null references factures(id) on delete cascade,
  date_encaissement date not null default current_date,
  montant_ttc numeric(12,2) not null,
  mode text default 'virement',
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on encaissements(facture_id);

-- ============ SAV ============
create sequence sav_seq;
create table sav (
  id uuid primary key default gen_random_uuid(),
  numero text unique,
  date_declaration timestamptz not null default now(),
  client_id uuid references clients(id),
  chantier_id uuid references chantiers(id),
  client_nom text not null,
  telephone text,
  adresse text,
  reference text, -- n° chantier ou facture saisi librement
  produit text not null,
  fournisseur text,
  description text not null,
  urgence priorite_t not null default 'normale',
  statut statut_sav not null default 'nouveau',
  type type_sav not null default 'a_determiner',
  declare_par uuid references profils(id) default auth.uid(),
  assigne_a uuid references profils(id),
  date_intervention date,
  heures numeric(8,2) not null default 0,
  cout_horaire numeric(10,2),
  cout_deplacement numeric(12,2) not null default 0,
  cout_pieces numeric(12,2) not null default 0,
  prise_en_charge_fournisseur numeric(12,2) not null default 0,
  montant_facture_client numeric(12,2) not null default 0,
  compte_rendu text,
  signature_client text,
  resolu_le timestamptz,
  cloture_le timestamptz,
  est_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sav(statut);
create index on sav(chantier_id);

-- ============ Tâches ============
create table taches (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  description text,
  categorie text not null default 'general',
  responsable_id uuid references profils(id),
  concernes uuid[] not null default '{}',
  client_id uuid references clients(id) on delete set null,
  chantier_id uuid references chantiers(id) on delete set null,
  sav_id uuid references sav(id) on delete set null,
  parent_id uuid references taches(id) on delete cascade,
  echeance date,
  priorite priorite_t not null default 'normale',
  statut statut_tache not null default 'a_faire',
  recurrence text not null default 'aucune' check (recurrence in ('aucune','quotidienne','hebdomadaire','mensuelle')),
  termine_le timestamptz,
  termine_par uuid references profils(id),
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on taches(responsable_id);
create index on taches(statut);
create index on taches(parent_id);

-- ============ Planning ============
create table evenements (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  categorie categorie_evt not null,
  debut timestamptz not null,
  fin timestamptz not null,
  responsable_id uuid references profils(id),
  equipe uuid[] not null default '{}',
  adresse text,
  chantier_id uuid references chantiers(id) on delete cascade,
  sav_id uuid references sav(id) on delete cascade,
  client_id uuid references clients(id) on delete set null,
  vehicule text,
  materiel text,
  instructions text,
  statut text not null default 'prevu' check (statut in ('prevu','en_cours','termine','annule')),
  termine_le timestamptz,
  termine_par uuid references profils(id),
  est_demo boolean not null default false,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin > debut)
);
create index on evenements(debut);
create index on evenements using gin(equipe);

-- ============ Pointage ============
create table pointages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profils(id) default auth.uid(),
  type type_pointage not null,
  horodatage timestamptz not null default now(),
  manuel boolean not null default false,
  justification text,
  statut statut_pointage not null default 'valide',
  valide_par uuid references profils(id),
  valide_le timestamptz,
  created_at timestamptz not null default now(),
  check (not manuel or (justification is not null and length(trim(justification)) > 0))
);
create index on pointages(user_id, horodatage);

create table temps_chantier (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profils(id) default auth.uid(),
  chantier_id uuid references chantiers(id) on delete cascade,
  sav_id uuid references sav(id) on delete cascade,
  debut timestamptz not null default now(),
  fin timestamptz,
  minutes int generated always as (case when fin is null then null else greatest(0, round(extract(epoch from (fin - debut))/60))::int end) stored,
  commentaire text,
  est_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check (chantier_id is not null or sav_id is not null),
  check (fin is null or fin > debut)
);
create index on temps_chantier(chantier_id);
create index on temps_chantier(sav_id);
create index on temps_chantier(user_id);

-- ============ Commentaires, fichiers, notifications, journal ============
create table commentaires (
  id uuid primary key default gen_random_uuid(),
  entite text not null check (entite in ('tache','sav','chantier','client','evenement')),
  entite_id uuid not null,
  auteur_id uuid not null references profils(id) default auth.uid(),
  texte text not null,
  created_at timestamptz not null default now()
);
create index on commentaires(entite, entite_id);

create table pieces_jointes (
  id uuid primary key default gen_random_uuid(),
  entite text not null check (entite in ('tache','sav','chantier','client','evenement')),
  entite_id uuid not null,
  chemin text not null unique,
  nom text not null,
  mime text,
  taille int,
  dossier text not null default 'photos' check (dossier in ('devis','bons_commande','accuses_reception','factures','plans','photos_avant','photos_apres','photos','sav','pv_reception','signature','autre')),
  auteur_id uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on pieces_jointes(entite, entite_id);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profils(id) on delete cascade,
  titre text not null,
  message text,
  lien text,
  lu boolean not null default false,
  created_at timestamptz not null default now()
);
create index on notifications(user_id, lu);

create table journal (
  id bigserial primary key,
  table_nom text not null,
  enregistrement_id uuid,
  action text not null,
  avant jsonb,
  apres jsonb,
  user_id uuid default auth.uid(),
  le timestamptz not null default now()
);
create index on journal(table_nom, enregistrement_id);
