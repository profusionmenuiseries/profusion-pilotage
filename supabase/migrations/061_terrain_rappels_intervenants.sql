-- Rapport de fin de chantier : points de contrôle cochés par le poseur, solde
alter table comptes_rendus add column if not exists checklist jsonb;
alter table comptes_rendus add column if not exists solde text;

-- Intervenants sans compte (sous-traitants, artisans, intérimaires…) : planifiables, prévenus par SMS
create table if not exists intervenants_externes (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid references agences(id) on delete cascade,
  prenom text,
  nom text not null,
  entreprise text,
  metier text,
  telephone text,
  email text,
  notes text,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);
create or replace function tg_intervenant_agence() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.agence_id is null then select agence_id into new.agence_id from profils where id = auth.uid(); end if;
  return new;
end $$;
drop trigger if exists intervenants_agence on intervenants_externes;
create trigger intervenants_agence before insert on intervenants_externes for each row execute function tg_intervenant_agence();
alter table intervenants_externes enable row level security;
drop policy if exists intervenants_lire on intervenants_externes;
create policy intervenants_lire on intervenants_externes for select using (est_actif() and meme_agence(agence_id));
drop policy if exists intervenants_ecrire on intervenants_externes;
create policy intervenants_ecrire on intervenants_externes for all
  using (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'))
  with check (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'));
grant select, insert, update, delete on intervenants_externes to authenticated;

-- Rappels de planning : 1 h avant, 30 min avant, et 30 min avant la fin d'un chantier (consignes de fin)
create table if not exists rappels_planning (
  evenement_id uuid not null references evenements(id) on delete cascade,
  type text not null,
  envoye_le timestamptz not null default now(),
  primary key (evenement_id, type)
);
alter table rappels_planning enable row level security;

create or replace function rappels_planning_envoyer() returns void language plpgsql security definer set search_path = public as $$
declare e record; u uuid; t text; titre text; msg text; lien text; heure text; adr text; ie record;
begin
  for e in select * from evenements
           where statut in ('prevu', 'en_cours') and coalesce(est_demo, false) = false
             and ((debut > now() and debut <= now() + interval '62 minutes') or (fin > now() and fin <= now() + interval '32 minutes')) loop
    heure := to_char(e.debut at time zone 'Europe/Paris', 'HH24:MI');
    adr := coalesce(nullif(e.adresse, ''), '');
    lien := case when e.chantier_id is not null then '/chantiers/' || e.chantier_id when e.sav_id is not null then '/sav/' || e.sav_id else '/planning' end;
    foreach t in array array['h1', 'm30', 'fin'] loop
      continue when t = 'h1' and not (e.debut > now() + interval '32 minutes' and e.debut <= now() + interval '62 minutes');
      continue when t = 'm30' and not (e.debut > now() and e.debut <= now() + interval '32 minutes');
      continue when t = 'fin' and not (e.categorie::text in ('pose', 'finition', 'metrage', 'sav', 'depannage') and e.fin > now() and e.fin <= now() + interval '32 minutes'
                                       -- chantier sur plusieurs jours : la consigne arrive le dernier jour seulement
                                       and e.debut < now());
      continue when exists (select 1 from rappels_planning where evenement_id = e.id and type = t);
      insert into rappels_planning(evenement_id, type) values (e.id, t);
      if t = 'h1' then titre := 'Dans 1 heure : ' || e.titre; msg := 'Rendez-vous à ' || heure || case when adr <> '' then ', ' || adr else '' end;
      elsif t = 'm30' then titre := 'Dans 30 minutes : ' || e.titre; msg := 'Rappel : ' || heure || case when adr <> '' then ', ' || adr else '' end;
      elsif e.categorie = 'metrage' then titre := 'Fin du métré dans 30 min'; msg := 'Validez chaque position, faites signer le métré au client et estimez le temps de pose.';
      else titre := 'Fin de chantier dans 30 min';
        msg := 'Faites signer la fin de chantier au client, récupérez le solde, nettoyez, prenez les photos et envoyez votre rapport.';
      end if;
      foreach u in array array_append(coalesce(e.equipe, '{}'), e.responsable_id) loop
        if u is not null then insert into notifications(user_id, titre, message, lien) values (u, titre, msg, lien); end if;
      end loop;
      -- Intervenants sans compte : SMS (1 h avant uniquement)
      if t = 'h1' and coalesce(array_length(e.intervenants, 1), 0) > 0 then
        for ie in select * from intervenants_externes x where x.actif and x.telephone is not null
                  and trim(concat_ws(' ', x.prenom, x.nom)) = any(e.intervenants) loop
          perform appeler_fonction_lms('messages-sortants', jsonb_build_object('action', 'sms_serveur', 'agence_id', e.agence_id, 'a', ie.telephone,
            'texte', 'Rappel : ' || e.titre || ' à ' || heure || case when adr <> '' then ', ' || adr else '' end || '.'));
        end loop;
      end if;
    end loop;
  end loop;
end $$;

select cron.unschedule('lms-rappels-planning') where exists (select 1 from cron.job where jobname = 'lms-rappels-planning');
select cron.schedule('lms-rappels-planning', '*/5 * * * *', $$ select public.rappels_planning_envoyer() $$);
