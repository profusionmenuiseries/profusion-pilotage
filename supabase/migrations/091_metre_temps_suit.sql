-- Métré validé : si le temps de pose est corrigé après coup, les heures prévues du dossier suivent.
create or replace function public.tg_metre_temps_suit()
returns trigger language plpgsql security definer set search_path = public as $$
declare h numeric;
begin
  if new.statut = 'valide' and (new.entete->'temps'->>'heures') is distinct from (old.entete->'temps'->>'heures') then
    h := nullif(new.entete->'temps'->>'heures', '')::numeric;
    if h is not null and h > 0 then
      update chantiers set heures_prevues = h where id = new.chantier_id;
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.tg_metre_temps_suit() from public, anon, authenticated;
drop trigger if exists metre_temps_suit on metres;
create trigger metre_temps_suit after update of entete on metres for each row execute function public.tg_metre_temps_suit();
