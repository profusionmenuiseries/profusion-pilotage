-- Métrés papier déposés sur le dossier client
alter table pieces_jointes drop constraint if exists pieces_jointes_dossier_check;
alter table pieces_jointes add constraint pieces_jointes_dossier_check check (dossier = any (array['devis','attestations','bons_commande','accuses_reception','factures','plans','photos_avant','photos_apres','photos','sav','pv_reception','signature','autre','metre','metre_papier']));
