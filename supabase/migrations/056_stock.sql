-- Stock du dépôt : articles et mouvements (entrées, sorties vers un chantier ou un SAV, inventaire)
create table if not exists stock_articles (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid references agences(id) on delete cascade,
  reference text,
  designation text not null,
  categorie text,
  fournisseur_id uuid references fournisseurs(id) on delete set null,
  emplacement text,
  unite text not null default 'u',
  quantite numeric(12,2) not null default 0,
  seuil_alerte numeric(12,2),
  prix_achat_ht numeric(12,2),
  notes text,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists stock_mouvements (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references stock_articles(id) on delete cascade,
  agence_id uuid references agences(id) on delete cascade,
  type text not null check (type in ('entree', 'sortie', 'inventaire')),
  quantite numeric(12,2) not null check (quantite >= 0),
  chantier_id uuid references chantiers(id) on delete set null,
  sav_id uuid references sav(id) on delete set null,
  motif text,
  auteur_id uuid references profils(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists stock_mvt_article on stock_mouvements (article_id, created_at desc);
create index if not exists stock_mvt_chantier on stock_mouvements (chantier_id);

create or replace function tg_stock_agence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.agence_id is null then
    if tg_table_name = 'stock_mouvements' then select agence_id into new.agence_id from stock_articles where id = new.article_id; end if;
    if new.agence_id is null then select agence_id into new.agence_id from profils where id = auth.uid(); end if;
  end if;
  return new;
end $$;
drop trigger if exists stock_articles_agence on stock_articles;
create trigger stock_articles_agence before insert on stock_articles for each row execute function tg_stock_agence();
drop trigger if exists stock_mvt_agence on stock_mouvements;
create trigger stock_mvt_agence before insert on stock_mouvements for each row execute function tg_stock_agence();

-- Chaque mouvement met la quantité à jour
create or replace function tg_stock_quantite() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update stock_articles set
    quantite = case new.type when 'entree' then quantite + new.quantite when 'sortie' then quantite - new.quantite else new.quantite end,
    updated_at = now()
  where id = new.article_id;
  return new;
end $$;
drop trigger if exists stock_mvt_quantite on stock_mouvements;
create trigger stock_mvt_quantite after insert on stock_mouvements for each row execute function tg_stock_quantite();

alter table stock_articles enable row level security;
alter table stock_mouvements enable row level security;
drop policy if exists stock_articles_lire on stock_articles;
create policy stock_articles_lire on stock_articles for select using (est_actif() and meme_agence(agence_id));
drop policy if exists stock_articles_ecrire on stock_articles;
create policy stock_articles_ecrire on stock_articles for all using (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'))
  with check (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'));
drop policy if exists stock_mvt_lire on stock_mouvements;
create policy stock_mvt_lire on stock_mouvements for select using (est_actif() and meme_agence(agence_id));
drop policy if exists stock_mvt_ajouter on stock_mouvements;
create policy stock_mvt_ajouter on stock_mouvements for insert with check (est_actif() and meme_agence(agence_id) and auteur_id = auth.uid() and (type <> 'inventaire' or mon_role() in ('direction', 'responsable', 'administration')));
grant select, insert, update, delete on stock_articles to authenticated;
grant select, insert on stock_mouvements to authenticated;
