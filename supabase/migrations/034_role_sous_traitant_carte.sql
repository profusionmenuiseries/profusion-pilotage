-- Rôle sous-traitant (mêmes règles de visibilité qu'un poseur : seulement ce qui lui est confié)
alter type role_utilisateur add value if not exists 'sous_traitant';
-- Positions sur la carte (géocodage API Adresse ; lat = 0 : adresse introuvable)
alter table chantiers add column if not exists lat double precision, add column if not exists lng double precision, add column if not exists geo_adresse text;
alter table sav add column if not exists lat double precision, add column if not exists lng double precision, add column if not exists geo_adresse text;
alter table evenements add column if not exists lat double precision, add column if not exists lng double precision, add column if not exists geo_adresse text;
grant select (lat, lng, geo_adresse), update (lat, lng, geo_adresse) on chantiers to authenticated;
grant select (lat, lng, geo_adresse), update (lat, lng, geo_adresse) on sav to authenticated;
-- Tâche planifiée : select cron.schedule('lms-geocodage', '*/3 * * * *', $$ select public.appeler_fonction_lms('geocodage', '{}'::jsonb) $$);
