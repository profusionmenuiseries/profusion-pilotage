-- Clé du service d'envoi (Brevo : e-mails + SMS) saisie dans Paramètres, rangée dans le coffre, jamais relue par l'appli
create or replace function enregistrer_cle_service(p_nom text, p_valeur text) returns void
language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  if not est_reseau() then raise exception 'Réservé à l''administrateur du réseau'; end if;
  if p_nom not in ('brevo_api_key') then raise exception 'Clé inconnue'; end if;
  select id into v_id from vault.secrets where name = p_nom;
  if coalesce(trim(p_valeur), '') = '' then
    if v_id is not null then delete from vault.secrets where id = v_id; end if;
    return;
  end if;
  if v_id is null then perform vault.create_secret(trim(p_valeur), p_nom);
  else perform vault.update_secret(v_id, trim(p_valeur), p_nom); end if;
end $$;
revoke all on function enregistrer_cle_service(text, text) from public, anon;
grant execute on function enregistrer_cle_service(text, text) to authenticated;

-- Indique seulement si une clé est enregistrée (sans la dévoiler)
create or replace function cle_service_presente(p_nom text) returns boolean
language sql stable security definer set search_path = public, vault as $$
  select est_actif() and exists (select 1 from vault.secrets where name = p_nom)
$$;
revoke all on function cle_service_presente(text) from public, anon;
grant execute on function cle_service_presente(text) to authenticated;
