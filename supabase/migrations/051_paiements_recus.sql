-- Paiements reçus du client, saisis directement sur le dossier (sans facture) : date, montant, mode, nature
create table if not exists paiements_recus (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  date_paiement date not null default current_date,
  montant_ttc numeric(12,2) not null check (montant_ttc <> 0),
  mode text not null default 'virement' check (mode in ('virement','cheque','carte','especes','prelevement','financement','autre')),
  nature text not null default 'acompte' check (nature in ('acompte','situation','solde','autre')),
  note text,
  created_by uuid references profils(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists paiements_recus_chantier_idx on paiements_recus (chantier_id);
alter table paiements_recus enable row level security;
create policy paiements_lecture on paiements_recus for select using (voit_chiffres() and chantier_visible(chantier_id));
create policy paiements_ecriture on paiements_recus for all using (voit_chiffres() and chantier_visible(chantier_id)) with check (voit_chiffres() and chantier_visible(chantier_id));
grant select, insert, update, delete on paiements_recus to authenticated;
