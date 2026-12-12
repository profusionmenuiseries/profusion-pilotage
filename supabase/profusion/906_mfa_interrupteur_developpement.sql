-- Interrupteur de la double authentification (développement). À remettre à true AVANT d'ouvrir l'appli aux adhérents :
--   update parametres set mfa_obligatoire = true where id = 1;
alter table parametres add column if not exists mfa_obligatoire boolean not null default true;

create or replace function mfa_requis() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select mfa_obligatoire from parametres where id = 1), true)
     and (coalesce((select role = 'direction' or acces_chiffres or admin_reseau from profils where id = auth.uid()), false)
          or exists (select 1 from operateurs_console where user_id = auth.uid()))
$$;

-- Garde-fou : impossible d'ouvrir un accès adhérent tant que la double authentification est désactivée
create or replace function tg_adherent_exige_mfa() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select mfa_obligatoire from parametres where id = 1), true) then
    raise exception 'Double authentification désactivée (phase de développement) : réactivez-la avant d''ouvrir un accès adhérent.';
  end if;
  return new;
end $$;
drop trigger if exists adherent_exige_mfa on adherents_acces;
create trigger adherent_exige_mfa before insert on adherents_acces for each row execute function tg_adherent_exige_mfa();
revoke execute on function tg_adherent_exige_mfa() from public, anon, authenticated;

-- 12/12/2026 : désactivée à la demande de Xavier pendant le développement (base sans données réelles)
update parametres set mfa_obligatoire = false where id = 1;
