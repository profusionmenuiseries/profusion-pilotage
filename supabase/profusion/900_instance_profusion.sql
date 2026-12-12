-- =====================================================================================
-- PROFUSION PILOTAGE — réglages propres à l'instance ouverte aux adhérents ProFusion
-- À appliquer UNIQUEMENT sur la base « profusion-pilotage », après le schéma LMS.
-- Principes :
--   * chaque adhérent = une société (societes) avec une ou plusieurs agences ; données strictement cloisonnées ;
--   * personne n'est « admin réseau » : l'équipe ProFusion ne voit ni les clients ni les chiffres des adhérents ;
--   * chaque adhérent envoie ses e-mails / SMS avec SON compte Brevo et SON adresse (clé rangée par agence) ;
--   * l'équipe ProFusion ouvre/suspend les accès et voit seulement l'usage, via la fonction « console-reseau ».
-- =====================================================================================

-- 1) Aucun compte ne peut devenir admin réseau dans cette instance (sinon il lirait tous les adhérents)
update profils set admin_reseau = false, vue_toutes = false where admin_reseau or vue_toutes;
alter table profils drop constraint if exists profusion_pas_admin_reseau;
alter table profils add constraint profusion_pas_admin_reseau check (admin_reseau = false and vue_toutes = false);

-- 2) Nouveau compte : jamais direction automatiquement, jamais rattaché à l'agence d'un autre adhérent.
--    Seuls les comptes créés par la console ProFusion ou par la direction d'un adhérent (rôle + agence fournis) sont actifs.
create or replace function tg_nouvel_utilisateur() returns trigger language plpgsql security definer set search_path = public as $$
declare v_agence uuid := nullif(new.raw_app_meta_data->>'agence_id', '')::uuid;
begin
  insert into profils(id, email, prenom, nom, role, actif, telephone, agence_id)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'prenom', ''),
          coalesce(new.raw_user_meta_data->>'nom', ''),
          coalesce((new.raw_app_meta_data->>'role')::role_utilisateur, 'poseur'),
          (new.raw_app_meta_data ? 'role') and v_agence is not null,
          new.raw_user_meta_data->>'telephone',
          v_agence);
  return new;
end $$;

-- 3) Paramètres généraux = valeurs par défaut neutres, lecture seule (chaque adhérent règle les siens par agence)
update parametres set iban = null, bic = null, titulaire_compte = null, cgv = null, lien_paiement = null,
  email_expediteur = null, rapport_destinataires = '{}', rdv_actif = false, rdv_responsables = '{}',
  objectif_ca_annuel = 0, objectif_prudent = 0, objectif_ambitieux = 0, objectifs_commerciaux = '{}' where id = 1;
comment on table parametres is 'Valeurs par défaut communes (ProFusion Pilotage) — chaque adhérent a ses réglages dans parametres_agence';

-- 4) Identité de l'entreprise (nom, adresse, logo) lisible par tous les membres de la société, terrain compris
create or replace function identite_agence(p_agence uuid)
returns table (raison_sociale text, adresse text, telephone text, logo_url text)
language sql stable security definer set search_path = public as $$
  select pa.raison_sociale, pa.adresse, pa.telephone, pa.reglages->>'logo_url'
  from parametres_agence pa
  where pa.agence_id = p_agence and peut_voir_agence(p_agence)
$$;
revoke all on function identite_agence(uuid) from public, anon;
grant execute on function identite_agence(uuid) to authenticated;

-- 5) Logos des adhérents (publics : ils apparaissent dans les e-mails et l'espace client)
insert into storage.buckets (id, name, public) values ('logos', 'logos', true) on conflict (id) do nothing;
drop policy if exists logos_lecture on storage.objects;
create policy logos_lecture on storage.objects for select using (bucket_id = 'logos');
drop policy if exists logos_depot on storage.objects;
create policy logos_depot on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and est_direction() and meme_agence(((storage.foldername(name))[1])::uuid));
drop policy if exists logos_maj on storage.objects;
create policy logos_maj on storage.objects for update to authenticated
  using (bucket_id = 'logos' and est_direction() and meme_agence(((storage.foldername(name))[1])::uuid));

-- 6) Service d'envoi PROPRE à chaque adhérent : sa clé Brevo, rangée par agence, jamais lisible depuis l'appli
create table if not exists cles_agence (
  agence_id uuid primary key references agences(id) on delete cascade,
  brevo_api_key text,
  updated_at timestamptz not null default now()
);
alter table cles_agence enable row level security;  -- aucune règle : lecture réservée au serveur
revoke all on cles_agence from anon, authenticated;

create or replace function enregistrer_cle_service(p_nom text, p_valeur text, p_agence uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare a uuid := coalesce(p_agence, mon_agence());
begin
  if p_nom not in ('brevo_api_key') then raise exception 'Clé inconnue'; end if;
  if a is null or not (est_direction() and meme_agence(a)) then raise exception 'Réservé à la direction de la société'; end if;
  insert into cles_agence (agence_id, brevo_api_key, updated_at) values (a, nullif(trim(p_valeur), ''), now())
  on conflict (agence_id) do update set brevo_api_key = excluded.brevo_api_key, updated_at = now();
end $$;
revoke all on function enregistrer_cle_service(text, text, uuid) from public, anon;
grant execute on function enregistrer_cle_service(text, text, uuid) to authenticated;

drop function if exists cle_service_presente(text);
create or replace function cle_service_presente(p_nom text, p_agence uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select est_actif() and exists (select 1 from cles_agence k where k.agence_id = coalesce(p_agence, mon_agence())
    and meme_agence(k.agence_id) and k.brevo_api_key is not null)
$$;
revoke all on function cle_service_presente(text, uuid) from public, anon;
grant execute on function cle_service_presente(text, uuid) to authenticated;

-- Lecture de la clé d'une agence par les fonctions serveur uniquement
create or replace function cle_agence(p_agence uuid, p_nom text) returns text
language sql stable security definer set search_path = public as $$
  select case p_nom when 'brevo_api_key' then brevo_api_key end from cles_agence where agence_id = p_agence
$$;
revoke all on function cle_agence(uuid, text) from public, anon, authenticated;
grant execute on function cle_agence(uuid, text) to service_role;

-- 7) Fonctions LMS qui n'existaient que dans la base LMS (hors migrations)
create or replace function fusionner_evenements(p_garder uuid, p_retirer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r evenements;
begin
  if p_garder = p_retirer then return; end if;
  select * into r from evenements where id = p_retirer;
  if not found then return; end if;
  if (select agence_id from evenements where id = p_garder) is distinct from r.agence_id then return; end if;
  update comptes_rendus set evenement_id = p_garder where evenement_id = p_retirer;
  update commentaires set entite_id = p_garder where entite = 'evenement' and entite_id = p_retirer;
  update pieces_jointes set entite_id = p_garder where entite = 'evenement' and entite_id = p_retirer;
  update rappels_planning set evenement_id = p_garder where evenement_id = p_retirer and not exists (select 1 from rappels_planning x where x.evenement_id = p_garder and x.type = rappels_planning.type);
  delete from evenements where id = p_retirer;
  update evenements g set
    chantier_id = coalesce(g.chantier_id, r.chantier_id), client_id = coalesce(g.client_id, r.client_id), sav_id = coalesce(g.sav_id, r.sav_id),
    responsable_id = coalesce(g.responsable_id, r.responsable_id),
    equipe = (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(g.equipe, '{}') || coalesce(r.equipe, '{}')) x where x is not null and x is distinct from coalesce(g.responsable_id, r.responsable_id)),
    intervenants = case when coalesce(array_length(g.intervenants, 1), 0) = 0 then r.intervenants else g.intervenants end,
    adresse = coalesce(nullif(g.adresse, ''), r.adresse), instructions = coalesce(nullif(g.instructions, ''), r.instructions),
    source_externe = coalesce(g.source_externe, r.source_externe), ref_externe = coalesce(g.ref_externe, r.ref_externe),
    statut = case when g.statut = 'a_confirmer' and r.statut in ('prevu', 'en_cours', 'termine') then r.statut else g.statut end
  where g.id = p_garder;
end $$;
revoke all on function fusionner_evenements(uuid, uuid) from public, anon, authenticated;
grant execute on function fusionner_evenements(uuid, uuid) to service_role;

select cron.schedule('lms-geocodage', '*/10 * * * *', $$ select public.appeler_fonction_lms('geocodage', '{}'::jsonb) $$);

-- 8) Console ProFusion : qui peut ouvrir les accès, et l'état de l'accès de chaque adhérent
create table if not exists operateurs_console (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nom text not null,
  created_at timestamptz not null default now()
);
alter table operateurs_console enable row level security;  -- aucune règle : accès réservé au serveur

create table if not exists adherents_acces (
  societe_id uuid primary key references societes(id) on delete cascade,
  statut text not null default 'actif' check (statut in ('actif', 'suspendu')),
  formule text check (formule in ('decouverte', 'essor', 'premium')),
  reference_connect text unique,     -- identifiant de l'adhérent dans ProFusion Connect
  contact_email text,
  ouvert_le timestamptz not null default now(),
  ouvert_par uuid references auth.users(id),
  suspendu_le timestamptz,
  note text
);
alter table adherents_acces enable row level security;  -- aucune règle : accès réservé au serveur

-- Usage par adhérent, SANS aucune donnée client ni chiffre : comptes, dernière connexion, volumes d'activité
create or replace function usage_adherents()
returns table (societe_id uuid, societe text, statut text, formule text, reference_connect text, contact_email text, ouvert_le timestamptz,
               comptes_actifs int, derniere_connexion timestamptz, dossiers_30j int, evenements_30j int)
language sql stable security definer set search_path = public, auth as $$
  select s.id, s.nom, coalesce(aa.statut, 'actif'), aa.formule, aa.reference_connect, aa.contact_email, coalesce(aa.ouvert_le, s.created_at),
    (select count(*) from profils p join agences a on a.id = p.agence_id where a.societe_id = s.id and p.actif)::int,
    (select max(u.last_sign_in_at) from auth.users u join profils p on p.id = u.id join agences a on a.id = p.agence_id where a.societe_id = s.id),
    (select count(*) from chantiers c join agences a on a.id = c.agence_id where a.societe_id = s.id and c.created_at > now() - interval '30 days')::int,
    (select count(*) from evenements e join agences a on a.id = e.agence_id where a.societe_id = s.id and e.created_at > now() - interval '30 days')::int
  from societes s left join adherents_acces aa on aa.societe_id = s.id
  order by s.nom
$$;
revoke all on function usage_adherents() from public, anon, authenticated;
grant execute on function usage_adherents() to service_role;

-- 9) Secret d'appel interne (planification -> fonctions serveur) propre à cette base
select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'lms_cron_secret', 'Secret des appels planifiés ProFusion Pilotage')
where not exists (select 1 from vault.secrets where name = 'lms_cron_secret');
