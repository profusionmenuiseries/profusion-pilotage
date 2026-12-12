-- Code passerelle Revel'Home par société : la direction réseau peut obtenir celui de la société affichée (ex. AJL)
create or replace function jeton_passerelle(p_agence uuid default null) returns text language plpgsql security definer set search_path = public as $$
declare v_ag uuid; v text;
begin
  if not voit_chiffres() then return null; end if;
  if p_agence is not null and est_reseau() then v_ag := p_agence;
  else select agence_id into v_ag from profils where id = auth.uid(); end if;
  if v_ag is null then select id into v_ag from agences where nom = 'Fréjus' limit 1; end if;
  select jeton into v from passerelles where agence_id = v_ag;
  if v is null then insert into passerelles (agence_id) values (v_ag) returning jeton into v; end if;
  return v;
end $$;
drop function if exists jeton_passerelle();
grant execute on function jeton_passerelle(uuid) to authenticated;
