-- Planning : rendez-vous « à confirmer » (affiché hachuré, comme dans Krafteo, jusqu'à sa confirmation)
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.evenements'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%statut%';
  if c is not null then execute format('alter table evenements drop constraint %I', c); end if;
end $$;
alter table evenements add constraint evenements_statut_check check (statut in ('a_confirmer', 'prevu', 'en_cours', 'termine', 'annule'));
-- Les rappels à l'équipe partent aussi pour les rendez-vous à confirmer
do $$ begin execute replace(pg_get_functiondef('public.rappels_planning_envoyer'::regproc), $q$where statut in ('prevu', 'en_cours')$q$, $q$where statut in ('a_confirmer', 'prevu', 'en_cours')$q$); end $$;
