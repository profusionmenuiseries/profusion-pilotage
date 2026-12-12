-- E-mails automatiques aux clients : accusé de réception d'un SAV, point d'avancement du lundi matin
alter table relances drop constraint if exists relances_type_check;
alter table relances add constraint relances_type_check check (type in ('envoi_devis', 'devis', 'paiement', 'message', 'sms', 'rappel_rdv', 'sav_accuse', 'suivi_hebdo'));
create or replace function tg_sav_accuse() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.est_demo, false) = false then
    perform appeler_fonction_lms('messages-sortants', jsonb_build_object('action', 'sav_accuse', 'sav_id', new.id));
  end if;
  return new;
end $$;
drop trigger if exists sav_accuse on sav;
create trigger sav_accuse after insert on sav for each row execute function tg_sav_accuse();
-- Lundi 6 h 30 UTC (7 h 30 en hiver, 8 h 30 en été à Paris)
select cron.unschedule('lms-suivi-hebdo') where exists (select 1 from cron.job where jobname = 'lms-suivi-hebdo');
select cron.schedule('lms-suivi-hebdo', '30 6 * * 1', $$ select public.appeler_fonction_lms('messages-sortants', '{"action":"suivi_hebdo"}'::jsonb) $$);
