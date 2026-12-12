create or replace function jeton_passerelle() returns text
language sql stable security definer set search_path = public as $$
  select case when voit_chiffres() then (select decrypted_secret from vault.decrypted_secrets where name = 'passerelle_token') end
$$;
revoke execute on function jeton_passerelle() from public, anon;
grant execute on function jeton_passerelle() to authenticated;
