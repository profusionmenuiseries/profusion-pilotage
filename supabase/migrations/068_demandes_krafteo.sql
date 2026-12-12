-- Contacts entrants repris de Krafteo (leads, RDV commerciaux, devis envoyés) dans les Demandes
alter table demandes add column if not exists ref_externe text;
alter table demandes add column if not exists devis_numero text;
alter table demandes add column if not exists montant_ht numeric;
alter table demandes add column if not exists etape_externe text;
alter table demandes add column if not exists derniere_activite timestamptz;
create unique index if not exists demandes_ref_externe on demandes(agence_id, source, ref_externe) where ref_externe is not null;
alter table demandes drop constraint if exists demandes_statut_check;
alter table demandes add constraint demandes_statut_check check (statut in ('nouvelle', 'contactee', 'rdv_pris', 'devis_envoye', 'convertie', 'perdue'));
alter table demandes drop constraint if exists demandes_source_check;
alter table demandes add constraint demandes_source_check check (source in ('site', 'profusion', 'telephone', 'salon', 'showroom', 'recommandation', 'revelhome', 'krafteo', 'autre'));
