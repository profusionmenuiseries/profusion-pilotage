-- 918 — Branchement de l'API publique Revel'Home (15/12/2026)
-- Suivi de la synchronisation par société (jamais la clé) + synchronisation automatique toutes les heures.
alter table connexions_agence add column if not exists synchro_depuis   timestamptz;  -- plus récente modification Revel'Home reçue
alter table connexions_agence add column if not exists derniere_synchro timestamptz;
alter table connexions_agence add column if not exists bilan_synchro    jsonb;

-- État des connexions de la société, SANS la clé (ajout des informations de synchronisation)
drop function if exists etat_connexions(uuid);
create function etat_connexions(p_agence uuid default null)
returns table (service text, identifiant text, fin_cle text, statut text, dernier_test timestamptz, message text, maj_le timestamptz,
               derniere_synchro timestamptz, bilan_synchro jsonb)
language sql stable security definer set search_path = public as $$
  select c.service, c.identifiant, c.fin_cle, c.statut, c.dernier_test, c.message, c.maj_le, c.derniere_synchro, c.bilan_synchro
  from connexions_agence c
  where mfa_ok() and est_direction() and c.agence_id = coalesce(p_agence, mon_agence()) and meme_agence(c.agence_id)
$$;
revoke all on function etat_connexions(uuid) from public, anon;
grant execute on function etat_connexions(uuid) to authenticated;

-- Nouvelle clé enregistrée : la synchronisation repart de zéro (historique complet de la nouvelle organisation)
create or replace function tg_connexion_cle_changee() returns trigger language plpgsql as $$
begin
  if new.secret_id is distinct from old.secret_id or new.fin_cle is distinct from old.fin_cle then
    new.synchro_depuis := null; new.derniere_synchro := null; new.bilan_synchro := null;
  end if;
  return new;
end $$;
drop trigger if exists connexion_cle_changee on connexions_agence;
create trigger connexion_cle_changee before update on connexions_agence for each row execute function tg_connexion_cle_changee();

-- Toutes les heures : chaque société dont la connexion Revel'Home fonctionne
select cron.unschedule('revelhome-synchro') where exists (select 1 from cron.job where jobname = 'revelhome-synchro');
select cron.schedule('revelhome-synchro', '17 * * * *', $$ select public.appeler_fonction_lms('revelhome', '{"action":"toutes"}'::jsonb) $$);
