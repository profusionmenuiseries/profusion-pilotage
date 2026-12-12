-- 915 — Connexions aux logiciels de l'adhérent (Revel'Home, ProDevis / ELCIA)
-- Chaque société enregistre SES clés dans Paramètres > Connexions.
-- Les clés sont chiffrées dans le coffre Supabase (vault) ; l'appli ne peut jamais les relire.
-- Seules les fonctions serveur (service_role) y accèdent, via cle_connexion().
-- Cloisonnement : la société est vérifiée dans la base (est_direction + meme_agence), jamais confiée au navigateur.

create table if not exists connexions_agence (
  agence_id     uuid not null references agences(id) on delete cascade,
  service       text not null check (service in ('revelhome', 'prodevis')),
  secret_id     uuid,                       -- identifiant du secret dans vault.secrets (jamais la clé elle-même)
  identifiant   text check (identifiant is null or length(identifiant) <= 120), -- n° client / id connecteur (non secret)
  fin_cle       text,                       -- 4 derniers caractères, pour reconnaître la clé sans la dévoiler
  statut        text not null default 'enregistree' check (statut in ('enregistree', 'ok', 'erreur')),
  dernier_test  timestamptz,
  message       text,
  maj_par       uuid references auth.users(id) on delete set null,
  maj_le        timestamptz not null default now(),
  primary key (agence_id, service)
);
alter table connexions_agence enable row level security;           -- aucune règle : pas d'accès direct
revoke all on connexions_agence from public, anon, authenticated;

-- Enregistrer / remplacer une clé (direction de la société uniquement, double authentification exigée)
create or replace function enregistrer_connexion(p_service text, p_cle text, p_identifiant text default null, p_agence uuid default null)
returns void language plpgsql security definer set search_path = public, vault as $$
declare a uuid := coalesce(p_agence, mon_agence()); v_nom text; v_id uuid; v_cle text := trim(coalesce(p_cle, ''));
begin
  if not mfa_ok() then raise exception 'Double authentification requise'; end if;
  if p_service not in ('revelhome', 'prodevis') then raise exception 'Service inconnu'; end if;
  if a is null or not (est_direction() and meme_agence(a)) then raise exception 'Réservé à la direction de la société'; end if;
  if length(v_cle) < 8 or length(v_cle) > 4000 then raise exception 'Clé invalide'; end if;
  v_nom := 'cnx_' || p_service || '_' || a::text;
  select secret_id into v_id from connexions_agence where agence_id = a and service = p_service;
  if v_id is not null and exists (select 1 from vault.secrets where id = v_id) then
    perform vault.update_secret(v_id, v_cle, v_nom);
  else
    v_id := vault.create_secret(v_cle, v_nom, 'Clé ' || p_service || ' de la société ' || a::text);
  end if;
  insert into connexions_agence (agence_id, service, secret_id, identifiant, fin_cle, statut, dernier_test, message, maj_par, maj_le)
  values (a, p_service, v_id, nullif(trim(p_identifiant), ''), right(v_cle, 4), 'enregistree', null, null, auth.uid(), now())
  on conflict (agence_id, service) do update set secret_id = excluded.secret_id, identifiant = excluded.identifiant,
    fin_cle = excluded.fin_cle, statut = 'enregistree', dernier_test = null, message = null, maj_par = auth.uid(), maj_le = now();
end $$;

-- Retirer une connexion (la clé est effacée du coffre)
create or replace function supprimer_connexion(p_service text, p_agence uuid default null)
returns void language plpgsql security definer set search_path = public, vault as $$
declare a uuid := coalesce(p_agence, mon_agence()); v_id uuid;
begin
  if not mfa_ok() then raise exception 'Double authentification requise'; end if;
  if a is null or not (est_direction() and meme_agence(a)) then raise exception 'Réservé à la direction de la société'; end if;
  select secret_id into v_id from connexions_agence where agence_id = a and service = p_service;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
  delete from connexions_agence where agence_id = a and service = p_service;
end $$;

-- État des connexions de la société, SANS la clé
create or replace function etat_connexions(p_agence uuid default null)
returns table (service text, identifiant text, fin_cle text, statut text, dernier_test timestamptz, message text, maj_le timestamptz)
language sql stable security definer set search_path = public as $$
  select c.service, c.identifiant, c.fin_cle, c.statut, c.dernier_test, c.message, c.maj_le
  from connexions_agence c
  where mfa_ok() and est_direction() and c.agence_id = coalesce(p_agence, mon_agence()) and meme_agence(c.agence_id)
$$;

-- Lecture de la clé : fonctions serveur uniquement (service_role)
create or replace function cle_connexion(p_agence uuid, p_service text)
returns text language sql stable security definer set search_path = public, vault as $$
  select s.decrypted_secret from connexions_agence c join vault.decrypted_secrets s on s.id = c.secret_id
  where c.agence_id = p_agence and c.service = p_service
$$;

-- Résultat d'un test de connexion : fonctions serveur uniquement
create or replace function noter_test_connexion(p_agence uuid, p_service text, p_ok boolean, p_message text)
returns void language sql security definer set search_path = public as $$
  update connexions_agence set statut = case when p_ok then 'ok' else 'erreur' end, dernier_test = now(), message = left(p_message, 300)
  where agence_id = p_agence and service = p_service
$$;

revoke all on function enregistrer_connexion(text, text, text, uuid), supprimer_connexion(text, uuid), etat_connexions(uuid) from public, anon;
grant execute on function enregistrer_connexion(text, text, text, uuid), supprimer_connexion(text, uuid), etat_connexions(uuid) to authenticated;
revoke all on function cle_connexion(uuid, text), noter_test_connexion(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function cle_connexion(uuid, text), noter_test_connexion(uuid, text, boolean, text) to service_role;

-- Console ProFusion : état des connexions par adhérent (oui / non / erreur + date), jamais la clé ni l'identifiant
create or replace function connexions_adherents()
returns table (societe_id uuid, service text, statut text, maj_le timestamptz)
language sql stable security definer set search_path = public as $$
  select a.societe_id, c.service, c.statut, max(c.maj_le)
  from connexions_agence c join agences a on a.id = c.agence_id
  where a.societe_id is not null
  group by a.societe_id, c.service, c.statut
$$;
revoke all on function connexions_adherents() from public, anon, authenticated;
grant execute on function connexions_adherents() to service_role;
