-- Facture fournisseur rattachée à la commande : comparaison avec le prix de l'ARC
alter table commandes add column if not exists facture_ht numeric(12,2);
alter table commandes add column if not exists facture_numero text;
alter table commandes add column if not exists facture_date date;
alter table commandes add column if not exists montant_arc_ht numeric(12,2);
grant select (facture_ht, facture_numero, facture_date, montant_arc_ht), insert (facture_ht, facture_numero, facture_date, montant_arc_ht), update (facture_ht, facture_numero, facture_date, montant_arc_ht) on commandes to authenticated;
