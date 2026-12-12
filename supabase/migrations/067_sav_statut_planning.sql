-- Le statut du SAV suit son rendez-vous : confirmé au planning → « Programmé » ; plus aucun rendez-vous → « À programmer »
create or replace function tg_sav_suit_planning() returns trigger language plpgsql security definer set search_path = public as $$
declare v_sav uuid := coalesce(new.sav_id, old.sav_id);
begin
  if v_sav is null then return coalesce(new, old); end if;
  if exists (select 1 from evenements where sav_id = v_sav and statut in ('prevu', 'en_cours')) then
    update sav set statut = 'programmee' where id = v_sav and statut in ('nouveau', 'a_analyser', 'attente_fournisseur', 'piece_commandee', 'a_programmer');
  elsif not exists (select 1 from evenements where sav_id = v_sav and statut in ('prevu', 'en_cours', 'termine')) then
    update sav set statut = 'a_programmer' where id = v_sav and statut = 'programmee';
  end if;
  if tg_op = 'UPDATE' and old.sav_id is not null and old.sav_id is distinct from new.sav_id
     and not exists (select 1 from evenements where sav_id = old.sav_id and statut in ('prevu', 'en_cours', 'termine')) then
    update sav set statut = 'a_programmer' where id = old.sav_id and statut = 'programmee';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists sav_suit_planning on evenements;
create trigger sav_suit_planning after insert or update of statut, sav_id or delete on evenements for each row execute function tg_sav_suit_planning();
update sav s set statut = 'programmee' where statut in ('nouveau', 'a_analyser', 'a_programmer') and exists (select 1 from evenements e where e.sav_id = s.id and e.statut in ('prevu', 'en_cours'));
