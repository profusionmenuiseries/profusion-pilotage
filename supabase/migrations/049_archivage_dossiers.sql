-- Archivage des dossiers terminés : ils sortent du suivi et des listes, restent consultables dans « Archivés »
alter table chantiers add column if not exists archive_le timestamptz, add column if not exists archive_par uuid references profils(id);
grant select (archive_le, archive_par), update (archive_le, archive_par) on chantiers to authenticated;
create index if not exists chantiers_archive_idx on chantiers (archive_le) where archive_le is not null;
