-- Appliquée sur Supabase : colonne chantiers.revelhome (jsonb) + grant de colonne,
-- index unique devis_client(chantier_id, numero), secret vault 'passerelle_token' (non versionné).
alter table chantiers add column if not exists revelhome jsonb;
grant select (revelhome) on chantiers to authenticated;
create unique index if not exists devis_client_chantier_numero on devis_client (chantier_id, numero);
