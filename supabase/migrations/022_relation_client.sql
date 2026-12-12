-- 022 — Suivi de lecture, relances automatiques (devis et paiements), e-mails de messagerie

create table if not exists consultations_client (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  type text not null check (type in ('espace', 'document')),
  piece_jointe_id uuid references pieces_jointes(id) on delete set null,
  document_nom text,
  ip text, navigateur text,
  created_at timestamptz not null default now()
);
create index if not exists consultations_chantier on consultations_client(chantier_id, created_at desc);
alter table consultations_client enable row level security;
create policy consultations_lecture on consultations_client for select to authenticated using (chantier_finance_visible(chantier_id));
grant select on consultations_client to authenticated;

create table if not exists relances (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid references chantiers(id) on delete cascade,
  facture_id uuid references factures(id) on delete cascade,
  type text not null check (type in ('envoi_devis', 'devis', 'paiement', 'message')),
  canal text not null check (canal in ('email', 'notification', 'tache')),
  destinataire text,
  envoye boolean not null default false,
  detail text,
  auteur_id uuid references profils(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists relances_chantier on relances(chantier_id, created_at desc);
alter table relances enable row level security;
create policy relances_lecture on relances for select to authenticated
  using (case when type = 'paiement' then voit_chiffres() else chantier_finance_visible(chantier_id) end);
grant select on relances to authenticated;

-- Marque le devis comme envoyé (et active l'espace client) : point de départ des relances automatiques
create or replace function marquer_devis_envoye(p_chantier uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  v := activer_espace_client(p_chantier);
  update chantiers set devis_envoye_le = coalesce(devis_envoye_le, now()) where id = p_chantier;
  return v;
end $$;
grant execute on function marquer_devis_envoye(uuid) to authenticated;

-- Un message de l'équipe au client déclenche un e-mail de notification au client (si l'e-mail est configuré)
create or replace function tg_message_vers_client() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.de_client then
    perform appeler_fonction_lms('relances', jsonb_build_object('action', 'message', 'id', new.id));
  end if;
  return new;
end $$;
create trigger message_vers_client after insert on messages_client for each row execute function tg_message_vers_client();

-- Rappels de factures : aux administrateurs (et plus à tout le service administratif)
create or replace function rappels_quotidiens() returns void language plpgsql security definer set search_path = public as $$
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
  for e in select f.numero, f.date_echeance, c.numero as ch, c.id as cid from factures f join chantiers c on c.id = f.chantier_id
           where f.date_echeance = current_date + 3
             and f.montant_ttc > coalesce((select sum(montant_ttc) from encaissements where facture_id = f.id), 0) + 0.01 loop
    insert into notifications(user_id, titre, message, lien)
    select id, 'Facture à échéance dans 3 jours', coalesce(e.numero, 'Facture') || ' — ' || e.ch, '/chantiers/' || e.cid
    from profils where actif and (role = 'direction' or acces_chiffres);
  end loop;
end $$;

-- Relances automatiques tous les matins à 9 h (heure de Paris en été ; 8 h en hiver)
select cron.schedule('lms-relances', '0 7 * * *', $$ select public.appeler_fonction_lms('relances', '{"action":"quotidien"}'::jsonb) $$);

-- Version réservée au serveur (relances de paiement sur un chantier dont l'espace n'est pas encore ouvert)
create or replace function activer_espace_client_service(p_chantier uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text;
begin
  select jeton_client into v from chantiers where id = p_chantier;
  if v is null then v := encode(gen_random_bytes(18), 'hex'); end if;
  update chantiers set jeton_client = v, espace_client_actif = true where id = p_chantier;
  return v;
end $$;
revoke execute on function activer_espace_client_service(uuid) from public, anon, authenticated;
grant execute on function activer_espace_client_service(uuid) to service_role;
