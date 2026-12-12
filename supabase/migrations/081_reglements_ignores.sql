-- Règlements Revel'Home marqués « pas reçu » à la main (ne sont plus comptés dans les paiements ni l'encaissé)
alter table chantiers add column if not exists reglements_ignores jsonb not null default '[]'::jsonb;
