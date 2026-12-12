-- ProFusion Pilotage — contrôles avant de valider une pose / livraison / finition
-- Fonction SECURITY INVOKER : elle ne lit que ce que l'utilisateur a le droit de voir (RLS),
-- donc jamais les commandes d'une autre société.

alter table evenements add column if not exists techniciens_requis smallint check (techniciens_requis is null or techniciens_requis between 1 and 20);
grant select (techniciens_requis), insert (techniciens_requis), update (techniciens_requis) on evenements to authenticated;

create or replace function controles_intervention(p_chantier uuid, p_debut timestamptz, p_requis int default null, p_affectes int default null)
returns table (niveau text, message text)
language sql stable security invoker set search_path = public as $$
  -- Commande sans ARC : date de livraison non confirmée
  select 'alerte', 'ARC non reçu (' || coalesce(f.nom, 'fournisseur') || ', ' || coalesce(c.objet, 'commande') || ') : date de livraison non confirmée'
  from commandes c left join fournisseurs f on f.id = c.fournisseur_id
  where c.chantier_id = p_chantier and c.statut in ('a_passer', 'commandee')
  union all
  -- Livraison annoncée après la date d'intervention
  select 'bloquant', 'L''ARC ' || coalesce(f.nom, '') || ' annonce une livraison le ' || to_char(c.date_livraison_prevue, 'DD/MM/YYYY') || ', après l''intervention'
  from commandes c left join fournisseurs f on f.id = c.fournisseur_id
  where c.chantier_id = p_chantier and c.statut not in ('livree', 'a_passer') and c.date_livraison_reelle is null
    and c.date_livraison_prevue is not null and c.date_livraison_prevue >= (p_debut at time zone 'Europe/Paris')::date
  union all
  -- Livraison incomplète
  select 'alerte', 'Livraison incomplète (' || coalesce(f.nom, 'fournisseur') || ')' || coalesce(' : manque ' || c.manquant, '')
  from commandes c left join fournisseurs f on f.id = c.fournisseur_id
  where c.chantier_id = p_chantier and c.statut = 'livree' and c.complete = false
  union all
  -- Litige fournisseur en cours
  select 'alerte', 'Litige en cours avec ' || coalesce(f.nom, 'le fournisseur')
  from commandes c left join fournisseurs f on f.id = c.fournisseur_id
  where c.chantier_id = p_chantier and c.statut = 'litige'
  union all
  -- Écarts d'ARC non réglés
  select 'alerte', count(*) || ' ligne(s) d''ARC avec un écart non réglé'
  from commandes_lignes l join commandes c on c.id = l.commande_id
  where c.chantier_id = p_chantier and l.controle in ('ecart', 'correction_demandee')
  having count(*) > 0
  union all
  -- Techniciens
  select 'alerte', p_requis || ' technicien(s) requis, ' || coalesce(p_affectes, 0) || ' affecté(s)'
  where p_requis is not null and coalesce(p_affectes, 0) < p_requis
$$;
revoke execute on function controles_intervention(uuid, timestamptz, int, int) from public, anon;
grant execute on function controles_intervention(uuid, timestamptz, int, int) to authenticated;
