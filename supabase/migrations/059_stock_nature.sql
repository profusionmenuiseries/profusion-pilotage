-- Nature des articles en stock : consommable, outillage ou produit fournisseur (menuiseries, volets, portails… reçus pour les chantiers)
alter table stock_articles add column if not exists nature text not null default 'consommable';
alter table stock_articles drop constraint if exists stock_articles_nature_check;
alter table stock_articles add constraint stock_articles_nature_check check (nature in ('consommable', 'outillage', 'produit'));
-- Produit reçu pour un dossier précis (ex. « Ref client : GADOUAIS ») : réservé à ce chantier
alter table stock_articles add column if not exists chantier_id uuid references chantiers(id) on delete set null;
