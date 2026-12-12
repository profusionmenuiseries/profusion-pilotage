-- 914 — Cohérence de société à l'écriture : une ligne ne peut être rangée que dans SA société, et ne peut
-- désigner que des dossiers, clients et personnes de cette même société.
-- Faille corrigée (test du 12/12) : tout compte d'une société B pouvait créer une tâche rangée dans la société A
-- (et la faire apparaître chez A), ou affecter une tâche / un rendez-vous / un SAV à une personne d'une autre société.
-- Appliqué par la base (déclencheur), pour tout appel venant d'un utilisateur connecté ; les traitements serveur
-- (clé de service) restent responsables de leurs propres contrôles.

-- Deux sociétés « identiques » : même agence, ou deux agences de la même société
create or replace function public.meme_societe(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select a is not null and b is not null and (a = b or exists (
    select 1 from agences x join agences y on y.societe_id = x.societe_id
    where x.id = a and y.id = b and x.societe_id is not null))
$$;
revoke all on function public.meme_societe(uuid, uuid) from public, anon;
grant execute on function public.meme_societe(uuid, uuid) to authenticated, service_role;

create or replace function public.tg_coherence_societe()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  j jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_ag uuid;
  v_id uuid;
  k text;
begin
  if auth.uid() is null then return new; end if; -- traitement serveur

  -- Société de la ligne : celle indiquée, sinon celle de l'auteur
  v_ag := nullif(j->>'agence_id', '')::uuid;
  if v_ag is null then
    select agence_id into v_ag from profils where id = coalesce(nullif(j->>'user_id','')::uuid, auth.uid());
  end if;
  if v_ag is null then raise exception 'Société introuvable pour cet enregistrement.'; end if;

  -- 1. On ne range une ligne que dans une société à laquelle on a accès
  if j ? 'agence_id' and (tg_op = 'INSERT' or (j->>'agence_id') is distinct from (o->>'agence_id')) and not meme_agence(v_ag) then
    raise exception 'Vous ne pouvez pas enregistrer dans une autre société.';
  end if;

  -- 2. Dossier et client désignés : de la même société
  if (j->>'chantier_id') is not null and (tg_op = 'INSERT' or (j->>'chantier_id') is distinct from (o->>'chantier_id'))
     and not exists (select 1 from chantiers c where c.id = (j->>'chantier_id')::uuid and meme_societe(c.agence_id, v_ag)) then
    raise exception 'Ce dossier n''appartient pas à cette société.';
  end if;
  if (j->>'client_id') is not null and (tg_op = 'INSERT' or (j->>'client_id') is distinct from (o->>'client_id'))
     and not exists (select 1 from clients c where c.id = (j->>'client_id')::uuid and meme_societe(c.agence_id, v_ag)) then
    raise exception 'Ce client n''appartient pas à cette société.';
  end if;

  -- 3. Personnes désignées (responsable, équipe, personnes concernées, attribution) : de la même société
  foreach k in array array['responsable_id', 'assigne_a'] loop
    if (j->>k) is not null and (tg_op = 'INSERT' or (j->>k) is distinct from (o->>k))
       and not exists (select 1 from profils p where p.id = (j->>k)::uuid and meme_societe(p.agence_id, v_ag)) then
      raise exception 'Cette personne ne fait pas partie de la société.';
    end if;
  end loop;
  foreach k in array array['equipe', 'concernes'] loop
    if jsonb_typeof(j->k) = 'array' and (tg_op = 'INSERT' or (j->k) is distinct from (o->k)) then
      for v_id in select (x)::uuid from jsonb_array_elements_text(j->k) x loop
        if not exists (select 1 from profils p where p.id = v_id and meme_societe(p.agence_id, v_ag)) then
          raise exception 'Une personne de l''équipe ne fait pas partie de la société.';
        end if;
      end loop;
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.tg_coherence_societe() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['taches', 'sav', 'evenements', 'comptes_rendus', 'imports', 'temps_chantier', 'non_conformites', 'metres', 'demandes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_coherence_societe on public.%I', t);
      execute format('create trigger zz_coherence_societe before insert or update on public.%I for each row execute function public.tg_coherence_societe()', t);
    end if;
  end loop;
end $$;
