-- Automatismes : relances devis J+3 / J+7, acomptes non payés, stock bas, SAV attribué au technicien le plus proche.
-- Toutes les notifications restent dans la société (agence) concernée.
create or replace function gestionnaires_agence(p_agence uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from profils where actif and role in ('direction','responsable','administration') and agence_id = p_agence
$$;

create or replace function notifier_une_fois(p_user uuid, p_titre text, p_message text, p_lien text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  if exists (select 1 from notifications where user_id = p_user and titre = p_titre and coalesce(message,'') = coalesce(p_message,'') and created_at > now() - interval '20 hours') then return; end if;
  insert into notifications(user_id, titre, message, lien) values (p_user, p_titre, p_message, p_lien);
end $$;

create or replace function automatismes_quotidiens()
returns jsonb language plpgsql security definer set search_path = public as $$
declare d record; c record; u uuid; nb_dev int := 0; nb_ac int := 0; nb_st int := 0; jours int;
begin
  for d in select * from demandes where statut = 'devis_envoye'
             and ((coalesce(derniere_activite, created_at) at time zone 'Europe/Paris')::date in (current_date - 3, current_date - 7)) loop
    jours := current_date - (coalesce(d.derniere_activite, d.created_at) at time zone 'Europe/Paris')::date;
    for u in select distinct coalesce(d.commercial_id, g) from gestionnaires_agence(d.agence_id) g loop
      perform notifier_une_fois(u, 'Devis à relancer (J+' || jours || ')',
        trim(coalesce(d.prenom,'') || ' ' || coalesce(d.nom,'')) || coalesce(' · ' || to_char(d.montant_ht, 'FM999G999') || ' € HT', '') || coalesce(' · ' || d.telephone, ''), '/demandes');
    end loop;
    nb_dev := nb_dev + 1;
  end loop;
  for c in select ch.id, ch.numero, ch.agence_id, ch.commercial_id, ch.date_signature, cl.nom, cl.prenom
             from chantiers ch left join clients cl on cl.id = ch.client_id
            where ch.archive_le is null and ch.etape in ('devis_signe','metrage','commande')
              and ch.date_signature in (current_date - 7, current_date - 14)
              and exists (select 1 from jsonb_array_elements(coalesce(ch.revelhome->'reglements','[]')) x where x->>'statut' ~* 'demand|attente')
              and not exists (select 1 from jsonb_array_elements(coalesce(ch.revelhome->'reglements','[]')) x where x->>'statut' ilike 'pay%') loop
    for u in select g from gestionnaires_agence(c.agence_id) g union select c.commercial_id loop
      perform notifier_une_fois(u, 'Acompte non payé', trim(coalesce(c.prenom,'') || ' ' || coalesce(c.nom,'')) || ' · ' || c.numero || ' · signé le ' || to_char(c.date_signature, 'DD/MM'), '/chantiers/' || c.id);
    end loop;
    nb_ac := nb_ac + 1;
  end loop;
  for c in select * from stock_articles where actif and seuil_alerte > 0 and quantite <= seuil_alerte loop
    for u in select gestionnaires_agence(c.agence_id) loop
      perform notifier_une_fois(u, 'Stock bas', coalesce(c.designation, c.reference) || ' : ' || c.quantite || ' ' || coalesce(c.unite,'') || ' (seuil ' || c.seuil_alerte || ')', '/stock');
    end loop;
    nb_st := nb_st + 1;
  end loop;
  return jsonb_build_object('devis', nb_dev, 'acomptes', nb_ac, 'stock', nb_st);
end $$;

create or replace function rappels_quotidiens()
returns void language plpgsql security definer set search_path = public as $$
declare e record; u uuid;
begin
  for e in select * from evenements where statut = 'prevu'
           and (debut at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date + 1 loop
    foreach u in array array_append(e.equipe, e.responsable_id) loop
      if u is not null then
        insert into notifications(user_id, titre, message, lien)
        values (u, 'Prévu demain', e.titre || ' à ' || to_char(e.debut at time zone 'Europe/Paris', 'HH24:MI'), '/planning');
      end if;
    end loop;
  end loop;
  for e in select f.numero, f.date_echeance, c.numero as ch, c.id as cid, c.agence_id from factures f join chantiers c on c.id = f.chantier_id
           where f.date_echeance = current_date + 3
             and f.montant_ttc > coalesce((select sum(montant_ttc) from encaissements where facture_id = f.id), 0) + 0.01 loop
    insert into notifications(user_id, titre, message, lien)
    select id, 'Facture à échéance dans 3 jours', coalesce(e.numero, 'Facture') || ' — ' || e.ch, '/chantiers/' || e.cid
    from profils where actif and (role = 'direction' or acces_chiffres) and agence_id = e.agence_id;
  end loop;
end $$;

create or replace function tg_sav_attribution()
returns trigger language plpgsql security definer set search_path = public as $$
declare meilleur uuid; dist numeric;
begin
  if new.assigne_a is not null or new.lat is null or new.lng is null then return new; end if;
  select x.uid, x.km into meilleur, dist from (
    select u.uid, min(6371 * 2 * asin(sqrt(power(sin(radians(e.lat - new.lat) / 2), 2) + cos(radians(new.lat)) * cos(radians(e.lat)) * power(sin(radians(e.lng - new.lng) / 2), 2)))) km
      from evenements e
      cross join lateral unnest(array_append(coalesce(e.equipe, '{}'), e.responsable_id)) u(uid)
      join profils p on p.id = u.uid and p.actif and p.role in ('poseur','sous_traitant','metreur') and p.agence_id = new.agence_id
     where e.lat is not null and e.statut <> 'annule' and e.agence_id = new.agence_id
       and e.debut between now() - interval '1 day' and now() + interval '10 days'
     group by u.uid) x
   order by x.km limit 1;
  if meilleur is not null and dist < 40 then
    new.assigne_a := meilleur;
    perform notifier_une_fois(meilleur, 'SAV attribué', coalesce(new.numero,'SAV') || ' · ' || coalesce(new.client_nom,'') || ' · ' || coalesce(new.produit,'') || ' (à ' || round(dist) || ' km de vos chantiers)', '/sav/' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists sav_attribution on sav;
create trigger sav_attribution before insert or update of lat, lng on sav for each row execute function tg_sav_attribution();

select cron.unschedule('lms-automatismes') where exists (select 1 from cron.job where jobname = 'lms-automatismes');
select cron.schedule('lms-automatismes', '30 6 * * *', $$ select public.automatismes_quotidiens() $$);
revoke execute on function automatismes_quotidiens() from public, anon, authenticated;
revoke execute on function notifier_une_fois(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function gestionnaires_agence(uuid) from public, anon;
