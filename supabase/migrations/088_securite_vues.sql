-- Les heures de pointage ne sont plus lisibles sans connexion : la vue applique les droits de la personne connectée
-- (chacun voit les siennes, la direction celles de son agence). Aucune vue n'est ouverte aux visiteurs non connectés.
alter view public.v_pointage_jours set (security_invoker = on);
revoke select on public.v_pointage_jours, public.chantiers_terrain, public.v_agences_synthese from anon;
