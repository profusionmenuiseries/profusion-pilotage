-- 021 — Les chiffres (prix, coûts, marges, factures, trésorerie, objectifs) sont réservés aux administrateurs.
-- Administrateur = rôle Direction, ou collaborateur à qui la direction a donné « accès aux chiffres ».

alter table profils add column if not exists acces_chiffres boolean not null default false;
update profils set acces_chiffres = true where role = 'direction';

create or replace function voit_chiffres() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select actif and (role = 'direction' or acces_chiffres) from profils where id = auth.uid()), false)
$$;
grant execute on function voit_chiffres() to authenticated;

-- Suivi de l'espace client et des relances (colonnes lisibles par l'équipe : ce ne sont pas des chiffres)
alter table chantiers add column if not exists devis_envoye_le timestamptz;
alter table chantiers add column if not exists espace_vues int not null default 0;
alter table chantiers add column if not exists espace_vu_le timestamptz;
alter table chantiers add column if not exists devis_vues int not null default 0;
alter table chantiers add column if not exists devis_vu_le timestamptz;
alter table chantiers add column if not exists relances_devis int not null default 0;
alter table chantiers add column if not exists derniere_relance_devis timestamptz;
alter table parametres add column if not exists lien_paiement text;
alter table parametres add column if not exists email_expediteur text;
alter table factures add column if not exists relances int not null default 0;
alter table factures add column if not exists derniere_relance timestamptz;

/* ---------- Colonnes financières : invisibles en lecture directe ---------- */
revoke select on chantiers from authenticated, anon;
grant select (id, numero, client_id, intitule, famille_produit, description, adresse, code_postal, ville, etape, etape_depuis,
  commercial_id, responsable_id, agence_id, date_devis, date_relance, date_signature, date_pose_prevue, date_fin_reelle, motif_perte,
  taux_tva, heures_prevues, heures_reelles_manuelles, instructions, materiel, checklist_avant, checklist_apres, reserves, signature_client,
  est_demo, created_by, created_at, updated_at, jeton_client, espace_client_actif, devis_accepte_le, devis_accepte_nom, ref_externe, source_externe,
  devis_envoye_le, espace_vues, espace_vu_le, devis_vues, devis_vu_le, relances_devis, derniere_relance_devis) on chantiers to authenticated;

revoke select on profils from authenticated, anon;
grant select (id, prenom, nom, email, telephone, role, agence_id, actif, contrat_heures, couleur, created_at, specialites, acces_chiffres) on profils to authenticated;

revoke select on sav from authenticated, anon;
grant select (id, numero, date_declaration, client_id, chantier_id, client_nom, telephone, adresse, reference, produit, fournisseur, description,
  urgence, statut, type, declare_par, assigne_a, date_intervention, heures, compte_rendu, signature_client, resolu_le, cloture_le, est_demo,
  created_at, updated_at, agence_id) on sav to authenticated;

/* ---------- Vues réservées aux administrateurs ---------- */
create or replace view chantiers_finances with (security_invoker = false) as
  select id, prix_vente_ht, achats_ht, sous_traitance_ht, livraison_ht, consommables_ht, autres_couts_ht, deplacements_ht, devis_accepte_trace
  from chantiers c where voit_chiffres() and chantier_finance_visible(c.id);
create or replace view profils_couts with (security_invoker = false) as
  select id, cout_horaire_charge from profils where voit_chiffres();
create or replace view sav_finances with (security_invoker = false) as
  select id, cout_horaire, cout_deplacement, cout_pieces, prise_en_charge_fournisseur, montant_facture_client
  from sav s where voit_chiffres() and meme_agence(s.agence_id);
grant select on chantiers_finances, profils_couts, sav_finances to authenticated;

do $$ declare d text; begin
  d := pg_get_viewdef('v_rentabilite');
  d := replace(d, 'WHERE chantier_finance_visible(c.id);', 'WHERE chantier_finance_visible(c.id) AND voit_chiffres();');
  execute 'create or replace view v_rentabilite with (security_invoker = false) as ' || d;
  d := pg_get_viewdef('v_sav_couts');
  d := replace(d, 'FROM sav s;', 'FROM sav s WHERE voit_chiffres() AND meme_agence(s.agence_id);');
  execute 'create or replace view v_sav_couts with (security_invoker = false) as ' || d;
end $$;

/* ---------- Politiques : factures, règlements, achats, trésorerie, objectifs, paramètres ---------- */
alter policy factures_lecture on factures using (voit_chiffres() and chantier_finance_visible(chantier_id));
alter policy factures_ecriture on factures using (voit_chiffres()) with check (voit_chiffres());
alter policy enc_ecriture on encaissements using (voit_chiffres()) with check (voit_chiffres());
alter policy commandes_lecture on commandes using (voit_chiffres() and (meme_agence(agence_id) or (chantier_id is not null and chantier_finance_visible(chantier_id))));
alter policy commandes_ecriture on commandes using (voit_chiffres() and meme_agence(agence_id)) with check (voit_chiffres() and meme_agence(agence_id));
alter policy charges_lecture on charges using (voit_chiffres() and meme_agence(agence_id));
alter policy mvt_lecture on mouvements_tresorerie using (voit_chiffres() and meme_agence(agence_id));
alter policy mvt_ecriture on mouvements_tresorerie using (voit_chiffres()) with check (voit_chiffres());
alter policy objectifs_lecture on objectifs_agences using (voit_chiffres() and meme_agence(agence_id));
alter policy param_lecture on parametres using (voit_chiffres());

-- Réglages non financiers utiles à toute l'équipe
create or replace function parametres_generaux() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('delai_relance_devis_jours', delai_relance_devis_jours, 'horaires_travail', horaires_travail,
    'automatisations', automatisations, 'annee', annee) from parametres where id = 1 and est_actif()
$$;
grant execute on function parametres_generaux() to authenticated;

-- Seule la direction peut accorder l'accès aux chiffres (la politique de mise à jour des profils est déjà réservée à la direction)
create or replace function tg_acces_chiffres() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.acces_chiffres is distinct from old.acces_chiffres and coalesce(auth.role(), '') <> 'service_role' and not est_direction() then
    raise exception 'Seule la direction peut modifier l''accès aux chiffres';
  end if;
  if new.role = 'direction' then new.acces_chiffres := true; end if;
  return new;
end $$;
create trigger acces_chiffres before update on profils for each row execute function tg_acces_chiffres();

-- Rapport hebdomadaire : administrateurs seulement
do $$ declare d text; begin
  select pg_get_functiondef(p.oid) into d from pg_proc p where proname = 'rapport_hebdo';
  d := replace(d, 'or peut_tout_voir()) then', 'or voit_chiffres()) then');
  d := replace(d, 'Réservé à la direction et à l''''administration', 'Réservé aux administrateurs');
  execute d;
end $$;
