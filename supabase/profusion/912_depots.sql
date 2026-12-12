-- 912 — Plusieurs dépôts par société : lieu de stockage des articles et lieu de livraison des commandes.
-- Cloisonnement : un dépôt appartient à une société (agence_id déduit par la base) ; un article ou une commande
-- ne peut être rattaché qu'à un dépôt de SA société (vérifié par la base).
create table if not exists public.depots (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid not null references public.agences(id) on delete cascade,
  nom text not null check (length(trim(nom)) between 1 and 120),
  adresse text,
  principal boolean not null default false,
  actif boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists depots_un_principal on public.depots(agence_id) where principal;
create index if not exists depots_agence on public.depots(agence_id);

drop trigger if exists agence_defaut on public.depots;
create trigger agence_defaut before insert on public.depots for each row execute function tg_agence_defaut();
drop trigger if exists t_upd on public.depots;
create trigger t_upd before update on public.depots for each row execute function tg_updated_at();
drop trigger if exists journal on public.depots;
create trigger journal after insert or update or delete on public.depots for each row execute function tg_journal();

alter table public.depots enable row level security;
revoke all on public.depots from anon;
grant select, insert, update, delete on public.depots to authenticated;
drop policy if exists depots_lire on public.depots;
create policy depots_lire on public.depots for select using (est_actif() and meme_agence(agence_id));
drop policy if exists depots_ecrire on public.depots;
create policy depots_ecrire on public.depots for all
  using (est_actif() and meme_agence(agence_id) and mon_role() = any (array['direction','responsable','administration']::role_utilisateur[]))
  with check (est_actif() and meme_agence(agence_id) and mon_role() = any (array['direction','responsable','administration']::role_utilisateur[]));
drop policy if exists cloisonnement_vue on public.depots;
create policy cloisonnement_vue on public.depots as restrictive for select using (dans_vue(agence_id));
drop policy if exists mfa_obligatoire on public.depots;
create policy mfa_obligatoire on public.depots as restrictive for all using (mfa_ok()) with check (mfa_ok());

alter table public.stock_articles add column if not exists depot_id uuid references public.depots(id) on delete set null;
alter table public.commandes add column if not exists depot_id uuid references public.depots(id) on delete set null;
create index if not exists stock_articles_depot on public.stock_articles(depot_id);
create index if not exists commandes_depot on public.commandes(depot_id);

-- Un dépôt d'une autre société est refusé (déclencheur nommé « z_ » pour passer après l'attribution de la société)
create or replace function public.tg_depot_coherent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.depot_id is not null and not exists (select 1 from depots d where d.id = new.depot_id and d.agence_id = new.agence_id) then
    raise exception 'Ce dépôt n''appartient pas à cette société.';
  end if;
  return new;
end $$;
revoke all on function public.tg_depot_coherent() from public, anon, authenticated;
drop trigger if exists z_depot_coherent on public.stock_articles;
create trigger z_depot_coherent before insert or update of depot_id, agence_id on public.stock_articles for each row execute function tg_depot_coherent();
drop trigger if exists z_depot_coherent on public.commandes;
create trigger z_depot_coherent before insert or update of depot_id, agence_id on public.commandes for each row execute function tg_depot_coherent();

-- Transfert d'une quantité d'un article vers un autre dépôt de la même société.
-- Droits de l'utilisateur (RLS) : fonction exécutée avec SES droits, pas ceux de la base.
create or replace function public.transferer_stock(p_article uuid, p_depot uuid, p_quantite numeric)
returns uuid
language plpgsql volatile security invoker set search_path = public as $$
declare
  a stock_articles;
  d depots;
  v_cible uuid;
begin
  if p_quantite is null or p_quantite <= 0 then raise exception 'Quantité invalide.'; end if;
  select * into a from stock_articles where id = p_article;
  if not found then raise exception 'Article introuvable.'; end if;
  select * into d from depots where id = p_depot and actif;
  if not found or d.agence_id <> a.agence_id then raise exception 'Dépôt introuvable pour cette société.'; end if;
  if a.depot_id is not distinct from p_depot then raise exception 'L''article est déjà dans ce dépôt.'; end if;
  if p_quantite > a.quantite then raise exception 'Quantité supérieure au stock disponible (%).', a.quantite; end if;
  -- Même article déjà présent dans le dépôt cible ? sinon on le crée (quantité 0, puis entrée)
  select id into v_cible from stock_articles
   where agence_id = a.agence_id and depot_id = p_depot and actif
     and coalesce(reference, '') = coalesce(a.reference, '') and designation = a.designation
   limit 1;
  if v_cible is null then
    insert into stock_articles(agence_id, depot_id, reference, designation, categorie, fournisseur_id, unite, quantite, seuil_alerte, prix_achat_ht, nature, notes, actif)
    values (a.agence_id, p_depot, a.reference, a.designation, a.categorie, a.fournisseur_id, a.unite, 0, a.seuil_alerte, a.prix_achat_ht, a.nature, a.notes, true)
    returning id into v_cible;
  end if;
  insert into stock_mouvements(article_id, agence_id, type, quantite, motif, auteur_id)
  values (a.id, a.agence_id, 'sortie', p_quantite, 'Transfert vers ' || d.nom, auth.uid()),
         (v_cible, a.agence_id, 'entree', p_quantite, 'Transfert depuis ' || coalesce((select nom from depots where id = a.depot_id), 'dépôt non précisé'), auth.uid());
  return v_cible;
end $$;
revoke all on function public.transferer_stock(uuid, uuid, numeric) from public, anon;
grant execute on function public.transferer_stock(uuid, uuid, numeric) to authenticated;
