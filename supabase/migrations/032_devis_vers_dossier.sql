-- Les devis font foi : prix, TVA, date de signature et étape du dossier se recalculent
-- dès qu'un devis est ajouté, modifié, signé ou retiré (saisie, signature en ligne, ProDevis, Revel'Home).
create or replace function devis_vers_dossier() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ch uuid := coalesce(new.chantier_id, old.chantier_id);
  v_signe numeric; v_max numeric; v_tva numeric; v_date date; v_nb_signes int; v_etape text;
begin
  select count(*) filter (where statut = 'signe'),
         sum(montant_ht) filter (where statut = 'signe'),
         max(montant_ht) filter (where statut <> 'refuse'),
         min(signe_le)::date filter (where statut = 'signe')
    into v_nb_signes, v_signe, v_max, v_date
    from devis_client where chantier_id = v_ch;
  select taux_tva into v_tva from devis_client where chantier_id = v_ch and montant_ht is not null
    order by (statut = 'signe') desc, montant_ht desc limit 1;
  select etape into v_etape from chantiers where id = v_ch;
  if v_nb_signes > 0 then
    update chantiers set prix_vente_ht = coalesce(v_signe, prix_vente_ht), taux_tva = coalesce(v_tva, taux_tva),
      date_signature = coalesce(date_signature, v_date, current_date),
      etape = case when etape in ('prospect', 'devis', 'perdu') then 'devis_signe' else etape end
    where id = v_ch;
  elsif v_etape in ('prospect', 'devis') and v_max is not null then
    update chantiers set prix_vente_ht = v_max, taux_tva = coalesce(v_tva, taux_tva) where id = v_ch;
  end if;
  return null;
end $$;
drop trigger if exists devis_vers_dossier on devis_client;
create trigger devis_vers_dossier after insert or delete or update of montant_ht, taux_tva, statut, signe_le on devis_client
  for each row execute function devis_vers_dossier();
