-- Un rapport d'intervention lié à un SAV remplit la fiche SAV (date, heures, technicien, compte rendu).
create or replace function tg_cr_vers_sav()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sav_id is null then return new; end if;
  update sav set
    date_intervention = coalesce(date_intervention, new.date_intervention),
    heures = coalesce(nullif(heures, 0), 0) + coalesce(new.heures, 0),
    assigne_a = coalesce(assigne_a, new.auteur_id),
    compte_rendu = concat_ws(E'\n\n', nullif(compte_rendu, ''),
      to_char(new.date_intervention, 'DD/MM/YYYY') || ' — ' || coalesce((select trim(coalesce(prenom,'') || ' ' || coalesce(nom,'')) from profils where id = new.auteur_id), '') || E' :\n' || new.travaux_realises
      || case when coalesce(trim(new.reste_a_faire), '') <> '' then E'\nReste à faire : ' || new.reste_a_faire else '' end)
  where id = new.sav_id;
  return new;
end $$;
drop trigger if exists cr_vers_sav on comptes_rendus;
create trigger cr_vers_sav after insert on comptes_rendus for each row execute function tg_cr_vers_sav();

-- Rattrapage des rapports SAV déjà envoyés
update sav s set
  date_intervention = coalesce(s.date_intervention, x.d),
  heures = case when coalesce(s.heures, 0) = 0 then x.h else s.heures end,
  assigne_a = coalesce(s.assigne_a, x.auteur),
  compte_rendu = coalesce(nullif(s.compte_rendu, ''), x.txt)
from (
  select cr.sav_id, min(cr.date_intervention) d, sum(coalesce(cr.heures, 0)) h,
         (array_agg(cr.auteur_id order by cr.created_at desc))[1] auteur,
         string_agg(to_char(cr.date_intervention, 'DD/MM/YYYY') || ' — ' || coalesce(trim(coalesce(p.prenom,'') || ' ' || coalesce(p.nom,'')), '') || E' :\n' || cr.travaux_realises, E'\n\n' order by cr.created_at) txt
  from comptes_rendus cr left join profils p on p.id = cr.auteur_id
  where cr.sav_id is not null group by cr.sav_id
) x where x.sav_id = s.id;
