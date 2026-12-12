-- Étape « Pose en cours » entre « Pose programmée » et « Pose effectuée »
alter type etape_chantier add value if not exists 'pose_en_cours' after 'planification';

create or replace function rang_etape(e text) returns integer language sql immutable as $$
  select array_position(array['prospect','devis','devis_signe','metrage','commande','livraison','planification','pose_en_cours','pose','reception','facturation','encaisse','cloture'], e)
$$;

-- Pose démarrée : rendez-vous de pose passé « en cours », ou premier temps pointé sur le chantier pendant la pose programmée
create or replace function tg_avancement_evenement() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.chantier_id is null or new.statut = 'annule' then return null; end if;
  if new.categorie = 'pose' then
    perform avancer_dossier(new.chantier_id, 'planification');
    update chantiers set date_pose_prevue = (new.debut at time zone 'Europe/Paris')::date
      where id = new.chantier_id and (date_pose_prevue is null or tg_op = 'INSERT' or new.debut is distinct from old.debut)
        and coalesce(rang_etape(etape::text), 0) <= rang_etape('pose');
    if new.statut = 'en_cours' then perform avancer_dossier(new.chantier_id, 'pose_en_cours'); end if;
    if new.statut = 'termine' then perform avancer_dossier(new.chantier_id, 'pose'); end if;
  elsif new.categorie = 'metrage' and new.statut = 'termine' then
    perform avancer_dossier(new.chantier_id, 'metrage');
  end if;
  return null;
end $$;

create or replace function tg_temps_pose_en_cours() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.chantier_id is not null then
    update chantiers set etape = 'pose_en_cours' where id = new.chantier_id and etape = 'planification';
  end if;
  return null;
end $$;
drop trigger if exists temps_pose_en_cours on temps_chantier;
create trigger temps_pose_en_cours after insert on temps_chantier for each row execute function tg_temps_pose_en_cours();

-- Fin de chantier depuis le terrain : la pose en cours se termine aussi
create or replace function terrain_maj_chantier(p_id uuid, p_checklist_avant jsonb default null, p_checklist_apres jsonb default null, p_reserves text default null, p_signature text default null, p_fin boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not chantier_visible(p_id) then raise exception 'Accès refusé à ce chantier'; end if;
  update chantiers set
    checklist_avant = coalesce(p_checklist_avant, checklist_avant),
    checklist_apres = coalesce(p_checklist_apres, checklist_apres),
    reserves = coalesce(p_reserves, reserves),
    signature_client = coalesce(p_signature, signature_client),
    etape = case when p_fin and etape in ('planification','pose_en_cours','pose','livraison','commande','metrage','devis_signe') then 'reception'::etape_chantier
                 when p_checklist_avant is not null and etape = 'planification' then 'pose_en_cours'::etape_chantier
                 else etape end
  where id = p_id;
  if p_fin then
    perform notifier(r.id, 'Chantier terminé', (select numero || ' — ' || intitule from chantiers where id = p_id), '/chantiers/' || p_id)
      from profils r where r.actif and r.role in ('direction','responsable','administration');
  end if;
end $$;

-- Rapport d'intervention : terminé → pose effectuée ; non terminé → pose en cours
create or replace function tg_compte_rendu() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_resp uuid; v_cat text;
begin
  if tg_op = 'INSERT' then
    if new.evenement_id is not null and new.termine then
      update evenements set statut = 'termine', termine_le = coalesce(termine_le, now()), termine_par = coalesce(termine_par, new.auteur_id) where id = new.evenement_id
      returning categorie::text into v_cat;
    elsif new.evenement_id is not null then
      select categorie::text into v_cat from evenements where id = new.evenement_id;
    end if;
    if new.chantier_id is not null and coalesce(v_cat, 'pose') = 'pose' then
      if new.termine then
        update chantiers set etape = 'pose', reserves = coalesce(nullif(trim(new.reserves), ''), reserves)
        where id = new.chantier_id and etape in ('devis_signe', 'metrage', 'commande', 'livraison', 'planification', 'pose_en_cours');
      else
        update chantiers set etape = 'pose_en_cours' where id = new.chantier_id and etape in ('livraison', 'planification');
      end if;
    end if;
    if coalesce(trim(new.materiel_manquant), '') <> '' or (not new.termine and coalesce(trim(new.reste_a_faire), '') <> '') then
      v_resp := coalesce((select responsable_id from chantiers where id = new.chantier_id),
                         (select id from profils where actif and role in ('responsable','direction') and agence_id = new.agence_id order by role desc limit 1));
      insert into taches(titre, description, categorie, responsable_id, chantier_id, sav_id, echeance, priorite, created_by, agence_id)
      values (case when coalesce(trim(new.materiel_manquant), '') <> '' then 'Matériel manquant signalé' else 'Reste à faire après intervention' end,
              concat_ws(E'\n', nullif(new.materiel_manquant, ''), nullif(new.reste_a_faire, '')),
              'probleme_chantier', v_resp, new.chantier_id, new.sav_id, current_date + 2, 'haute', new.auteur_id, new.agence_id);
    end if;
    for r in select id from profils where actif and agence_id = new.agence_id and role in ('direction', 'responsable', 'administration')
             union select commercial_id from chantiers where id = new.chantier_id and commercial_id is not null loop
      perform notifier(r.id, case when new.termine then 'Rapport de fin de chantier' else 'Rapport de chantier' end, left(new.travaux_realises, 80),
                       coalesce('/chantiers/' || new.chantier_id, '/comptes-rendus'));
    end loop;
  elsif new.statut is distinct from old.statut then
    perform notifier(new.auteur_id, case new.statut when 'valide' then 'Rapport validé' else 'Rapport à corriger' end,
                     coalesce(new.commentaire_validation, left(new.travaux_realises, 80)), '/comptes-rendus');
  end if;
  return null;
end $$;
