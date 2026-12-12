-- ProFusion Pilotage — double authentification (MFA) obligatoire pour les comptes à privilèges
-- Comptes concernés : dirigeants (role direction), toute personne ayant accès aux chiffres, opérateurs de la console ProFusion.
-- Appliqué DANS LA BASE : sans session validée par un 2e facteur (jeton « aal2 »), ces comptes ne lisent ni n'écrivent rien,
-- sauf leur propre fiche (nécessaire pour afficher l'écran d'activation).

create or replace function mfa_requis() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'direction' or acces_chiffres or admin_reseau from profils where id = auth.uid()), false)
      or exists (select 1 from operateurs_console where user_id = auth.uid())
$$;

create or replace function mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' or not mfa_requis()
$$;

-- 1) Les fonctions de droits renvoient « non » tant que le 2e facteur n'est pas validé
--    (elles sont aussi utilisées par les vues financières, qui contournent les politiques des tables)
do $$
declare f record;
begin
  for f in select p.oid, p.proname, pg_get_function_arguments(p.oid) args, p.prorettype::regtype::text rt, p.prosrc
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
           where p.proname in ('est_actif', 'meme_agence', 'voit_chiffres', 'peut_tout_voir', 'mon_role', 'est_direction', 'est_reseau', 'peut_voir_agence', 'voit_agence')
             and p.prosrc not like '%mfa_ok()%'
  loop
    execute format('create or replace function public.%I(%s) returns %s language sql stable security definer set search_path = public as %L',
      f.proname, f.args, f.rt,
      case when f.rt = 'boolean' then 'select public.mfa_ok() and coalesce((' || f.prosrc || '), false)'
           else 'select case when public.mfa_ok() then (' || f.prosrc || ') end' end);
  end loop;
end $$;

-- 2) Filet de sécurité : politique restrictive sur toutes les tables protégées
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
           where c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists mfa_obligatoire on public.%I', t.relname);
    if t.relname = 'profils' then
      execute 'create policy mfa_obligatoire on public.profils as restrictive for all to authenticated using (id = auth.uid() or public.mfa_ok()) with check (public.mfa_ok())';
    else
      execute format('create policy mfa_obligatoire on public.%I as restrictive for all to authenticated using (public.mfa_ok()) with check (public.mfa_ok())', t.relname);
    end if;
  end loop;
end $$;

-- 3) L'appli sait si le compte doit activer / valider la double authentification
create or replace function etat_mfa() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('requis', mfa_requis(), 'valide', coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
$$;
revoke execute on function mfa_requis(), mfa_ok(), etat_mfa() from public, anon;
grant execute on function mfa_requis(), mfa_ok(), etat_mfa() to authenticated;
