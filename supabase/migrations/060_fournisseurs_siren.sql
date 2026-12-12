-- SIREN du fournisseur : le reconnaître sur ses factures et ARC même quand son nom n'est qu'un logo
alter table fournisseurs add column if not exists siren text;
update fournisseurs set siren = '347721482' where nom ilike 'sothoferm' and siren is null;
