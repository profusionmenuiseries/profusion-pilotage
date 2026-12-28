-- 920 (28/12/2026) : e-mails et SMS envoyés par le compte d'envoi du réseau ProFusion (plus d'abonnement Brevo chez l'adhérent).
-- Clé Brevo et adresse d'expédition du réseau : dans le coffre (noms 'brevo_api_key' et 'expediteur_reseau'), saisies par un
-- opérateur dans la Console, jamais relisibles. Consommation comptée par société et par mois (suivi, aucun blocage).

create table if not exists public.envois_reseau (
  agence_id uuid not null references public.agences(id) on delete cascade,
  mois date not null,
  emails integer not null default 0,
  sms integer not null default 0,
  primary key (agence_id, mois)
);
alter table public.envois_reseau enable row level security;
-- Aucune lecture ni écriture directe depuis l'appli : uniquement les fonctions serveur (service_role)
revoke all on public.envois_reseau from anon, authenticated;
drop policy if exists cloisonnement_vue on public.envois_reseau;
create policy cloisonnement_vue on public.envois_reseau as restrictive for select to authenticated using (dans_vue(agence_id));

create or replace function public.compter_envoi(p_agence uuid, p_canal text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_canal not in ('email', 'sms') then raise exception 'Canal inconnu'; end if;
  insert into envois_reseau (agence_id, mois, emails, sms)
  values (p_agence, date_trunc('month', now() at time zone 'Europe/Paris')::date, (p_canal = 'email')::int, (p_canal = 'sms')::int)
  on conflict (agence_id, mois) do update set emails = envois_reseau.emails + excluded.emails, sms = envois_reseau.sms + excluded.sms;
end $$;
revoke execute on function public.compter_envoi(uuid, text) from public, anon, authenticated;

-- Réglage du compte d'envoi du réseau (Console, opérateurs) : seuls ces deux noms, valeur jamais renvoyée
create or replace function public.enregistrer_secret_reseau(p_nom text, p_valeur text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare v uuid;
begin
  if p_nom not in ('brevo_api_key', 'expediteur_reseau') then raise exception 'Réglage non autorisé'; end if;
  if coalesce(trim(p_valeur), '') = '' then raise exception 'Valeur vide'; end if;
  select id into v from vault.secrets where name = p_nom;
  if v is null then perform vault.create_secret(trim(p_valeur), p_nom);
  else perform vault.update_secret(v, trim(p_valeur), p_nom); end if;
end $$;
revoke execute on function public.enregistrer_secret_reseau(text, text) from public, anon, authenticated;

-- État du compte d'envoi du réseau, sans la clé : branché ou non, et l'adresse d'expédition (non secrète)
create or replace function public.etat_envoi_reseau()
returns jsonb language sql stable security definer set search_path = public, vault as $$
  select jsonb_build_object(
    'cle', exists (select 1 from vault.secrets where name = 'brevo_api_key'),
    'expediteur', (select decrypted_secret from vault.decrypted_secrets where name = 'expediteur_reseau'))
$$;
revoke execute on function public.etat_envoi_reseau() from public, anon, authenticated;
