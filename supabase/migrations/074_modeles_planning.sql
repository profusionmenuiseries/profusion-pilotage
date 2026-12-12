-- Catégorie « Présence showroom » et tâches pré-remplies du planning (modèles : titre, type, horaires, jours, consignes)
alter type categorie_evt add value if not exists 'showroom';

create table if not exists modeles_planning (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid references agences(id) on delete cascade,
  nom text not null,
  categorie text not null default 'reunion',
  titre text,
  heure_debut text not null default '09:00',   -- HH:MM
  heure_fin text not null default '17:00',
  jours int[] not null default '{}',            -- jours proposés (0 = dimanche … 6 = samedi), vide = tous
  instructions text,
  actif boolean not null default true,
  ordre int not null default 0,
  created_at timestamptz not null default now()
);
drop trigger if exists modeles_planning_agence on modeles_planning;
create trigger modeles_planning_agence before insert on modeles_planning for each row execute function tg_intervenant_agence();
alter table modeles_planning enable row level security;
drop policy if exists modeles_planning_lire on modeles_planning;
create policy modeles_planning_lire on modeles_planning for select using (est_actif() and (agence_id is null or meme_agence(agence_id)));
drop policy if exists modeles_planning_ecrire on modeles_planning;
create policy modeles_planning_ecrire on modeles_planning for all
  using (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'))
  with check (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'));
grant select, insert, update, delete on modeles_planning to authenticated;

insert into modeles_planning (agence_id, nom, categorie, titre, heure_debut, heure_fin, jours, ordre)
select a.id, 'Présence showroom (samedi)', 'showroom', 'Présence showroom', '09:00', '16:30', '{6}', 1
from agences a where not exists (select 1 from modeles_planning m where m.agence_id = a.id and m.nom = 'Présence showroom (samedi)');

-- Chantiers de pose : demi-journée matin, après-midi, journée (titre laissé au nom du client quand un dossier est choisi)
insert into modeles_planning (agence_id, nom, categorie, titre, heure_debut, heure_fin, jours, ordre)
select a.id, x.nom, 'pose', 'Chantier de pose', x.hd, x.hf, '{}', x.o
from agences a cross join (values ('Pose — matin (8h-12h)', '08:00', '12:00', 2), ('Pose — après-midi (13h-17h)', '13:00', '17:00', 3), ('Pose — journée (8h-17h)', '08:00', '17:00', 4)) x(nom, hd, hf, o)
where not exists (select 1 from modeles_planning m where m.agence_id = a.id and m.nom = x.nom);
