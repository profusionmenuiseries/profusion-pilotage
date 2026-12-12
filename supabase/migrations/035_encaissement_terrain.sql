-- Sur le chantier, le poseur voit ce que le client doit encore (montants TTC à régler, jamais les coûts ni les marges),
-- peut préparer la facture de solde, montrer le QR code de virement et enregistrer un règlement reçu sur place.
create or replace function reglement_terrain(p_chantier uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not chantier_visible(p_chantier) then raise exception 'Chantier introuvable ou accès refusé.'; end if;
  select jsonb_build_object(
    'factures', coalesce((select jsonb_agg(x order by x->>'date') from (
        select jsonb_build_object('id', f.id, 'numero', f.numero, 'type', f.type, 'date', f.date_facture, 'echeance', f.date_echeance,
          'ttc', f.montant_ttc, 'regle', coalesce((select sum(e.montant_ttc) from encaissements e where e.facture_id = f.id), 0)) x
        from factures f where f.chantier_id = p_chantier and f.type <> 'avoir') s), '[]'::jsonb),
    'total_ttc', (select round(prix_vente_ht * (1 + taux_tva / 100), 2) from chantiers where id = p_chantier),
    'deja_facture_ttc', coalesce((select sum(montant_ttc) from factures where chantier_id = p_chantier), 0),
    'iban', p.iban, 'bic', p.bic, 'titulaire', coalesce(p.titulaire_compte, 'Les Menuiseries du Soleil'), 'lien_paiement', p.lien_paiement,
    'espace', (select case when espace_client_actif then jeton_client end from chantiers where id = p_chantier),
    'email_client', (select cl.email from chantiers c join clients cl on cl.id = c.client_id where c.id = p_chantier)
  ) into v from parametres p where p.id = 1;
  return v;
end $$;

create or replace function preparer_solde(p_chantier uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_ch record; v_deja numeric; v_reste numeric; v_id uuid;
begin
  if not chantier_visible(p_chantier) then raise exception 'Chantier introuvable ou accès refusé.'; end if;
  select id, prix_vente_ht, taux_tva, est_demo into v_ch from chantiers where id = p_chantier;
  select coalesce(sum(montant_ht), 0) into v_deja from factures where chantier_id = p_chantier;
  v_reste := round(coalesce(v_ch.prix_vente_ht, 0) - v_deja, 2);
  if v_reste <= 1 then raise exception 'Tout est déjà facturé sur ce dossier.'; end if;
  insert into factures (chantier_id, type, date_facture, date_echeance, montant_ht, taux_tva, est_demo, created_by)
    values (p_chantier, 'solde', current_date, current_date, v_reste, coalesce(v_ch.taux_tva, 10), coalesce(v_ch.est_demo, false), auth.uid())
    returning id into v_id;
  insert into notifications (user_id, titre, message, lien)
    select pr.id, 'Facture de solde préparée sur le chantier', (select numero from chantiers where id = p_chantier) || ' — à vérifier et numéroter', '/chantiers/' || p_chantier
    from profils pr where pr.actif and (pr.role = 'direction' or pr.acces_chiffres);
  return v_id;
end $$;

create or replace function encaisser_terrain(p_facture uuid, p_montant numeric, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
declare v_f record; v_reste numeric;
begin
  select f.id, f.chantier_id, f.montant_ttc, f.numero, c.numero as dossier into v_f from factures f join chantiers c on c.id = f.chantier_id where f.id = p_facture;
  if v_f.id is null or not chantier_visible(v_f.chantier_id) then raise exception 'Facture introuvable ou accès refusé.'; end if;
  if p_mode not in ('cheque', 'carte', 'especes', 'virement') then raise exception 'Mode de règlement inconnu.'; end if;
  v_reste := v_f.montant_ttc - coalesce((select sum(montant_ttc) from encaissements where facture_id = p_facture), 0);
  if p_montant <= 0 or p_montant > v_reste + 0.01 then raise exception 'Montant supérieur au reste à payer (% €).', round(v_reste, 2); end if;
  insert into encaissements (facture_id, date_encaissement, montant_ttc, mode, created_by) values (p_facture, current_date, round(p_montant, 2), p_mode, auth.uid());
  insert into notifications (user_id, titre, message, lien)
    select pr.id, 'Règlement reçu sur le chantier', v_f.dossier || ' — ' || to_char(p_montant, 'FM999G999D00') || ' € (' || p_mode || ') remis à ' || coalesce((select prenom || ' ' || nom from profils where id = auth.uid()), 'un poseur'), '/chantiers/' || v_f.chantier_id
    from profils pr where pr.actif and (pr.role = 'direction' or pr.acces_chiffres);
end $$;

revoke execute on function reglement_terrain(uuid), preparer_solde(uuid), encaisser_terrain(uuid, numeric, text) from public, anon;
grant execute on function reglement_terrain(uuid), preparer_solde(uuid), encaisser_terrain(uuid, numeric, text) to authenticated;
