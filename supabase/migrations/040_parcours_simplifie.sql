-- Parcours simplifié : le rapport de fin de chantier du poseur fait passer le dossier à « Pose effectuée »,
-- et le poseur voit le nom, l'adresse et le téléphone du client des chantiers qui lui sont confiés.

drop policy if exists clients_lecture on clients;
create policy clients_lecture on clients for select using (
  voit_agence(agence_id)
  or (mon_role() = 'commercial' and (created_by = auth.uid() or exists (select 1 from chantiers c where c.client_id = clients.id and c.commercial_id = auth.uid())))
  or exists (select 1 from chantiers c where c.client_id = clients.id and chantier_visible(c.id))
);

create or replace function tg_compte_rendu() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; v_resp uuid; v_cat text;
begin
  if tg_op = 'INSERT' then
    -- Intervention terminée dans le planning
    if new.evenement_id is not null and new.termine then
      update evenements set statut = 'termine', termine_le = coalesce(termine_le, now()), termine_par = coalesce(termine_par, new.auteur_id) where id = new.evenement_id
      returning categorie::text into v_cat;
    end if;
    -- Fin de pose : le dossier passe à « Pose effectuée »
    if new.termine and new.chantier_id is not null and coalesce(v_cat, 'pose') = 'pose' then
      update chantiers set etape = 'pose', reserves = coalesce(nullif(trim(new.reserves), ''), reserves)
      where id = new.chantier_id and etape in ('devis_signe', 'metrage', 'commande', 'livraison', 'planification');
    end if;
    -- Matériel manquant ou reste à faire → tâche automatique
    if coalesce(trim(new.materiel_manquant), '') <> '' or (not new.termine and coalesce(trim(new.reste_a_faire), '') <> '') then
      v_resp := coalesce((select responsable_id from chantiers where id = new.chantier_id),
                         (select id from profils where actif and role in ('responsable','direction') and agence_id = new.agence_id order by role desc limit 1));
      insert into taches(titre, description, categorie, responsable_id, chantier_id, sav_id, echeance, priorite, created_by, agence_id)
      values (case when coalesce(trim(new.materiel_manquant), '') <> '' then 'Matériel manquant signalé' else 'Reste à faire après intervention' end,
              concat_ws(E'\n', nullif(new.materiel_manquant, ''), nullif(new.reste_a_faire, '')),
              'probleme_chantier', v_resp, new.chantier_id, new.sav_id, current_date + 2, 'haute', new.auteur_id, new.agence_id);
    end if;
    -- Le bureau (gérant, directeur, assistante) et le commercial du dossier sont prévenus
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
