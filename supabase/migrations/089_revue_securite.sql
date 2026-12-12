-- Revue de sécurité (déc. 2026)
-- 1. Les rappels de planning ne peuvent être déclenchés que par la tâche planifiée.
revoke execute on function public.rappels_planning_envoyer() from public, anon, authenticated;
-- 2. La liste des gestionnaires d'une agence ne sert qu'aux automatismes internes.
revoke execute on function public.gestionnaires_agence(uuid) from authenticated;
-- 3. Un gestionnaire ne peut supprimer que les fichiers des dossiers qu'il voit (plus ceux d'une autre société).
drop policy if exists docs_suppression on storage.objects;
create policy docs_suppression on storage.objects for delete to authenticated using (
  bucket_id = 'documents' and (owner = auth.uid() or (est_gestion() and exists (select 1 from public.pieces_jointes pj where pj.chemin = objects.name)))
);
-- 4. Chemin de recherche figé sur les fonctions restantes.
alter function public.tg_cr_vers_sav() set search_path = public;
alter function public.rang_etape set search_path = public;
alter function public.tg_chantier_etape() set search_path = public;
alter function public.tables_annulables set search_path = public;
alter function public.norm_nom set search_path = public;
