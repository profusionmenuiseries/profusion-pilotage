-- Cloisonnement strict par agence / société, appliqué par la base elle-même (RLS) :
-- un administrateur réseau (ou une direction multi-agences) ne voit QUE l'agence choisie dans le sélecteur.
-- « Toutes les agences » doit être choisi explicitement. Plus aucun écran ne peut mélanger les sociétés.
alter table profils add column if not exists agence_vue uuid references agences(id) on delete set null;
alter table profils add column if not exists vue_toutes boolean not null default false;

create or replace function choisir_agence_vue(p_agence uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update profils set agence_vue = p_agence, vue_toutes = (p_agence is null) where id = auth.uid();
end $$;
grant execute on function choisir_agence_vue(uuid) to authenticated;

-- Agence que l'utilisateur regarde en ce moment (null = toutes, choisi explicitement)
create or replace function agence_regardee()
returns uuid language sql stable security definer set search_path = public as $$
  select case when vue_toutes then null else coalesce(agence_vue, agence_id) end from profils where id = auth.uid()
$$;

create or replace function voit_agence(p_agence uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif
      and (pr.vue_toutes or p_agence is null or p_agence = coalesce(pr.agence_vue, pr.agence_id))
      and (pr.admin_reseau or (pr.role in ('direction', 'responsable', 'administration') and pr.agence_id is not null and (p_agence = pr.agence_id
      or (pr.role = 'direction' and exists (select 1 from agences a1 join agences a2 on a2.societe_id = a1.societe_id
            where a1.id = pr.agence_id and a2.id = p_agence and a1.societe_id is not null)))))
    from profils pr where pr.id = auth.uid()), false)
$$;

create or replace function meme_agence(p_agence uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif
      and (pr.vue_toutes or p_agence is null or p_agence = coalesce(pr.agence_vue, pr.agence_id))
      and (pr.admin_reseau or (pr.agence_id is not null and (p_agence = pr.agence_id
      or (pr.role = 'direction' and exists (select 1 from agences a1 join agences a2 on a2.societe_id = a1.societe_id
            where a1.id = pr.agence_id and a2.id = p_agence and a1.societe_id is not null)))))
    from profils pr where pr.id = auth.uid()), false)
$$;

-- La liste des agences du sélecteur reste complète (sinon impossible de changer d'agence)
create or replace function peut_voir_agence(p_agence uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif and (pr.admin_reseau or (pr.agence_id is not null and (p_agence = pr.agence_id
      or (pr.role = 'direction' and exists (select 1 from agences a1 join agences a2 on a2.societe_id = a1.societe_id
            where a1.id = pr.agence_id and a2.id = p_agence and a1.societe_id is not null)))))
    from profils pr where pr.id = auth.uid()), false)
$$;
drop policy if exists agences_lecture on agences;
create policy agences_lecture on agences for select using (est_reseau() or peut_voir_agence(id));
