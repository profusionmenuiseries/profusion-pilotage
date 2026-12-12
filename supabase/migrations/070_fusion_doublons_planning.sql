-- Fusion de deux rendez-vous en double : on garde l'un, on lui rattache comptes rendus, photos, commentaires et infos manquantes
create or replace function fusionner_evenements(p_garder uuid, p_retirer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r evenements;
begin
  if p_garder = p_retirer then return; end if;
  select * into r from evenements where id = p_retirer;
  if not found then return; end if;
  update comptes_rendus set evenement_id = p_garder where evenement_id = p_retirer;
  update commentaires set entite_id = p_garder where entite = 'evenement' and entite_id = p_retirer;
  update pieces_jointes set entite_id = p_garder where entite = 'evenement' and entite_id = p_retirer;
  update rappels_planning set evenement_id = p_garder where evenement_id = p_retirer and not exists (select 1 from rappels_planning x where x.evenement_id = p_garder and x.type = rappels_planning.type);
  delete from evenements where id = p_retirer;
  update evenements g set
    chantier_id = coalesce(g.chantier_id, r.chantier_id), client_id = coalesce(g.client_id, r.client_id), sav_id = coalesce(g.sav_id, r.sav_id),
    responsable_id = coalesce(g.responsable_id, r.responsable_id),
    equipe = (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(g.equipe, '{}') || coalesce(r.equipe, '{}')) x where x is not null and x is distinct from coalesce(g.responsable_id, r.responsable_id)),
    intervenants = case when coalesce(array_length(g.intervenants, 1), 0) = 0 then r.intervenants else g.intervenants end,
    adresse = coalesce(nullif(g.adresse, ''), r.adresse), instructions = coalesce(nullif(g.instructions, ''), r.instructions),
    -- Le rendez-vous gardé est désormais suivi par la passerelle Krafteo (plus de doublon au prochain import)
    source_externe = coalesce(g.source_externe, r.source_externe), ref_externe = coalesce(g.ref_externe, r.ref_externe),
    statut = case when g.statut = 'a_confirmer' and r.statut in ('prevu', 'en_cours', 'termine') then r.statut else g.statut end
  where g.id = p_garder;
end $$;
revoke all on function fusionner_evenements(uuid, uuid) from public, anon, authenticated;
