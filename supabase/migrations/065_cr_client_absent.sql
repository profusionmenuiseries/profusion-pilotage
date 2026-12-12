-- Rapport de fin de chantier : client absent ou solde non récupéré → le bureau est prévenu
create or replace function tg_cr_suite_bureau() returns trigger language plpgsql security definer set search_path = public as $$
declare v_num text; v_lien text; v_msg text;
begin
  if coalesce((new.checklist->>'client_absent')::boolean, false) or new.solde = 'non_recupere' then
    select numero into v_num from chantiers where id = new.chantier_id;
    v_lien := case when new.chantier_id is not null then '/chantiers/' || new.chantier_id else '/comptes-rendus' end;
    v_msg := concat_ws(' et ',
      case when coalesce((new.checklist->>'client_absent')::boolean, false) then 'fin de chantier à faire signer (client absent, photos jointes)' end,
      case when new.solde = 'non_recupere' then 'solde non récupéré' end);
    insert into notifications(user_id, titre, message, lien)
    select distinct p.id, 'Chantier terminé' || coalesce(' — ' || v_num, ''), v_msg, v_lien
    from profils p
    where p.actif and (p.id = (select responsable_id from chantiers where id = new.chantier_id)
       or (p.role = 'direction' and p.agence_id = new.agence_id));
  end if;
  return new;
end $$;
drop trigger if exists cr_suite_bureau on comptes_rendus;
create trigger cr_suite_bureau after insert on comptes_rendus for each row execute function tg_cr_suite_bureau();
