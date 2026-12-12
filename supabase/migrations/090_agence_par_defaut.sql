-- Une fiche créée sans agence va dans la société AFFICHÉE (administrateur qui consulte AJL → AJL),
-- sinon dans celle de la personne. Plus jamais rangée par défaut à Fréjus.
create or replace function public.tg_agence_defaut()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.agence_id is null then
    new.agence_id := (select case when not coalesce(vue_toutes, false) then coalesce(agence_vue, agence_id) else agence_id end from profils where id = auth.uid());
    if new.agence_id is null and auth.uid() is not null then
      raise exception 'Choisissez la société concernée avant d''enregistrer.';
    end if;
  end if;
  return new;
end $$;
