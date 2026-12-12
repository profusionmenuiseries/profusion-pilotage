-- ProFusion Pilotage — cache météo par société (prévisions à l'adresse de la société, pas des clients)
-- Lecture/écriture réservées au serveur (fonction « meteo ») : aucune politique pour les utilisateurs.
create table if not exists meteo_cache (
  agence_id uuid primary key references agences(id) on delete cascade,
  adresse text,
  latitude numeric(8,5),
  longitude numeric(8,5),
  jours jsonb not null default '[]'::jsonb,
  maj timestamptz not null default now()
);
alter table meteo_cache enable row level security;
revoke all on meteo_cache from anon, authenticated;

-- Vigilance Météo-France (département de la société)
alter table meteo_cache add column if not exists departement text;
alter table meteo_cache add column if not exists vigilance jsonb not null default '[]'::jsonb;
