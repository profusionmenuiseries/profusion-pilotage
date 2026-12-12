-- Documents déjà mis en stock (factures, BL) : empreinte du contenu pour ne jamais les entrer deux fois
create table if not exists stock_documents (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid references agences(id) on delete cascade,
  fournisseur_id uuid references fournisseurs(id) on delete set null,
  numero text,
  empreinte text not null,
  empreinte_fichier text,
  nom_fichier text,
  chantier_id uuid references chantiers(id) on delete set null,
  nb_lignes int,
  auteur_id uuid references profils(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists stock_documents_empreinte on stock_documents(empreinte);
drop trigger if exists stock_documents_agence on stock_documents;
create trigger stock_documents_agence before insert on stock_documents for each row execute function tg_agence_defaut();
alter table stock_documents enable row level security;
drop policy if exists stock_documents_lire on stock_documents;
create policy stock_documents_lire on stock_documents for select using (est_actif() and meme_agence(agence_id));
drop policy if exists stock_documents_ecrire on stock_documents;
create policy stock_documents_ecrire on stock_documents for insert with check (est_actif() and meme_agence(agence_id));
grant select, insert on stock_documents to authenticated;
