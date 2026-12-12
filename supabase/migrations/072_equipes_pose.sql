-- Équipes de pose : un binôme (ou plus) planifié d'un bloc. Une seule intervention au planning, visible par chaque membre.
create table if not exists equipes_pose (
  id uuid primary key default gen_random_uuid(),
  agence_id uuid references agences(id) on delete cascade,
  nom text not null,
  couleur text,
  membres uuid[] not null default '{}',      -- comptes LMS (poseurs…)
  externes text[] not null default '{}',     -- intervenants sans compte (noms)
  actif boolean not null default true,
  created_at timestamptz not null default now()
);
drop trigger if exists equipes_pose_agence on equipes_pose;
create trigger equipes_pose_agence before insert on equipes_pose for each row execute function tg_intervenant_agence();
alter table equipes_pose enable row level security;
drop policy if exists equipes_pose_lire on equipes_pose;
create policy equipes_pose_lire on equipes_pose for select using (est_actif() and meme_agence(agence_id));
drop policy if exists equipes_pose_ecrire on equipes_pose;
create policy equipes_pose_ecrire on equipes_pose for all
  using (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'))
  with check (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable', 'administration'));
grant select, insert, update, delete on equipes_pose to authenticated;

-- Prénoms saisis avec une espace en trop (« Jeremy  Damaninis »)
update profils set prenom = trim(prenom) where prenom <> trim(prenom);
update profils set nom = trim(nom) where nom <> trim(nom);

-- Doublons au planning : un même poseur apparaissait deux fois (son compte LMS + son nom venu de Krafteo, écrit autrement).
-- Les noms qui correspondent à un compte deviennent cette personne (responsable ou équipe), et sont retirés des noms libres.
create temp table corresp as
select n as nom, p.id as profil from (select distinct unnest(intervenants) n from evenements) x
join profils p on p.actif and (
  lower(translate(n, 'éèêëàâîïôûüç', 'eeeeaaiiouuc')) in (lower(translate(p.prenom || ' ' || p.nom, 'éèêëàâîïôûüç', 'eeeeaaiiouuc')), lower(translate(p.nom || ' ' || p.prenom, 'éèêëàâîïôûüç', 'eeeeaaiiouuc')))
  or (n = 'Joris KHEREL' and p.nom = 'Kehrel'));
with m as (
  select e.id, array_agg(c.profil order by array_position(e.intervenants, c.nom)) ids, array_agg(c.nom) noms
  from evenements e join corresp c on c.nom = any(e.intervenants) group by e.id
)
update evenements e set
  responsable_id = coalesce(e.responsable_id, m.ids[1]),
  equipe = (select coalesce(array_agg(distinct u), '{}') from unnest(coalesce(e.equipe, '{}') || m.ids) u where u is distinct from coalesce(e.responsable_id, m.ids[1])),
  intervenants = (select coalesce(array_agg(n order by o), '{}') from unnest(e.intervenants) with ordinality t(n, o) where not n = any(m.noms))
from m where m.id = e.id;

-- Intervenants sans compte, repris du planning, écrits proprement
update evenements set intervenants = (select array_agg(case n when 'Romain COMBE' then 'Romain Combe' when 'Ugo LITRICO' then 'Ugo Litrico' when 'Anthony GARITO' then 'Anthony Garito' else n end order by o) from unnest(intervenants) with ordinality t(n, o))
where intervenants && array['Romain COMBE', 'Ugo LITRICO', 'Anthony GARITO'];
insert into intervenants_externes (agence_id, prenom, nom, entreprise, metier)
select '1bf11bba-b22e-4959-9f29-d36d6371bb4b', x.prenom, x.nom, x.entreprise, x.metier
from (values ('Romain', 'Combe', null, 'Sous-traitant poseur'), ('Thomas', 'Pepitone', null, 'Sous-traitant poseur'), ('Ugo', 'Litrico', null, 'Sous-traitant poseur'),
             ('Anthony', 'Garito', null, 'Sous-traitant poseur'), (null, 'Menuiseries Mathieu', 'Menuiseries Mathieu', 'Sous-traitant poseur')) x(prenom, nom, entreprise, metier)
where not exists (select 1 from intervenants_externes i where i.nom = x.nom and coalesce(i.prenom, '') = coalesce(x.prenom, ''));

-- Les deux équipes de pose de Fréjus
insert into equipes_pose (agence_id, nom, couleur, membres, externes)
select '1bf11bba-b22e-4959-9f29-d36d6371bb4b', 'Équipe Jérémy & Romain', '#109CF1', array[(select id from profils where nom = 'Damaninis' limit 1)], array['Romain Combe']
where not exists (select 1 from equipes_pose where nom = 'Équipe Jérémy & Romain');
insert into equipes_pose (agence_id, nom, couleur, membres, externes)
select '1bf11bba-b22e-4959-9f29-d36d6371bb4b', 'Équipe Joris & Thomas', '#E91A1A', array[(select id from profils where nom = 'Kehrel' limit 1)], array['Thomas Pepitone']
where not exists (select 1 from equipes_pose where nom = 'Équipe Joris & Thomas');
