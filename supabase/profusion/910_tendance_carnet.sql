-- 910 — Tendance du carnet de commandes sur plusieurs semaines (e-mail du lundi et « Point du lundi »)
-- Carnet à une date D : affaires signées au plus tard le D, pas encore posées au D, non perdues.
-- Reconstitué à partir des dates du dossier (pas d'historique d'étapes) : c'est une estimation.
-- Accès :
--   * utilisateur connecté : seulement les sociétés dont il voit les chiffres (voit_agence + dans_vue) ;
--   * appel serveur (clé de service, rapport du lundi) : p_agence obligatoire.
--   * anonyme : refusé (droit d'exécution retiré).
create or replace function public.tendance_carnet(p_agence uuid default null, p_semaines int default 4)
returns table (semaine date, montant numeric, nb integer, heures numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  v_lundi date := date_trunc('week', current_date)::date;
  v_serveur boolean := auth.uid() is null;
begin
  if v_serveur and p_agence is null then
    raise exception 'Société obligatoire';
  end if;
  return query
  with semaines as (
    select (v_lundi - (i * 7))::date as d
    from generate_series(0, greatest(1, least(coalesce(p_semaines, 4), 26)) - 1) i
  ),
  affaires as (
    select c.id, c.prix_vente_ht, c.heures_prevues, c.date_signature,
           -- date à laquelle l'affaire a quitté le carnet (posée)
           coalesce(c.date_fin_reelle,
                    case when c.etape in ('pose','reception','facturation','encaisse','cloture')
                         then coalesce(c.date_pose_prevue, c.date_signature) end) as sortie
    from chantiers c
    where c.date_signature is not null
      and c.etape <> 'perdu'
      and c.archive_le is null
      and (p_agence is null or c.agence_id = p_agence)
      and (v_serveur or (voit_agence(c.agence_id) and dans_vue(c.agence_id)))
  )
  select s.d,
         coalesce(sum(a.prix_vente_ht), 0)::numeric,
         count(a.id)::int,
         coalesce(sum(greatest(coalesce(a.heures_prevues, 0), 0)), 0)::numeric
  from semaines s
  left join affaires a on a.date_signature <= s.d and (a.sortie is null or a.sortie > s.d)
  group by s.d
  order by s.d;
end $$;

revoke all on function public.tendance_carnet(uuid, int) from public, anon;
grant execute on function public.tendance_carnet(uuid, int) to authenticated, service_role;
