-- 911 — Lien d'abonnement à l'agenda (Google Agenda, Outlook, iPhone) : flux iCalendar personnel, en lecture seule.
-- Sécurité :
--   * le lien contient un jeton aléatoire de 256 bits ; la base n'en garde que l'empreinte SHA-256 (jamais le jeton) ;
--   * un lien par utilisateur, révocable à tout moment (en recréer un rend l'ancien inutilisable) ;
--   * le flux ne contient QUE les interventions où la personne est affectée, de sa société, sur une fenêtre limitée,
--     sans aucun montant ; un compte désactivé ne reçoit plus rien ;
--   * le tableau n'est lisible par personne depuis le navigateur : tout passe par des fonctions contrôlées.
create table if not exists public.liens_agenda (
  user_id uuid primary key references auth.users(id) on delete cascade,
  agence_id uuid references public.agences(id) on delete cascade,
  jeton_empreinte text not null unique,
  cree_le timestamptz not null default now(),
  dernier_acces timestamptz,
  acces integer not null default 0
);
alter table public.liens_agenda enable row level security;
revoke all on public.liens_agenda from anon, authenticated;
-- Aucune politique permissive : aucun accès direct. Politiques restrictives du projet ajoutées par principe.
drop policy if exists cloisonnement_vue on public.liens_agenda;
create policy cloisonnement_vue on public.liens_agenda as restrictive for select using (dans_vue(agence_id));
drop policy if exists mfa_obligatoire on public.liens_agenda;
create policy mfa_obligatoire on public.liens_agenda as restrictive for all using (mfa_ok()) with check (mfa_ok());

-- État du lien de l'utilisateur connecté (sans le jeton)
create or replace function public.lien_agenda_etat()
returns table (actif boolean, cree_le timestamptz, dernier_acces timestamptz)
language sql stable security definer set search_path = public as $$
  select true, l.cree_le, l.dernier_acces from liens_agenda l where l.user_id = auth.uid() and est_actif()
$$;

-- Crée (ou remplace) le lien de l'utilisateur connecté ; renvoie le jeton UNE SEULE FOIS
create or replace function public.creer_lien_agenda()
returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_jeton text := encode(extensions.gen_random_bytes(32), 'hex');
  v_agence uuid;
begin
  if auth.uid() is null or not est_actif() then raise exception 'Accès refusé'; end if;
  select agence_id into v_agence from profils where id = auth.uid();
  insert into liens_agenda(user_id, agence_id, jeton_empreinte)
  values (auth.uid(), v_agence, encode(extensions.digest(v_jeton, 'sha256'), 'hex'))
  on conflict (user_id) do update set jeton_empreinte = excluded.jeton_empreinte, agence_id = excluded.agence_id,
    cree_le = now(), dernier_acces = null, acces = 0;
  return v_jeton;
end $$;

create or replace function public.revoquer_lien_agenda()
returns void
language sql volatile security definer set search_path = public as $$
  delete from liens_agenda where user_id = auth.uid()
$$;

-- Lecture du flux (appelée uniquement par la fonction serveur « agenda », avec la clé de service)
create or replace function public.evenements_agenda(p_jeton text)
returns table (id uuid, titre text, categorie text, debut timestamptz, fin timestamptz, adresse text, statut text, maj timestamptz, societe text)
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_lien liens_agenda;
begin
  if p_jeton is null or p_jeton !~ '^[a-f0-9]{64}$' then return; end if;
  select * into v_lien from liens_agenda where jeton_empreinte = encode(extensions.digest(p_jeton, 'sha256'), 'hex');
  if not found then return; end if;
  -- Compte désactivé ou changé de société : plus rien
  if not exists (select 1 from profils p where p.id = v_lien.user_id and p.actif and p.agence_id is not distinct from v_lien.agence_id) then return; end if;
  update liens_agenda set dernier_acces = now(), acces = acces + 1 where user_id = v_lien.user_id;
  return query
    select e.id, e.titre, e.categorie::text, e.debut, e.fin, coalesce(e.geo_adresse, e.adresse), e.statut, e.updated_at, a.nom
    from evenements e
    left join agences a on a.id = e.agence_id
    where e.agence_id is not distinct from v_lien.agence_id
      and (e.responsable_id = v_lien.user_id or v_lien.user_id = any(coalesce(e.equipe, '{}')))
      and coalesce(e.statut, '') <> 'annule'
      and e.debut >= now() - interval '60 days'
      and e.debut <  now() + interval '180 days'
    order by e.debut
    limit 1000;
end $$;

revoke all on function public.lien_agenda_etat() from public, anon;
revoke all on function public.creer_lien_agenda() from public, anon;
revoke all on function public.revoquer_lien_agenda() from public, anon;
revoke all on function public.evenements_agenda(text) from public, anon, authenticated;
grant execute on function public.lien_agenda_etat() to authenticated;
grant execute on function public.creer_lien_agenda() to authenticated;
grant execute on function public.revoquer_lien_agenda() to authenticated;
grant execute on function public.evenements_agenda(text) to service_role;
