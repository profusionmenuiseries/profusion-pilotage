-- Module « Métré » : le métreur saisit sur place, ouverture par ouverture, avec schéma coté et croquis.
-- À la validation, le dossier passe à « Métré » et le bureau est prévenu.

create table if not exists metres (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null unique references chantiers(id) on delete cascade,
  agence_id uuid references agences(id),
  auteur_id uuid references profils(id) default auth.uid(),
  lignes jsonb not null default '[]'::jsonb,
  remarques text,
  acces text,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'valide')),
  valide_le timestamptz,
  valide_par uuid references profils(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table metres enable row level security;

create or replace function tg_metre_avant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.agence_id := (select agence_id from chantiers where id = new.chantier_id);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists metre_avant on metres;
create trigger metre_avant before insert or update on metres for each row execute function tg_metre_avant();

drop policy if exists metres_lecture on metres;
create policy metres_lecture on metres for select using (chantier_visible(chantier_id));
drop policy if exists metres_creation on metres;
create policy metres_creation on metres for insert with check (chantier_visible(chantier_id));
drop policy if exists metres_modif on metres;
create policy metres_modif on metres for update using (chantier_visible(chantier_id) and (statut = 'brouillon' or est_gestion()));
drop policy if exists metres_suppr on metres;
create policy metres_suppr on metres for delete using (est_gestion() and chantier_visible(chantier_id));
grant select, insert, update, delete on metres to authenticated;

-- Pièces jointes : dossier « métré » (photos et croquis)
alter table pieces_jointes drop constraint if exists pieces_jointes_dossier_check;
alter table pieces_jointes add constraint pieces_jointes_dossier_check check (dossier = any (array['devis','attestations','bons_commande','accuses_reception','factures','plans','photos_avant','photos_apres','photos','sav','pv_reception','signature','autre','metre']));

-- Avancement automatique des dossiers (jamais en arrière)
create or replace function rang_etape(e text) returns int language sql immutable as $$
  select array_position(array['prospect','devis','devis_signe','metrage','commande','livraison','planification','pose','reception','facturation','encaisse','cloture'], e)
$$;
create or replace function avancer_dossier(p_chantier uuid, p_etape text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_chantier is null then return; end if;
  update chantiers set etape = p_etape::etape_chantier
  where id = p_chantier and etape <> 'perdu' and coalesce(rang_etape(etape::text), 0) < rang_etape(p_etape);
end $$;
revoke execute on function avancer_dossier(uuid, text) from public, anon, authenticated;

create or replace function tg_avancement_evenement() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.chantier_id is null or new.statut = 'annule' then return null; end if;
  if new.categorie = 'pose' then
    perform avancer_dossier(new.chantier_id, 'planification');
    update chantiers set date_pose_prevue = (new.debut at time zone 'Europe/Paris')::date
      where id = new.chantier_id and (date_pose_prevue is null or tg_op = 'INSERT' or new.debut is distinct from old.debut)
        and coalesce(rang_etape(etape::text), 0) <= rang_etape('pose');
    if new.statut = 'termine' then perform avancer_dossier(new.chantier_id, 'pose'); end if;
  elsif new.categorie = 'metrage' and new.statut = 'termine' then
    perform avancer_dossier(new.chantier_id, 'metrage');
  end if;
  return null;
end $$;
drop trigger if exists avancement on evenements;
create trigger avancement after insert or update of statut, debut, categorie, chantier_id on evenements for each row execute function tg_avancement_evenement();

create or replace function tg_avancement_commande() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.chantier_id is null or new.statut = 'a_passer' then return null; end if;
  perform avancer_dossier(new.chantier_id, 'commande');
  if new.statut in ('ar_recu', 'en_fabrication', 'expediee', 'livree') then perform avancer_dossier(new.chantier_id, 'livraison'); end if;
  return null;
end $$;
drop trigger if exists avancement on commandes;
create trigger avancement after insert or update of statut, chantier_id on commandes for each row execute function tg_avancement_commande();

create or replace function tg_avancement_fin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.pv_signe_le is not null and old.pv_signe_le is null) or (new.date_fin_reelle is not null and old.date_fin_reelle is null) then
    perform avancer_dossier(new.id, 'reception');
  end if;
  return null;
end $$;
drop trigger if exists avancement_fin on chantiers;
create trigger avancement_fin after update of pv_signe_le, date_fin_reelle on chantiers for each row execute function tg_avancement_fin();

-- Validation du métré : dossier à « Métré », rendez-vous de métrage terminé, bureau prévenu
create or replace function valider_metre(p_metre uuid) returns void language plpgsql security definer set search_path = public as $$
declare m record; r record; v_num text;
begin
  select * into m from metres where id = p_metre;
  if m.id is null or not chantier_visible(m.chantier_id) then raise exception 'Métré introuvable ou accès refusé.'; end if;
  if jsonb_array_length(m.lignes) = 0 then raise exception 'Ajoutez au moins une ouverture avant de valider.'; end if;
  update metres set statut = 'valide', valide_le = now(), valide_par = auth.uid() where id = p_metre;
  perform avancer_dossier(m.chantier_id, 'metrage');
  update evenements set statut = 'termine', termine_le = coalesce(termine_le, now()), termine_par = coalesce(termine_par, auth.uid())
    where chantier_id = m.chantier_id and categorie = 'metrage' and statut not in ('termine', 'annule');
  select numero into v_num from chantiers where id = m.chantier_id;
  for r in select id from profils where actif and agence_id = m.agence_id and role in ('direction', 'responsable', 'administration')
           union select commercial_id from chantiers where id = m.chantier_id and commercial_id is not null loop
    perform notifier(r.id, 'Métré terminé', v_num || ' — ' || jsonb_array_length(m.lignes) || ' ouverture(s) métrée(s) : commande fournisseur à passer', '/chantiers/' || m.chantier_id);
  end loop;
end $$;
grant execute on function valider_metre(uuid) to authenticated;
