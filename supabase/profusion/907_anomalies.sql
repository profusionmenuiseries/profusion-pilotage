-- ProFusion Pilotage — anomalies de la chaîne commande → livraison → pose → réception → SAV, avec l'action proposée.
-- SECURITY INVOKER : chaque utilisateur ne voit que les anomalies de sa société (RLS des tables lues).
create or replace function anomalies_operations()
returns table (gravite text, type text, message text, action text, lien text, chantier_id uuid, depuis date)
language sql stable security invoker set search_path = public as $$
  with ch as (
    select c.id, c.numero, c.intitule, c.etape, c.etape_depuis, c.pv_signe_le, c.reserves_echeance,
           coalesce(nullif(trim(coalesce(cl.prenom, '') || ' ' || coalesce(cl.nom, '')), ''), c.intitule) as client
    from chantiers c left join clients cl on cl.id = c.client_id
    where c.archive_le is null and c.etape not in ('prospect', 'devis', 'perdu', 'cloture')
  ),
  cmd as (
    select k.*, f.nom as fournisseur, ch.client, ch.numero as dossier
    from commandes k left join fournisseurs f on f.id = k.fournisseur_id left join ch on ch.id = k.chantier_id
  ),
  poses as (
    select e.* from evenements e where e.categorie in ('pose', 'finition') and e.statut <> 'annule'
  )
  -- Commande pas encore passée alors que le dossier est au stade commande
  select 'orange', 'Commande à passer', coalesce(k.client, k.objet) || ' : commande ' || coalesce(k.fournisseur, '') || ' toujours à passer',
         'Passer la commande au fournisseur', '/commandes', k.chantier_id, k.created_at::date
  from cmd k where k.statut = 'a_passer' and k.created_at < now() - interval '3 days'
  union all
  -- ARC non reçu
  select 'orange', 'ARC non reçu', coalesce(k.client, k.objet) || ' : ' || coalesce(k.fournisseur, 'fournisseur') || ', commandé le ' || to_char(k.date_commande, 'DD/MM') || ', sans ARC',
         'Relancer le fournisseur pour obtenir l''ARC', '/commandes', k.chantier_id, k.date_commande
  from cmd k where k.statut = 'commandee' and k.date_commande is not null and k.date_commande <= current_date - 5
  union all
  -- Écarts d'ARC non réglés
  select 'rouge', 'Écart sur l''ARC', coalesce(k.client, k.objet) || ' : ' || count(*) || ' ligne(s) de l''ARC ' || coalesce(k.fournisseur, '') || ' différente(s) de la commande',
         'Demander la correction de l''ARC au fournisseur', '/commandes', k.chantier_id, min(l.controle_le)::date
  from cmd k join commandes_lignes l on l.commande_id = k.id
  where l.controle in ('ecart', 'correction_demandee') group by k.id, k.client, k.objet, k.fournisseur, k.chantier_id
  union all
  -- Livraison en retard
  select 'rouge', 'Livraison en retard', coalesce(k.client, k.objet) || ' : ' || coalesce(k.fournisseur, 'fournisseur') || ' attendu le ' || to_char(k.date_livraison_prevue, 'DD/MM'),
         'Appeler le fournisseur pour une nouvelle date', '/commandes', k.chantier_id, k.date_livraison_prevue
  from cmd k where k.statut not in ('livree', 'a_passer', 'litige') and k.date_livraison_prevue < current_date
  union all
  -- Livraison annoncée après la pose planifiée
  select 'rouge', 'Livraison après la pose', coalesce(k.client, k.objet) || ' : livraison ' || coalesce(k.fournisseur, '') || ' le ' || to_char(k.date_livraison_prevue, 'DD/MM') || ', pose le ' || to_char(p.debut at time zone 'Europe/Paris', 'DD/MM'),
         'Décaler la pose ou faire avancer la livraison', '/planning', k.chantier_id, current_date
  from cmd k join poses p on p.chantier_id = k.chantier_id and p.statut in ('a_confirmer', 'prevu') and p.debut > now()
  where k.statut not in ('livree', 'a_passer') and k.date_livraison_prevue >= (p.debut at time zone 'Europe/Paris')::date
  union all
  -- Livraison incomplète
  select 'orange', 'Livraison incomplète', coalesce(k.client, k.objet) || ' : ' || coalesce(k.fournisseur, '') || coalesce(' — manque ' || k.manquant, ''),
         'Réclamer les manquants au fournisseur', '/commandes', k.chantier_id, k.date_livraison_reelle
  from cmd k where k.statut = 'livree' and k.complete = false
  union all
  -- Litige
  select 'rouge', 'Litige fournisseur', coalesce(k.client, k.objet) || ' : litige avec ' || coalesce(k.fournisseur, 'le fournisseur'),
         'Suivre le litige jusqu''au remplacement', '/commandes', k.chantier_id, k.updated_at::date
  from cmd k where k.statut = 'litige'
  union all
  -- Métrage à planifier
  select 'orange', 'Métrage à planifier', c.client || ' (' || coalesce(c.numero, '') || ') : devis signé, aucun métrage planifié',
         'Planifier le métrage', '/planning', c.id, c.etape_depuis::date
  from ch c where c.etape = 'devis_signe' and c.etape_depuis < now() - interval '5 days'
    and not exists (select 1 from evenements e where e.chantier_id = c.id and e.categorie = 'metrage' and e.statut <> 'annule')
  union all
  -- Tout est livré mais la pose n'est pas planifiée
  select 'orange', 'Pose à planifier', c.client || ' (' || coalesce(c.numero, '') || ') : tout est livré, aucune pose planifiée',
         'Planifier la pose', '/planning', c.id, null::date
  from ch c where c.etape in ('commande', 'livraison', 'planification')
    and exists (select 1 from commandes k where k.chantier_id = c.id)
    and not exists (select 1 from commandes k where k.chantier_id = c.id and not (k.statut = 'livree' and k.complete is not false))
    and not exists (select 1 from poses p where p.chantier_id = c.id and p.fin > now())
  union all
  -- Pose à venir sans technicien / techniciens manquants
  select 'rouge', 'Technicien manquant', coalesce(c.client, p.titre) || ' : pose du ' || to_char(p.debut at time zone 'Europe/Paris', 'DD/MM') || ' — '
           || case when p.responsable_id is null and coalesce(cardinality(p.equipe), 0) = 0 and coalesce(cardinality(p.intervenants), 0) = 0 then 'aucun technicien affecté'
                   else p.techniciens_requis || ' requis, ' || ((p.responsable_id is not null)::int + coalesce(cardinality(p.equipe), 0) + coalesce(cardinality(p.intervenants), 0)) || ' affecté(s)' end,
         'Affecter les techniciens', '/planning', p.chantier_id, (p.debut at time zone 'Europe/Paris')::date
  from poses p left join ch c on c.id = p.chantier_id
  where p.debut between now() and now() + interval '21 days' and p.statut in ('a_confirmer', 'prevu')
    and ((p.responsable_id is null and coalesce(cardinality(p.equipe), 0) = 0 and coalesce(cardinality(p.intervenants), 0) = 0)
      or (p.techniciens_requis is not null and (p.responsable_id is not null)::int + coalesce(cardinality(p.equipe), 0) + coalesce(cardinality(p.intervenants), 0) < p.techniciens_requis))
  union all
  -- Pose passée sans PV de réception signé
  select 'orange', 'PV de réception non signé', c.client || ' (' || coalesce(c.numero, '') || ') : posé, PV de réception pas encore signé',
         'Faire signer le PV de réception', '/chantiers/' || c.id, c.id, null::date
  from ch c where c.pv_signe_le is null and c.etape in ('pose_en_cours', 'pose')
    and exists (select 1 from poses p where p.chantier_id = c.id and p.fin < now() - interval '1 day')
  union all
  -- Réserves non levées à l'échéance
  select 'orange', 'Réserves non levées', c.client || ' (' || coalesce(c.numero, '') || ') : réserves à lever avant le ' || to_char(c.reserves_echeance, 'DD/MM'),
         'Planifier la levée des réserves', '/chantiers/' || c.id, c.id, c.reserves_echeance
  from ch c where c.reserves_echeance is not null and c.reserves_echeance < current_date and c.etape in ('reception', 'pose')
  union all
  -- SAV qui attend
  select case when s.urgence = 'urgente' then 'rouge' else 'orange' end, 'SAV à programmer',
         coalesce(s.client_nom, 'Client') || ' (' || coalesce(s.numero, '') || ') : ' || coalesce(s.produit, 'SAV') || ', déclaré le ' || to_char(s.date_declaration, 'DD/MM'),
         'Programmer l''intervention SAV', '/sav/' || s.id, s.chantier_id, s.date_declaration
  from sav s where s.statut in ('nouveau', 'a_analyser', 'a_programmer') and s.date_declaration <= current_date - 5
$$;
revoke execute on function anomalies_operations() from public, anon;
grant execute on function anomalies_operations() to authenticated;
