-- Flèche « retour en arrière » : chacun peut annuler ses propres actions récentes (7 jours), à partir du journal.
-- Une action = un lot (toutes les écritures d'une même opération : même utilisateur, même instant).
alter table journal add column if not exists annule_le timestamptz;
alter table journal add column if not exists annule_par uuid;
create index if not exists journal_user_le on journal(user_id, le desc);

-- Tables suivies en plus
do $$ declare t text; begin
  foreach t in array array['stock_articles', 'stock_mouvements', 'equipes_pose', 'intervenants_externes', 'modeles_planning'] loop
    execute format('drop trigger if exists journal on %I', t);
    execute format('create trigger journal after insert or delete or update on %I for each row execute function tg_journal()', t);
  end loop;
end $$;

create or replace function tables_annulables() returns text[] language sql immutable as $$
  select array['evenements', 'taches', 'chantiers', 'clients', 'commandes', 'comptes_rendus', 'demandes', 'devis_client', 'encaissements', 'factures',
               'fournisseurs', 'jalons_chantier', 'sav', 'non_conformites', 'stock_articles', 'stock_mouvements', 'charges', 'mouvements_tresorerie',
               'temps_chantier', 'equipes_pose', 'intervenants_externes', 'modeles_planning']
$$;

-- Mes dernières actions annulables
create or replace function mes_actions(p_limite int default 20) returns table(le timestamptz, nb int, actions jsonb)
language sql stable security definer set search_path = public as $$
  select j.le, count(*)::int, jsonb_agg(jsonb_build_object('table', j.table_nom, 'action', j.action,
           'libelle', coalesce(x->>'titre', x->>'designation', x->>'numero', nullif(trim(concat_ws(' ', x->>'prenom', x->>'nom')), ''), x->>'intitule', x->>'objet', x->>'libelle'),
           'champs', case when j.action = 'modification' then (select jsonb_agg(k) from jsonb_object_keys(j.apres) k where k not in ('updated_at') and j.apres->k is distinct from j.avant->k) end) order by j.id)
  from journal j, lateral (select case when j.action = 'suppression' then j.avant else coalesce(j.apres, j.avant) end x) v
  where j.user_id = auth.uid() and j.annule_le is null and j.le > now() - interval '7 days' and j.table_nom = any(tables_annulables())
  group by j.le order by j.le desc limit greatest(1, least(p_limite, 50))
$$;

-- Annuler une action (un lot) : création -> suppression, modification -> valeurs d'avant, suppression -> remise en place
create or replace function annuler_action(p_le timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; cur jsonb; cols text; colsi text; n_cr int := 0; n_mod int := 0; n_sup int := 0; reste bigint[] := '{}'; passe int; avant_nb int;
begin
  if not est_actif() then raise exception 'Accès refusé'; end if;
  if not exists (select 1 from journal where user_id = auth.uid() and le = p_le and annule_le is null) then raise exception 'Cette action a déjà été annulée ou n''existe plus.'; end if;
  for r in select * from journal where user_id = auth.uid() and le = p_le and annule_le is null and table_nom = any(tables_annulables()) order by id desc loop
    if r.action = 'suppression' then reste := reste || r.id; continue; end if;
    execute format('select to_jsonb(t) from %I t where id::text = $1', r.table_nom) into cur using r.enregistrement_id;
    if r.action = 'creation' then
      if cur is null then continue; end if;
      if (cur - 'updated_at') <> (r.apres - 'updated_at') and not exists (select 1 from journal k where k.user_id = auth.uid() and k.le = p_le and k.table_nom = r.table_nom and k.enregistrement_id = r.enregistrement_id and k.action = 'modification') then
        raise exception 'Impossible d''annuler : « % » a été modifié depuis.', coalesce(cur->>'titre', cur->>'designation', cur->>'nom', cur->>'numero', r.table_nom);
      end if;
      execute format('delete from %I where id::text = $1', r.table_nom) using r.enregistrement_id;
      n_cr := n_cr + 1;
    elsif r.action = 'modification' then
      if cur is null then raise exception 'Impossible d''annuler : l''élément a été supprimé depuis.'; end if;
      if (cur - 'updated_at') <> (r.apres - 'updated_at') then
        raise exception 'Impossible d''annuler : « % » a été modifié depuis.', coalesce(cur->>'titre', cur->>'designation', cur->>'nom', cur->>'numero', r.table_nom);
      end if;
      select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
        where table_schema = 'public' and table_name = r.table_nom and is_generated = 'NEVER' and column_name <> 'id' and r.avant ? column_name;
      execute format('update %I t set (%s) = (select %s from jsonb_populate_record(null::%I, $1)) where id::text = $2', r.table_nom, cols, cols, r.table_nom) using r.avant, r.enregistrement_id;
      n_mod := n_mod + 1;
    end if;
  end loop;
  -- Suppressions : remises en place (parents d'abord : plusieurs passes si une ligne dépend d'une autre)
  for passe in 1..6 loop
    exit when coalesce(array_length(reste, 1), 0) = 0;
    avant_nb := array_length(reste, 1);
    for r in select * from journal where id = any(reste) order by id loop
      execute format('select to_jsonb(t) from %I t where id::text = $1', r.table_nom) into cur using r.enregistrement_id;
      if cur is not null then reste := array_remove(reste, r.id); continue; end if;
      select string_agg(quote_ident(column_name), ', ') into colsi from information_schema.columns
        where table_schema = 'public' and table_name = r.table_nom and is_generated = 'NEVER' and r.avant ? column_name;
      begin
        execute format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, $1)', r.table_nom, colsi, colsi, r.table_nom) using r.avant;
        reste := array_remove(reste, r.id); n_sup := n_sup + 1;
      exception when foreign_key_violation then null;
      end;
    end loop;
    exit when array_length(reste, 1) = avant_nb;
  end loop;
  if coalesce(array_length(reste, 1), 0) > 0 then raise exception 'Impossible de tout remettre : un élément lié a été supprimé depuis.'; end if;
  update journal set annule_le = now(), annule_par = auth.uid() where user_id = auth.uid() and le = p_le;
  -- Les écritures faites par l'annulation elle-même ne sont pas proposées à l'annulation
  update journal set annule_le = now(), annule_par = auth.uid() where user_id = auth.uid() and le = now() and annule_le is null;
  return jsonb_build_object('supprimes', n_cr, 'retablis', n_mod, 'remis', n_sup);
end $$;
revoke all on function annuler_action(timestamptz) from public, anon;
grant execute on function annuler_action(timestamptz) to authenticated;
revoke all on function mes_actions(int) from public, anon;
grant execute on function mes_actions(int) to authenticated;
