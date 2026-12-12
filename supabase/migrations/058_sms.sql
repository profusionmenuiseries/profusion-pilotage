-- SMS : traçage dans les relances + rappel SMS automatique la veille des rendez-vous
alter table relances drop constraint if exists relances_type_check;
alter table relances add constraint relances_type_check check (type in ('envoi_devis', 'devis', 'paiement', 'message', 'sms', 'rappel_rdv'));
alter table relances drop constraint if exists relances_canal_check;
alter table relances add constraint relances_canal_check check (canal in ('email', 'notification', 'tache', 'sms'));
select cron.unschedule('lms-rappels-sms') where exists (select 1 from cron.job where jobname = 'lms-rappels-sms');
select cron.schedule('lms-rappels-sms', '0 16 * * *', $$ select public.appeler_fonction_lms('messages-sortants', '{"action":"rappels"}'::jsonb) $$);
