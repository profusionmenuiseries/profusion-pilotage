-- Catalogue de toiles (Dickson et autres) : collections, références, images officielles importées.
-- Les métrés enregistrent une copie de la toile choisie (référence, nom, collection) : désactiver ou supprimer
-- une référence du catalogue ne modifie jamais un métré existant.

create table if not exists toiles_collections (
  id uuid primary key default gen_random_uuid(),
  marque text not null default 'Dickson',
  nom text not null,
  description text,
  applications text[] not null default '{}', -- store_banne, store_coffre, store_veranda, store_vertical, pergola, remplacement ; vide = non renseigné
  laizes text,
  ordre int not null default 100,
  actif boolean not null default true,
  created_at timestamptz not null default now(),
  unique (marque, nom)
);
create table if not exists toiles (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references toiles_collections(id) on delete cascade,
  reference text not null,
  nom text not null,
  couleur text,          -- couleur dominante
  motif text check (motif in ('unis', 'rayures_classiques', 'rayures_fantaisie', 'chines_tweed', 'piques', 'link', 'flammes', 'switch', 'jacquard')),
  laize text,
  teinte_hex text,       -- teinte d'affichage si aucune image
  image_chemin text,     -- image officielle importée (bucket « toiles »)
  actif boolean not null default true,
  source text,
  updated_at timestamptz not null default now(),
  unique (collection_id, reference)
);
create index if not exists toiles_collection_idx on toiles (collection_id);

alter table toiles_collections enable row level security;
alter table toiles enable row level security;
drop policy if exists tc_lecture on toiles_collections;
create policy tc_lecture on toiles_collections for select to authenticated using (true);
drop policy if exists tc_admin on toiles_collections;
create policy tc_admin on toiles_collections for all to authenticated using (est_reseau()) with check (est_reseau());
drop policy if exists t_lecture on toiles;
create policy t_lecture on toiles for select to authenticated using (true);
drop policy if exists t_admin on toiles;
create policy t_admin on toiles for all to authenticated using (est_reseau()) with check (est_reseau());
grant select, insert, update, delete on toiles_collections, toiles to authenticated;

-- Images des toiles : bucket public en lecture (échantillons), écriture réservée à l'administration du réseau
insert into storage.buckets (id, name, public) values ('toiles', 'toiles', true) on conflict (id) do nothing;
drop policy if exists toiles_img_lecture on storage.objects;
create policy toiles_img_lecture on storage.objects for select using (bucket_id = 'toiles');
drop policy if exists toiles_img_ecriture on storage.objects;
create policy toiles_img_ecriture on storage.objects for insert to authenticated with check (bucket_id = 'toiles' and est_reseau());
drop policy if exists toiles_img_maj on storage.objects;
create policy toiles_img_maj on storage.objects for update to authenticated using (bucket_id = 'toiles' and est_reseau());
drop policy if exists toiles_img_suppr on storage.objects;
create policy toiles_img_suppr on storage.objects for delete to authenticated using (bucket_id = 'toiles' and est_reseau());

-- Gammes Dickson (distinctes, jamais mélangées). Compatibilités à renseigner dans Paramètres › Catalogue de toiles.
insert into toiles_collections (marque, nom, ordre) values
  ('Dickson', 'Orchestra', 10), ('Dickson', 'Orchestra Goldies', 20), ('Dickson', 'Orchestra Max', 30), ('Dickson', 'Infinity', 40),
  ('Dickson', 'Origin', 50), ('Dickson', 'Spark', 60), ('Dickson', 'Opéra', 70), ('Dickson', 'SWK ZIP', 80), ('Dickson', 'SWK TOP', 90), ('Dickson', 'SWK6', 100)
on conflict (marque, nom) do nothing;

-- Orchestra : références relevées sur la fiche officielle « Natural Orchestra » (Dickson-Constant, édition octobre 2022, laize 120 cm).
-- Le reste de la collection s'importe depuis le fichier catalogue Dickson (Paramètres › Catalogue de toiles).
insert into toiles (collection_id, reference, nom, motif, laize, source)
select c.id, x.reference, x.nom, x.motif, '120 cm', 'Fiche Dickson « Natural Orchestra » (10/2022)'
from toiles_collections c, (values
  ('8921', 'BS Bruyère - Naturel', null),
  ('D305', 'Naples Bruyère', null),
  ('U810', 'Craie Link', 'link'),
  ('U811', 'Hêtre Link', 'link'),
  ('D307', 'Naples Lin', null),
  ('7133', 'Naturel', null),
  ('8935', 'Hardelot Beige', null),
  ('D103', 'Manosque Beige', null),
  ('7548', 'Ivoire', null),
  ('U335', 'Gypse Piqué', 'piques'),
  ('D306', 'Naples Chanvre', null),
  ('8902', 'Beige', null),
  ('D554', 'Fjord Sable', null),
  ('6020', 'Grège', null),
  ('D556', 'Solstice Ebène', null),
  ('D555', 'Harmonie Brun', null),
  ('8776', 'Cacao', null),
  ('U410', 'Moka Piqué', 'piques'),
  ('8891', 'Toast', null),
  ('8779', 'Bruyère Chiné', 'chines_tweed'),
  ('8200', 'Chanvre', null),
  ('U768', 'Ebène Piqué', 'piques'),
  ('U235', 'Chaume Piqué', 'piques'),
  ('U224', 'Brownie', null),
  ('U812', 'Fumé Link', 'link'),
  ('U337', 'Daim Piqué', 'piques'),
  ('8904', 'Lin Chiné', 'chines_tweed'),
  ('U370', 'Papyrus Tweed', 'chines_tweed'),
  ('7972', 'Perle Flammé', 'flammes'),
  ('0613', 'Marron', null),
  ('U137', 'Vison Tweed', 'chines_tweed'),
  ('U371', 'Chamois Tweed', 'chines_tweed'),
  ('U140', 'Gazelle Tweed', 'chines_tweed'),
  ('U813', 'Cuir Link', 'link'),
  ('0681', 'Dune', null)
) as x(reference, nom, motif)
where c.marque = 'Dickson' and c.nom = 'Orchestra'
on conflict (collection_id, reference) do nothing;
