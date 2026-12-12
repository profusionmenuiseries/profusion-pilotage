-- Aucune fonction de la base n'est appelable sans être connecté (sauf l'indicateur de premier démarrage)
revoke execute on all functions in schema public from anon, public;
grant execute on function public.premier_demarrage() to anon;
-- Tâches planifiées et fonctions internes : réservées au serveur (service_role)
revoke execute on function public.rappels_planning_envoyer(), public.rappels_quotidiens(), public.automatismes_quotidiens(),
  public.appeler_fonction_lms(text, jsonb), public.notifier(uuid, text, text, text), public.notifier_une_fois(uuid, text, text, text),
  public.notifier_chiffres_agence(uuid, text, text, text), public.agence_passerelle(text), public.parametres_agence_effectifs(uuid),
  public.avancer_dossier(uuid, text), public.activer_espace_client_service(uuid), public.usage_adherents(), public.cle_agence(uuid, text),
  public.fusionner_evenements(uuid, uuid) from authenticated;
alter function public.rang_etape(text) set search_path = public;
alter function public.tables_annulables() set search_path = public;
alter function public.norm_nom(text) set search_path = public;
alter default privileges in schema public revoke execute on functions from anon, public;
