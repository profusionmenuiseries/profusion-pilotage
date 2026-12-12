-- Cloisonnement des franchisés : chaque agence (société franchisée) ne voit que ses données.
-- Seul l'administrateur réseau (admin_reseau) voit toutes les agences ; une « direction » d'agence ne voit que la sienne.

-- 1. Administrateur réseau
alter table profils add column if not exists admin_reseau boolean not null default false;
update profils set admin_reseau = true where email = 'lesmenuiseriesdusoleil@gmail.com';

create or replace function est_reseau() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select actif and admin_reseau from profils where id = auth.uid()), false)
$$;
-- Une ligne sans agence n'est plus visible que par l'administrateur réseau ; un compte sans agence ne voit plus rien des agences
create or replace function meme_agence(p_agence uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select actif and (admin_reseau or (agence_id is not null and p_agence = agence_id)) from profils where id = auth.uid()), false)
$$;
create or replace function voit_agence(p_agence uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select actif and (admin_reseau or (role in ('direction', 'responsable', 'administration') and agence_id is not null and p_agence = agence_id)) from profils where id = auth.uid()), false)
$$;

-- Seul l'administrateur réseau peut donner ce statut ; seule une direction peut ouvrir l'accès aux chiffres
create or replace function tg_acces_chiffres() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.acces_chiffres is distinct from old.acces_chiffres and coalesce(auth.role(), '') <> 'service_role' and not est_direction() then
    raise exception 'Seule la direction peut modifier l''accès aux chiffres';
  end if;
  if new.admin_reseau is distinct from old.admin_reseau and coalesce(auth.role(), '') <> 'service_role' and not est_reseau() then
    raise exception 'Seul l''administrateur du réseau peut modifier ce droit';
  end if;
  if new.role = 'direction' then new.acces_chiffres := true; end if;
  return new;
end $$;

-- 2. Règles d'accès : toujours limitées à l'agence
drop policy if exists agences_lecture on agences;
create policy agences_lecture on agences for select using (est_reseau() or meme_agence(id));
drop policy if exists agences_ecriture on agences;
create policy agences_ecriture on agences for all using (est_reseau()) with check (est_reseau());
drop policy if exists societes_lecture on societes;
create policy societes_lecture on societes for select using (est_reseau() or exists (select 1 from agences a where a.societe_id = societes.id and meme_agence(a.id)));
drop policy if exists societes_ecriture on societes;
create policy societes_ecriture on societes for all using (est_reseau()) with check (est_reseau());

drop policy if exists avis_modif on avis_clients;
create policy avis_modif on avis_clients for update using (est_direction() and chantier_finance_visible(chantier_id));
drop policy if exists chantiers_suppr on chantiers;
create policy chantiers_suppr on chantiers for delete using (est_direction() and voit_agence(agence_id));
drop policy if exists chantiers_creation on chantiers;
create policy chantiers_creation on chantiers for insert with check (est_actif() and mon_role() in ('direction', 'responsable', 'administration', 'commercial') and meme_agence(agence_id));
drop policy if exists clients_suppr on clients;
create policy clients_suppr on clients for delete using (est_direction() and voit_agence(agence_id));
drop policy if exists clients_creation on clients;
create policy clients_creation on clients for insert with check (est_actif() and mon_role() in ('direction', 'responsable', 'administration', 'commercial') and meme_agence(agence_id));
drop policy if exists charges_ecriture on charges;
create policy charges_ecriture on charges for all using (est_direction() and meme_agence(agence_id)) with check (est_direction() and meme_agence(agence_id));
drop policy if exists objectifs_ecriture on objectifs_agences;
create policy objectifs_ecriture on objectifs_agences for all using (est_direction() and meme_agence(agence_id)) with check (est_direction() and meme_agence(agence_id));
drop policy if exists mvt_ecriture on mouvements_tresorerie;
create policy mvt_ecriture on mouvements_tresorerie for all using (voit_chiffres() and meme_agence(agence_id)) with check (voit_chiffres() and meme_agence(agence_id));
drop policy if exists factures_ecriture on factures;
create policy factures_ecriture on factures for all using (voit_chiffres() and chantier_finance_visible(chantier_id)) with check (voit_chiffres() and chantier_finance_visible(chantier_id));
drop policy if exists enc_ecriture on encaissements;
create policy enc_ecriture on encaissements for all using (voit_chiffres() and exists (select 1 from factures f where f.id = encaissements.facture_id))
  with check (voit_chiffres() and exists (select 1 from factures f where f.id = encaissements.facture_id));
drop policy if exists relances_lecture on relances;
create policy relances_lecture on relances for select using (case when type = 'paiement' then voit_chiffres() and chantier_finance_visible(chantier_id) else chantier_finance_visible(chantier_id) end);
drop policy if exists com_suppr on commentaires;
create policy com_suppr on commentaires for delete using (auteur_id = auth.uid() or (est_direction() and entite_visible(entite, entite_id)));
drop policy if exists pj_suppr on pieces_jointes;
create policy pj_suppr on pieces_jointes for delete using (auteur_id = auth.uid() or (est_gestion() and entite_visible(entite, entite_id)));
drop policy if exists sav_suppr on sav;
create policy sav_suppr on sav for delete using (est_direction() and meme_agence(agence_id));
drop policy if exists taches_suppr on taches;
create policy taches_suppr on taches for delete using ((est_gestion() and meme_agence(agence_id)) or created_by = auth.uid());
drop policy if exists tc_suppr on temps_chantier;
create policy tc_suppr on temps_chantier for delete using (est_gestion() and meme_agence((select p.agence_id from profils p where p.id = temps_chantier.user_id)));
drop policy if exists tc_modif on temps_chantier;
create policy tc_modif on temps_chantier for update using (user_id = auth.uid() or (est_gestion() and meme_agence((select p.agence_id from profils p where p.id = temps_chantier.user_id))));
drop policy if exists evt_creation on evenements;
create policy evt_creation on evenements for insert with check (est_actif() and meme_agence(agence_id) and (peut_tout_voir()
  or (mon_role() in ('commercial', 'metreur') and responsable_id = auth.uid())
  or (categorie in ('conge', 'absence') and responsable_id = auth.uid())));
drop policy if exists dem_ecriture on demandes;
create policy dem_ecriture on demandes for all using (mon_role() in ('direction', 'responsable', 'administration', 'commercial') and meme_agence(agence_id)) with check (est_actif() and meme_agence(agence_id));
drop policy if exists profils_direction on profils;
create policy profils_direction on profils for update using (est_reseau() or (est_direction() and meme_agence(agence_id))) with check (est_reseau() or (est_direction() and meme_agence(agence_id)));
drop policy if exists jm_ecriture on jalons_modele;
create policy jm_ecriture on jalons_modele for all using (est_reseau()) with check (est_reseau());
drop policy if exists journal_lecture on journal;
create policy journal_lecture on journal for select using (est_reseau());

-- 3. Fournisseurs et imports : propres à chaque agence
alter table fournisseurs add column if not exists agence_id uuid references agences(id);
update fournisseurs set agence_id = (select id from agences where nom = 'Fréjus' limit 1) where agence_id is null;
drop trigger if exists agence_defaut on fournisseurs;
create trigger agence_defaut before insert on fournisseurs for each row execute function tg_agence_defaut();
drop policy if exists fournisseurs_lecture on fournisseurs;
create policy fournisseurs_lecture on fournisseurs for select using ((peut_tout_voir() or mon_role() = 'commercial') and meme_agence(agence_id));
drop policy if exists fournisseurs_ecriture on fournisseurs;
create policy fournisseurs_ecriture on fournisseurs for all using (peut_tout_voir() and meme_agence(agence_id)) with check (peut_tout_voir() and meme_agence(agence_id));

alter table imports add column if not exists agence_id uuid references agences(id);
update imports set agence_id = (select id from agences where nom = 'Fréjus' limit 1) where agence_id is null;
drop trigger if exists agence_defaut on imports;
create trigger agence_defaut before insert on imports for each row execute function tg_agence_defaut();
drop policy if exists imports_lecture on imports;
create policy imports_lecture on imports for select using ((peut_tout_voir() and meme_agence(agence_id)) or auteur_id = auth.uid());

-- Agence par défaut aussi pour les autres tables qui en ont une
do $$ declare t text; begin
  foreach t in array array['taches', 'demandes', 'commandes', 'charges', 'mouvements_tresorerie', 'comptes_rendus', 'objectifs_agences'] loop
    execute format('drop trigger if exists agence_defaut on %I', t);
    execute format('create trigger agence_defaut before insert on %I for each row execute function tg_agence_defaut()', t);
  end loop;
end $$;

-- 4. Coûts horaires : seulement ceux de son agence
create or replace view profils_couts with (security_invoker = false) as
  select id, cout_horaire_charge from profils where voit_chiffres() and meme_agence(agence_id);

-- 5. Paramètres propres à chaque société (coordonnées bancaires, CGV, paiement, expéditeur)
create table if not exists parametres_agence (
  agence_id uuid primary key references agences(id) on delete cascade,
  raison_sociale text, adresse text, telephone text, email text, siret text,
  iban text, bic text, titulaire_compte text, lien_paiement text, cgv text, email_expediteur text,
  acompte_pct numeric, attestation_tva_actif boolean, message_relance_devis text,
  updated_at timestamptz default now()
);
alter table parametres_agence enable row level security;
drop policy if exists pa_lecture on parametres_agence;
create policy pa_lecture on parametres_agence for select using (meme_agence(agence_id) and (voit_chiffres() or peut_tout_voir()));
drop policy if exists pa_ecriture on parametres_agence;
create policy pa_ecriture on parametres_agence for all using (est_direction() and meme_agence(agence_id)) with check (est_direction() and meme_agence(agence_id));
grant select, insert, update on parametres_agence to authenticated;
insert into parametres_agence (agence_id, raison_sociale, iban, bic, titulaire_compte, lien_paiement, cgv, email_expediteur, acompte_pct, attestation_tva_actif, message_relance_devis)
select a.id, 'Les Menuiseries du Soleil', p.iban, p.bic, p.titulaire_compte, p.lien_paiement, p.cgv, p.email_expediteur, p.acompte_pct, p.attestation_tva_actif, p.message_relance_devis
from agences a cross join parametres p where a.nom = 'Fréjus' and p.id = 1
on conflict (agence_id) do nothing;
-- Les paramètres généraux (objectifs, trésorerie, coûts) sont ceux de Les Menuiseries du Soleil : réservés à son agence et au réseau
drop policy if exists param_lecture on parametres;
create policy param_lecture on parametres for select using (voit_chiffres() and meme_agence((select id from agences where nom = 'Fréjus' limit 1)));
drop policy if exists param_ecriture on parametres;
create policy param_ecriture on parametres for update using (est_direction() and meme_agence((select id from agences where nom = 'Fréjus' limit 1))) with check (est_direction() and meme_agence((select id from agences where nom = 'Fréjus' limit 1)));

-- 6. Notifications automatiques limitées à l'agence concernée
create or replace function tg_sav_apres() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'INSERT' and new.urgence = 'urgente' then
    for r in select id from profils where actif and role in ('direction', 'responsable') and (admin_reseau or agence_id = new.agence_id) loop
      perform notifier(r.id, 'SAV URGENT déclaré', new.numero || ' — ' || new.client_nom || ' : ' || new.produit, '/sav/' || new.id);
    end loop;
  end if;
  if (tg_op = 'INSERT' or new.assigne_a is distinct from old.assigne_a) then
    perform notifier(new.assigne_a, 'SAV attribué', new.numero || ' — ' || new.client_nom, '/sav/' || new.id);
  end if;
  if tg_op = 'UPDATE' and new.statut is distinct from old.statut then
    perform notifier(new.declare_par, 'SAV mis à jour', new.numero || ' : statut modifié', '/sav/' || new.id);
  end if;
  return null;
end $$;
create or replace function tg_demande_apres() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'INSERT' then
    for r in select id from profils where actif and role in ('direction', 'responsable', 'commercial') and (admin_reseau or agence_id = new.agence_id) loop
      perform notifier(r.id, 'Nouvelle demande de travaux', new.nom || coalesce(' — ' || new.ville, '') || coalesce(' : ' || left(new.projet, 60), ''), '/demandes');
    end loop;
  elsif new.commercial_id is distinct from old.commercial_id then
    perform notifier(new.commercial_id, 'Demande attribuée', new.nom || coalesce(' — ' || new.ville, ''), '/demandes');
  end if;
  return null;
end $$;
-- Le rapport hebdomadaire consolidé est réservé au réseau
do $$ begin
  execute replace(pg_get_functiondef('rapport_hebdo'::regproc), 'voit_chiffres()', 'est_reseau()');
end $$;
-- Règlement sur le chantier : coordonnées bancaires de la société de l'agence, sinon celles par défaut ; notification à la direction de l'agence
create or replace function reglement_terrain(p_chantier uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_ag uuid;
begin
  if not chantier_visible(p_chantier) then raise exception 'Chantier introuvable ou accès refusé.'; end if;
  select agence_id into v_ag from chantiers where id = p_chantier;
  select jsonb_build_object(
    'factures', coalesce((select jsonb_agg(x order by x->>'date') from (
        select jsonb_build_object('id', f.id, 'numero', f.numero, 'type', f.type, 'date', f.date_facture, 'echeance', f.date_echeance,
          'ttc', f.montant_ttc, 'regle', coalesce((select sum(e.montant_ttc) from encaissements e where e.facture_id = f.id), 0)) x
        from factures f where f.chantier_id = p_chantier and f.type <> 'avoir') s), '[]'::jsonb),
    'total_ttc', (select round(prix_vente_ht * (1 + taux_tva / 100), 2) from chantiers where id = p_chantier),
    'deja_facture_ttc', coalesce((select sum(montant_ttc) from factures where chantier_id = p_chantier), 0),
    'iban', pa.iban, 'bic', pa.bic, 'titulaire', coalesce(pa.titulaire_compte, pa.raison_sociale), 'lien_paiement', pa.lien_paiement,
    'espace', (select case when espace_client_actif then jeton_client end from chantiers where id = p_chantier),
    'email_client', (select cl.email from chantiers c join clients cl on cl.id = c.client_id where c.id = p_chantier)
  ) into v from (select 1) x left join parametres_agence pa on pa.agence_id = v_ag;
  return v;
end $$;
create or replace function notifier_chiffres_agence(p_agence uuid, p_titre text, p_message text, p_lien text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, titre, message, lien)
  select id, p_titre, p_message, p_lien from profils where actif and (role = 'direction' or acces_chiffres) and (admin_reseau or agence_id = p_agence)
$$;
do $$ begin
  execute replace(pg_get_functiondef('preparer_solde'::regproc),
    $r$insert into notifications (user_id, titre, message, lien)
    select pr.id, 'Facture de solde préparée sur le chantier', (select numero from chantiers where id = p_chantier) || ' — à vérifier et numéroter', '/chantiers/' || p_chantier
    from profils pr where pr.actif and (pr.role = 'direction' or pr.acces_chiffres);$r$,
    $r$perform notifier_chiffres_agence((select agence_id from chantiers where id = p_chantier), 'Facture de solde préparée sur le chantier', (select numero from chantiers where id = p_chantier) || ' — à vérifier et numéroter', '/chantiers/' || p_chantier);$r$);
  execute replace(pg_get_functiondef('encaisser_terrain'::regproc),
    $r$insert into notifications (user_id, titre, message, lien)
    select pr.id, 'Règlement reçu sur le chantier', v_f.dossier || ' — ' || to_char(p_montant, 'FM999G999D00') || ' € (' || p_mode || ') remis à ' || coalesce((select prenom || ' ' || nom from profils where id = auth.uid()), 'un poseur'), '/chantiers/' || v_f.chantier_id
    from profils pr where pr.actif and (pr.role = 'direction' or pr.acces_chiffres);$r$,
    $r$perform notifier_chiffres_agence((select agence_id from chantiers where id = v_f.chantier_id), 'Règlement reçu sur le chantier', v_f.dossier || ' — ' || to_char(p_montant, 'FM999G999D00') || ' € (' || p_mode || ') remis à ' || coalesce((select prenom || ' ' || nom from profils where id = auth.uid()), 'un poseur'), '/chantiers/' || v_f.chantier_id);$r$);
end $$;
revoke execute on function notifier_chiffres_agence(uuid, text, text, text) from public, anon, authenticated;

-- 7. Passerelles Revel'Home / Krafteo : un code par agence (les imports vont dans l'agence du code)
create table if not exists passerelles (
  jeton text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  agence_id uuid not null unique references agences(id) on delete cascade,
  created_at timestamptz default now()
);
alter table passerelles enable row level security;
insert into passerelles (jeton, agence_id)
select (select decrypted_secret from vault.decrypted_secrets where name = 'passerelle_token'), id from agences where nom = 'Fréjus'
on conflict do nothing;
create or replace function jeton_passerelle() returns text language plpgsql security definer set search_path = public as $$
declare v_ag uuid; v text;
begin
  if not voit_chiffres() then return null; end if;
  select agence_id into v_ag from profils where id = auth.uid();
  if v_ag is null then select id into v_ag from agences where nom = 'Fréjus' limit 1; end if;
  select jeton into v from passerelles where agence_id = v_ag;
  if v is null then insert into passerelles (agence_id) values (v_ag) returning jeton into v; end if;
  return v;
end $$;
create or replace function agence_passerelle(p_jeton text) returns uuid language sql stable security definer set search_path = public as $$
  select agence_id from passerelles where jeton = p_jeton
$$;
revoke execute on function agence_passerelle(text) from public, anon, authenticated;
