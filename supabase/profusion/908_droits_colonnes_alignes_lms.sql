-- Colonnes lisibles dans LMS mais pas dans ProFusion (erreurs 403 constatées : carte des SAV, règlements ignorés)
grant select (reglements_ignores) on chantiers to authenticated;
grant select (lat, lng, geo_adresse) on sav to authenticated;
-- Tables de la console ProFusion : jamais accessibles depuis l'appli (lues uniquement par le serveur)
revoke all on adherents_acces, operateurs_console, cles_agence, meteo_cache from anon, authenticated;
