-- 919 (16/12/2026) : report des migrations LMS 091 (métré : temps de pose suivi), 092 (fusion sans doublon de commandes), 093 (notification « Devis signé »).
-- Aucune nouvelle table ; fonctions et déclencheurs limités à la société du dossier (gestionnaires_agence, même agence vérifiée à la fusion).

-- Métré validé : si le temps de pose est corrigé après coup, les heures prévues du dossier suivent.
create or replace function public.tg_metre_temps_suit()
returns trigger language plpgsql security definer set search_path = public as $$
declare h numeric;
begin
  if new.statut = 'valide' and (new.entete->'temps'->>'heures') is distinct from (old.entete->'temps'->>'heures') then
    h := nullif(new.entete->'temps'->>'heures', '')::numeric;
    if h is not null and h > 0 then
      update chantiers set heures_prevues = h where id = new.chantier_id;
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.tg_metre_temps_suit() from public, anon, authenticated;
drop trigger if exists metre_temps_suit on metres;
create trigger metre_temps_suit after update of entete on metres for each row execute function public.tg_metre_temps_suit();

-- Fusion de dossiers : une même commande fournisseur présente dans les deux dossiers n'est plus comptée deux fois.
CREATE OR REPLACE FUNCTION public.fusionner_dossiers(p_garde uuid, p_absorbe uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare g chantiers%rowtype; a chantiers%rowtype; mg uuid; ma uuid; d record;
begin
  if p_garde = p_absorbe then raise exception 'Choisissez deux dossiers différents'; end if;
  if not (peut_tout_voir() and chantier_visible(p_garde) and chantier_visible(p_absorbe)) then raise exception 'Fusion réservée à la direction et au bureau'; end if;
  select * into g from chantiers where id = p_garde for update;
  select * into a from chantiers where id = p_absorbe for update;
  if g.client_id is distinct from a.client_id then raise exception 'Les deux dossiers doivent appartenir au même client'; end if;
  if g.agence_id is distinct from a.agence_id then raise exception 'Les deux dossiers doivent appartenir à la même société'; end if;

  -- Même commande fournisseur saisie dans les deux dossiers (même fournisseur, même montant à 1 € près) :
  -- on la garde une seule fois (documents regroupés), sinon l'achat serait compté deux fois dans la marge
  for d in select b.id doublon, (select x.id from commandes x where x.chantier_id = p_garde and x.fournisseur_id = b.fournisseur_id
                                  and coalesce(x.montant_ht, 0) > 0 and abs(coalesce(x.montant_ht, 0) - coalesce(b.montant_ht, 0)) <= 1
                                  order by x.created_at limit 1) cible
           from commandes b where b.chantier_id = p_absorbe loop
    if d.cible is not null then
      update pieces_jointes set entite_id = d.cible where entite = 'commande' and entite_id = d.doublon;
      update non_conformites set commande_id = d.cible where commande_id = d.doublon;
      update commandes c set reference_fournisseur = coalesce(c.reference_fournisseur, b.reference_fournisseur), date_ar = coalesce(c.date_ar, b.date_ar),
        date_livraison_prevue = coalesce(c.date_livraison_prevue, b.date_livraison_prevue)
        from commandes b where b.id = d.doublon and c.id = d.cible;
      delete from commandes where id = d.doublon;
    end if;
  end loop;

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
  update devis_client d2 set chantier_id = p_garde where d2.chantier_id = p_absorbe
    and not exists (select 1 from devis_client x where x.chantier_id = p_garde and x.numero = d2.numero);
  update jalons_chantier j set chantier_id = p_garde where j.chantier_id = p_absorbe
    and not exists (select 1 from jalons_chantier x where x.chantier_id = p_garde and x.jalon_id = j.jalon_id);
  update avis_clients set chantier_id = p_garde where chantier_id = p_absorbe and not exists (select 1 from avis_clients where chantier_id = p_garde);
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
end $function$;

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
