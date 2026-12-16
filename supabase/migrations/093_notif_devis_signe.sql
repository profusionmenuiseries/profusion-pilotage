-- Notification (cloche + push) à la direction de l'agence et au commercial quand un devis vient d'être signé
create or replace function public.tg_chantier_signe_notif()
returns trigger language plpgsql security definer set search_path = public as $$
declare u uuid; cl text; signe_avant boolean;
begin
  if new.etape is null or new.etape in ('prospect','devis','perdu') then return null; end if;
  signe_avant := tg_op = 'UPDATE' and old.etape not in ('prospect','devis','perdu');
  if signe_avant then return null; end if;
  -- seulement les signatures récentes (pas l'historique repris lors d'un import)
  if coalesce(new.date_signature, current_date) < current_date - 3 then return null; end if;
  select trim(concat_ws(' ', civilite, prenom, nom)) into cl from clients where id = new.client_id;
  for u in select g from gestionnaires_agence(new.agence_id) g union select new.commercial_id where new.commercial_id is not null loop
    perform notifier_une_fois(u, 'Devis signé : ' || coalesce(nullif(cl, ''), new.numero),
      concat_ws(' · ', new.numero, nullif(new.intitule, ''), case when coalesce(new.prix_vente_ht, 0) > 0 then to_char(new.prix_vente_ht, 'FM999G999G990') || ' € HT' end),
      '/chantiers/' || new.id);
  end loop;
  return null;
end $$;
revoke execute on function public.tg_chantier_signe_notif() from public, anon, authenticated;
drop trigger if exists chantier_signe_notif on chantiers;
create trigger chantier_signe_notif after insert or update of etape on chantiers for each row execute function public.tg_chantier_signe_notif();
