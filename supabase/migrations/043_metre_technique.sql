-- Métré technique : en-tête du dossier de métré, statuts métier, historique des versions,
-- avancement du dossier à la validation.

alter table metres add column if not exists entete jsonb not null default '{}'::jsonb;
alter table metres drop constraint if exists metres_statut_check;
update metres set statut = 'en_cours' where statut = 'brouillon';
alter table metres alter column statut set default 'en_cours';
alter table metres add constraint metres_statut_check check (statut in ('a_planifier', 'en_cours', 'incomplet', 'a_verifier', 'valide', 'pret_a_commander', 'commande'));

drop policy if exists metres_modif on metres;
create policy metres_modif on metres for update using (chantier_visible(chantier_id) and (statut not in ('pret_a_commander', 'commande') or est_gestion()));

-- Historique : on garde l'état précédent à chaque changement de statut, et au plus toutes les 15 minutes pendant la saisie
create table if not exists metres_versions (
  id uuid primary key default gen_random_uuid(),
  metre_id uuid not null references metres(id) on delete cascade,
  statut text, entete jsonb, lignes jsonb, remarques text,
  auteur_id uuid, created_at timestamptz not null default now()
);
alter table metres_versions enable row level security;
drop policy if exists mv_lecture on metres_versions;
create policy mv_lecture on metres_versions for select using (exists (select 1 from metres m where m.id = metre_id and chantier_visible(m.chantier_id)));
grant select on metres_versions to authenticated;

create or replace function tg_metre_version() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.statut is distinct from new.statut
     or ((old.lignes is distinct from new.lignes or old.entete is distinct from new.entete)
         and not exists (select 1 from metres_versions where metre_id = old.id and created_at > now() - interval '15 minutes')) then
    insert into metres_versions (metre_id, statut, entete, lignes, remarques, auteur_id) values (old.id, old.statut, old.entete, old.lignes, old.remarques, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists metre_version on metres;
create trigger metre_version before update on metres for each row execute function tg_metre_version();

-- Validation : dossier à « Métré », rendez-vous de métrage terminé, bureau et commercial prévenus
create or replace function tg_metre_valide() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_num text;
begin
  if new.statut in ('valide', 'pret_a_commander', 'commande') and old.statut not in ('valide', 'pret_a_commander', 'commande') then
    perform avancer_dossier(new.chantier_id, 'metrage');
    update evenements set statut = 'termine', termine_le = coalesce(termine_le, now()), termine_par = coalesce(termine_par, auth.uid())
      where chantier_id = new.chantier_id and categorie = 'metrage' and statut not in ('termine', 'annule');
    select numero into v_num from chantiers where id = new.chantier_id;
    for r in select id from profils where actif and agence_id = new.agence_id and role in ('direction', 'responsable', 'administration')
             union select commercial_id from chantiers where id = new.chantier_id and commercial_id is not null loop
      perform notifier(r.id, case when new.statut = 'pret_a_commander' then 'Métré prêt à commander' else 'Métré validé' end,
        v_num || ' — ' || jsonb_array_length(new.lignes) || ' position(s)', '/metre/' || new.chantier_id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists metre_valide on metres;
create trigger metre_valide after update of statut on metres for each row execute function tg_metre_valide();

create or replace function valider_metre(p_metre uuid) returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select * into m from metres where id = p_metre;
  if m.id is null or not chantier_visible(m.chantier_id) then raise exception 'Métré introuvable ou accès refusé.'; end if;
  if jsonb_array_length(m.lignes) = 0 then raise exception 'Ajoutez au moins une position avant de valider.'; end if;
  update metres set statut = 'valide', valide_le = now(), valide_par = auth.uid() where id = p_metre;
end $$;
