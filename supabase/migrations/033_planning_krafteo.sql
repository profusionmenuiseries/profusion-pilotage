-- Rendez-vous importés de Krafteo : origine, référence (sans doublon) et intervenants
alter table evenements add column if not exists source_externe text, add column if not exists ref_externe text, add column if not exists intervenants text[];
create unique index if not exists evenements_ref_externe on evenements (source_externe, ref_externe);
