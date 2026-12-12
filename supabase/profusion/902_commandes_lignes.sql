-- ProFusion Pilotage — commandes fournisseurs ligne par ligne
-- Chaque ligne porte : ce qui a été commandé, ce que l'ARC confirme, et ce qui a été réceptionné.
-- Cloisonnement : la société (agence_id) est TOUJOURS recopiée depuis la commande, jamais fournie par l'appli.

create table if not exists commandes_lignes (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null references commandes(id) on delete cascade,
  agence_id uuid not null references agences(id) on delete cascade,
  position integer not null default 0,
  -- Commandé
  reference text,
  designation text not null check (length(designation) between 1 and 500),
  dimensions text check (length(dimensions) <= 200),
  coloris text check (length(coloris) <= 200),
  options text check (length(options) <= 1000),
  quantite numeric(12,2) not null default 1 check (quantite > 0),
  unite text not null default 'u' check (length(unite) <= 10),
  prix_unitaire_ht numeric(12,2) check (prix_unitaire_ht is null or prix_unitaire_ht >= 0),
  -- Confirmé par l'ARC
  arc_designation text check (length(arc_designation) <= 500),
  arc_dimensions text check (length(arc_dimensions) <= 200),
  arc_coloris text check (length(arc_coloris) <= 200),
  arc_quantite numeric(12,2) check (arc_quantite is null or arc_quantite >= 0),
  arc_prix_unitaire_ht numeric(12,2) check (arc_prix_unitaire_ht is null or arc_prix_unitaire_ht >= 0),
  controle text not null default 'a_controler' check (controle in ('a_controler', 'conforme', 'ecart', 'correction_demandee', 'corrige')),
  controle_note text check (length(controle_note) <= 1000),
  controle_par uuid references profils(id) on delete set null,
  controle_le timestamptz,
  -- Réceptionné au dépôt
  quantite_recue numeric(12,2) not null default 0 check (quantite_recue >= 0),
  recu_le date,
  emplacement text check (length(emplacement) <= 200),
  reception_note text check (length(reception_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists commandes_lignes_commande on commandes_lignes (commande_id, position);
create index if not exists commandes_lignes_agence on commandes_lignes (agence_id);

-- Société forcée depuis la commande + traçabilité du contrôle
create or replace function tg_commande_ligne_avant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select agence_id into new.agence_id from commandes where id = new.commande_id;
  if new.agence_id is null then raise exception 'Commande introuvable'; end if;
  if tg_op = 'UPDATE' and new.commande_id <> old.commande_id then raise exception 'Une ligne ne peut pas changer de commande'; end if;
  if tg_op = 'INSERT' or new.controle is distinct from old.controle then
    if new.controle <> 'a_controler' then new.controle_par := auth.uid(); new.controle_le := now(); else new.controle_par := null; new.controle_le := null; end if;
  end if;
  if new.quantite_recue > 0 and new.recu_le is null then new.recu_le := current_date; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists commande_ligne_avant on commandes_lignes;
create trigger commande_ligne_avant before insert or update on commandes_lignes for each row execute function tg_commande_ligne_avant();

-- La commande suit ses lignes : contrôle ARC et réception (complète / manquants / livrée)
create or replace function tg_commande_ligne_apres() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cmd uuid := coalesce(new.commande_id, old.commande_id);
  v_nb int; v_recues int; v_partielles int; v_ecarts int; v_manque text; v_statut statut_commande;
begin
  select count(*),
         count(*) filter (where quantite_recue >= quantite),
         count(*) filter (where quantite_recue > 0),
         count(*) filter (where controle in ('ecart', 'correction_demandee')),
         string_agg(case when quantite_recue < quantite then (quantite - quantite_recue)::text || ' × ' || designation end, ' ; ' order by position)
    into v_nb, v_recues, v_partielles, v_ecarts, v_manque
  from commandes_lignes where commande_id = v_cmd;
  select statut into v_statut from commandes where id = v_cmd;
  if v_statut is null then return null; end if;
  if v_nb > 0 and v_recues = v_nb then
    update commandes set complete = true, manquant = null,
      statut = case when statut = 'litige' then statut else 'livree' end,
      date_livraison_reelle = coalesce(date_livraison_reelle, current_date)
    where id = v_cmd and (complete is distinct from true or statut not in ('livree', 'litige') or date_livraison_reelle is null);
  elsif v_partielles > 0 then
    update commandes set complete = false, manquant = left(v_manque, 1000),
      statut = case when statut in ('litige') then statut else 'livree' end,
      date_livraison_reelle = coalesce(date_livraison_reelle, current_date)
    where id = v_cmd;
  end if;
  return null;
end $$;
drop trigger if exists commande_ligne_apres on commandes_lignes;
create trigger commande_ligne_apres after insert or update of quantite, quantite_recue or delete on commandes_lignes for each row execute function tg_commande_ligne_apres();

alter table commandes_lignes enable row level security;
drop policy if exists commandes_lignes_lecture on commandes_lignes;
create policy commandes_lignes_lecture on commandes_lignes for select using (voit_chiffres() and meme_agence(agence_id));
drop policy if exists commandes_lignes_ecriture on commandes_lignes;
create policy commandes_lignes_ecriture on commandes_lignes for all using (voit_chiffres() and meme_agence(agence_id)) with check (voit_chiffres() and meme_agence(agence_id));
drop policy if exists cloisonnement_vue on commandes_lignes;
create policy cloisonnement_vue on commandes_lignes as restrictive for select using (dans_vue(agence_id));
grant select, insert, update, delete on commandes_lignes to authenticated;

drop trigger if exists journal on commandes_lignes;
create trigger journal after insert or delete or update on commandes_lignes for each row execute function tg_journal();

revoke execute on function tg_commande_ligne_avant(), tg_commande_ligne_apres() from public, anon, authenticated;
