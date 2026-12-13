-- 916 — Espace admin ProFusion : démo par rôle
-- L'équipe ProFusion (opérateurs de la console) peut ouvrir l'appli « comme » un dirigeant, un commercial, un poseur…
-- UNIQUEMENT dans la société de démonstration (données fictives). Aucun accès aux données réelles des adhérents (913 inchangé).

-- Société de démonstration : jamais de données réelles
alter table societes add column if not exists demo boolean not null default false;

-- Un compte de démo par rôle, rattaché à une agence d'une société de démo. Accès serveur uniquement.
create table if not exists demo_comptes (
  role       role_utilisateur primary key,
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table demo_comptes enable row level security;
revoke all on demo_comptes from public, anon, authenticated;

-- Garde : un compte de démo ne peut appartenir qu'à une agence d'une société de démo
create or replace function tg_demo_dans_societe_demo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profils p join agences a on a.id = p.agence_id join societes s on s.id = a.societe_id
                 where p.id = new.user_id and s.demo) then
    raise exception 'Un compte de démo doit appartenir à la société de démonstration';
  end if;
  return new;
end $$;
drop trigger if exists demo_dans_societe_demo on demo_comptes;
create trigger demo_dans_societe_demo before insert or update on demo_comptes for each row execute function tg_demo_dans_societe_demo();

-- Les comptes de démo (données fictives, ouverts seulement depuis la console protégée par double authentification)
-- n'ont pas de second facteur à eux : sinon l'équipe ne pourrait pas les ouvrir.
create or replace function mfa_requis() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select mfa_obligatoire from parametres where id = 1), true)
     and not exists (select 1 from demo_comptes where user_id = auth.uid())
     and (coalesce((select role = 'direction' or acces_chiffres or admin_reseau from profils where id = auth.uid()), false)
          or exists (select 1 from operateurs_console where user_id = auth.uid()))
$$;

-- Agence de démo (pour la console) : fonctions serveur uniquement
create or replace function agence_demo() returns uuid language sql stable security definer set search_path = public as $$
  select a.id from agences a join societes s on s.id = a.societe_id where s.demo order by a.created_at limit 1
$$;
revoke all on function agence_demo(), tg_demo_dans_societe_demo() from public, anon, authenticated;
grant execute on function agence_demo() to service_role;
