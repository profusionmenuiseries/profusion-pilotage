-- Non-conformités de chantier : pièce défectueuse, problème fournisseur… déclarées par le poseur AVANT la fin de chantier.
-- Le dossier est classé « non conforme » tant qu'une non-conformité est ouverte.
create sequence if not exists non_conformite_seq;
create table if not exists non_conformites (
  id uuid primary key default gen_random_uuid(),
  numero text unique,
  agence_id uuid references agences(id) on delete cascade,
  chantier_id uuid not null references chantiers(id) on delete cascade,
  client_id uuid references clients(id) on delete set null,
  type text not null default 'piece_defectueuse' check (type in ('piece_defectueuse', 'probleme_fournisseur', 'piece_manquante', 'casse_transport', 'erreur_dimension', 'erreur_coloris', 'autre')),
  produit text,
  fournisseur_id uuid references fournisseurs(id) on delete set null,
  commande_id uuid references commandes(id) on delete set null,
  description text not null,
  bloquant boolean not null default true,            -- empêche de terminer le chantier
  statut text not null default 'ouverte' check (statut in ('ouverte', 'reclamation_fournisseur', 'piece_commandee', 'piece_recue', 'resolue')),
  cout_ht numeric,                                     -- coût pour l'entreprise (pièce, déplacement…)
  prise_en_charge_fournisseur numeric,
  solution text,
  declare_par uuid references profils(id) on delete set null default auth.uid(),
  resolu_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists non_conformites_chantier on non_conformites(chantier_id);

create or replace function tg_non_conformite_avant() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.numero is null then new.numero := 'NC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('non_conformite_seq')::text, 4, '0'); end if;
    if new.agence_id is null then select agence_id into new.agence_id from chantiers where id = new.chantier_id; end if;
    if new.client_id is null then select client_id into new.client_id from chantiers where id = new.chantier_id; end if;
  end if;
  if new.statut = 'resolue' and new.resolu_le is null then new.resolu_le := now(); end if;
  if new.statut <> 'resolue' then new.resolu_le := null; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists non_conformite_avant on non_conformites;
create trigger non_conformite_avant before insert or update on non_conformites for each row execute function tg_non_conformite_avant();

-- Prévenir le responsable du dossier, le commercial et la direction ; la commande concernée passe en « litige fournisseur »
create or replace function tg_non_conformite_apres() returns trigger language plpgsql security definer set search_path = public as $$
declare c record; u uuid; titre text; msg text;
begin
  select ch.numero, ch.responsable_id, ch.commercial_id, ch.agence_id, trim(concat_ws(' ', cl.prenom, cl.nom)) client
    into c from chantiers ch left join clients cl on cl.id = ch.client_id where ch.id = new.chantier_id;
  if tg_op = 'INSERT' then
    titre := 'Non-conformité ' || new.numero || ' — ' || coalesce(nullif(c.client, ''), c.numero);
    msg := coalesce(new.produit || ' : ', '') || left(new.description, 140);
    if new.commande_id is not null then update commandes set statut = 'litige' where id = new.commande_id and statut <> 'litige'; end if;
  elsif new.statut is distinct from old.statut and new.statut = 'resolue' then
    titre := 'Non-conformité résolue ' || new.numero || ' — ' || coalesce(nullif(c.client, ''), c.numero);
    msg := coalesce(new.solution, 'Le chantier peut être terminé.');
  else
    return null;
  end if;
  for u in select distinct x from unnest(array[c.responsable_id, c.commercial_id]
             || array(select id from profils where actif and role = 'direction' and agence_id = c.agence_id)) x where x is not null and x is distinct from auth.uid() loop
    perform notifier(u, titre, msg, '/chantiers/' || new.chantier_id);
  end loop;
  return null;
end $$;
drop trigger if exists non_conformite_apres on non_conformites;
create trigger non_conformite_apres after insert or update on non_conformites for each row execute function tg_non_conformite_apres();
drop trigger if exists journal on non_conformites;
create trigger journal after insert or delete or update on non_conformites for each row execute function tg_journal();

alter table non_conformites enable row level security;
drop policy if exists nc_lire on non_conformites;
create policy nc_lire on non_conformites for select using (est_actif() and meme_agence(agence_id));
-- Tout membre actif de l'agence (poseurs compris) peut déclarer
drop policy if exists nc_declarer on non_conformites;
create policy nc_declarer on non_conformites for insert with check (est_actif() and exists (select 1 from chantiers ch where ch.id = chantier_id and meme_agence(ch.agence_id)));
-- Suivi (statut, coûts, solution) : bureau, ou le déclarant tant qu'elle est ouverte
drop policy if exists nc_suivre on non_conformites;
create policy nc_suivre on non_conformites for update
  using (est_actif() and meme_agence(agence_id) and (mon_role() in ('direction', 'responsable', 'administration') or (declare_par = auth.uid() and statut = 'ouverte')))
  with check (est_actif() and meme_agence(agence_id));
drop policy if exists nc_supprimer on non_conformites;
create policy nc_supprimer on non_conformites for delete using (est_actif() and meme_agence(agence_id) and mon_role() in ('direction', 'responsable'));
grant select, insert, update, delete on non_conformites to authenticated;
grant usage on sequence non_conformite_seq to authenticated;

-- Photos et commentaires rattachés à la non-conformité
alter table pieces_jointes drop constraint if exists pieces_jointes_entite_check;
alter table pieces_jointes add constraint pieces_jointes_entite_check check (entite in ('tache', 'sav', 'chantier', 'client', 'evenement', 'fournisseur', 'commande', 'compte_rendu', 'non_conformite'));
alter table commentaires drop constraint if exists commentaires_entite_check;
alter table commentaires add constraint commentaires_entite_check check (entite in ('tache', 'sav', 'chantier', 'client', 'evenement', 'fournisseur', 'commande', 'non_conformite'));

create or replace function entite_visible(p_entite text, p_id uuid) returns boolean language plpgsql stable set search_path = public as $$
begin
  return case p_entite
    when 'tache' then exists(select 1 from taches where id = p_id)
    when 'sav' then exists(select 1 from sav where id = p_id)
    when 'chantier' then chantier_visible(p_id)
    when 'client' then exists(select 1 from clients where id = p_id)
    when 'evenement' then exists(select 1 from evenements where id = p_id)
    when 'fournisseur' then exists(select 1 from fournisseurs where id = p_id)
    when 'commande' then exists(select 1 from commandes where id = p_id)
    when 'compte_rendu' then exists(select 1 from comptes_rendus where id = p_id)
    when 'non_conformite' then exists(select 1 from non_conformites where id = p_id)
    else false end;
end $$;
