-- Fusion de deux dossiers d'un même client (ex. deux commandes à deux semaines d'intervalle) :
-- tout le contenu du dossier absorbé passe dans le dossier conservé, puis le dossier absorbé est supprimé.
create or replace function fusionner_dossiers(p_garde uuid, p_absorbe uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g chantiers%rowtype; a chantiers%rowtype; mg uuid; ma uuid;
begin
  if p_garde = p_absorbe then raise exception 'Choisissez deux dossiers différents'; end if;
  if not (peut_tout_voir() and chantier_visible(p_garde) and chantier_visible(p_absorbe)) then raise exception 'Fusion réservée à la direction et au bureau'; end if;
  select * into g from chantiers where id = p_garde for update;
  select * into a from chantiers where id = p_absorbe for update;
  if g.client_id is distinct from a.client_id then raise exception 'Les deux dossiers doivent appartenir au même client'; end if;
  if g.agence_id is distinct from a.agence_id then raise exception 'Les deux dossiers doivent appartenir à la même société'; end if;

  update factures set chantier_id = p_garde where chantier_id = p_absorbe;
  update sav set chantier_id = p_garde where chantier_id = p_absorbe;
  update taches set chantier_id = p_garde where chantier_id = p_absorbe;
  update evenements set chantier_id = p_garde where chantier_id = p_absorbe;
  update temps_chantier set chantier_id = p_garde where chantier_id = p_absorbe;
  update commandes set chantier_id = p_garde where chantier_id = p_absorbe;
  update comptes_rendus set chantier_id = p_garde where chantier_id = p_absorbe;
  update demandes set chantier_id = p_garde where chantier_id = p_absorbe;
  update messages_client set chantier_id = p_garde where chantier_id = p_absorbe;
  update consultations_client set chantier_id = p_garde where chantier_id = p_absorbe;
  update relances set chantier_id = p_garde where chantier_id = p_absorbe;
  update devis_client d set chantier_id = p_garde where d.chantier_id = p_absorbe
    and not exists (select 1 from devis_client x where x.chantier_id = p_garde and x.numero = d.numero);
  update jalons_chantier j set chantier_id = p_garde where j.chantier_id = p_absorbe
    and not exists (select 1 from jalons_chantier x where x.chantier_id = p_garde and x.jalon_id = j.jalon_id);
  update avis_clients set chantier_id = p_garde where chantier_id = p_absorbe and not exists (select 1 from avis_clients where chantier_id = p_garde);
  -- Métrés : les positions des deux dossiers sont réunies dans un seul métré
  select id into mg from metres where chantier_id = p_garde;
  select id into ma from metres where chantier_id = p_absorbe;
  if ma is not null and mg is null then update metres set chantier_id = p_garde where id = ma;
  elsif ma is not null then
    update metres set lignes = coalesce(lignes, '[]'::jsonb) || coalesce((select lignes from metres where id = ma), '[]'::jsonb),
      remarques = nullif(concat_ws(E'\n', remarques, (select remarques from metres where id = ma)), '') where id = mg;
  end if;
  update pieces_jointes set entite_id = p_garde where entite = 'chantier' and entite_id = p_absorbe;
  update commentaires set entite_id = p_garde where entite = 'chantier' and entite_id = p_absorbe;
  insert into commentaires (entite, entite_id, auteur_id, texte)
  values ('chantier', p_garde, auth.uid(), format('Dossier %s (%s) fusionné dans ce dossier.', a.numero, a.intitule));

  update chantiers set
    intitule = case when a.intitule is null or a.intitule = g.intitule then g.intitule else left(g.intitule || ' + ' || a.intitule, 200) end,
    prix_vente_ht = coalesce(g.prix_vente_ht, 0) + coalesce(a.prix_vente_ht, 0),
    achats_ht = coalesce(g.achats_ht, 0) + coalesce(a.achats_ht, 0),
    sous_traitance_ht = coalesce(g.sous_traitance_ht, 0) + coalesce(a.sous_traitance_ht, 0),
    livraison_ht = coalesce(g.livraison_ht, 0) + coalesce(a.livraison_ht, 0),
    consommables_ht = coalesce(g.consommables_ht, 0) + coalesce(a.consommables_ht, 0),
    autres_couts_ht = coalesce(g.autres_couts_ht, 0) + coalesce(a.autres_couts_ht, 0),
    deplacements_ht = coalesce(g.deplacements_ht, 0) + coalesce(a.deplacements_ht, 0),
    heures_prevues = coalesce(g.heures_prevues, 0) + coalesce(a.heures_prevues, 0),
    heures_reelles_manuelles = case when g.heures_reelles_manuelles is null and a.heures_reelles_manuelles is null then null else coalesce(g.heures_reelles_manuelles, 0) + coalesce(a.heures_reelles_manuelles, 0) end,
    -- Le dossier fusionné reste à l'étape la moins avancée : il reste du travail sur l'une des commandes
    etape = case when g.etape = 'perdu' then a.etape when a.etape = 'perdu' then g.etape
                 when coalesce(rang_etape(a.etape::text), 99) < coalesce(rang_etape(g.etape::text), 99) then a.etape else g.etape end,
    date_signature = least(g.date_signature, a.date_signature),
    date_devis = least(g.date_devis, a.date_devis),
    date_pose_prevue = coalesce(least(g.date_pose_prevue, a.date_pose_prevue), g.date_pose_prevue, a.date_pose_prevue),
    revelhome = coalesce(g.revelhome, a.revelhome),
    commercial_id = coalesce(g.commercial_id, a.commercial_id),
    responsable_id = coalesce(g.responsable_id, a.responsable_id),
    description = nullif(concat_ws(E'\n', g.description, case when a.description is not null and a.description is distinct from g.description then a.description end), '')
  where id = p_garde;
  delete from chantiers where id = p_absorbe;
end $$;
revoke all on function fusionner_dossiers(uuid, uuid) from public, anon;
grant execute on function fusionner_dossiers(uuid, uuid) to authenticated;
