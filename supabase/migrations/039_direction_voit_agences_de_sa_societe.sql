-- Une société peut avoir plusieurs agences (ex. MFA : Montauroux + Peymeinade).
-- La direction d'une société voit toutes les agences de SA société ; les autres profils restent sur leur agence.
create or replace function meme_agence(p_agence uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif and (pr.admin_reseau or (pr.agence_id is not null and (p_agence = pr.agence_id
      or (pr.role = 'direction' and exists (select 1 from agences a1 join agences a2 on a2.societe_id = a1.societe_id
            where a1.id = pr.agence_id and a2.id = p_agence and a1.societe_id is not null)))))
    from profils pr where pr.id = auth.uid()), false)
$$;
create or replace function voit_agence(p_agence uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.actif and (pr.admin_reseau or (pr.role in ('direction', 'responsable', 'administration') and pr.agence_id is not null and (p_agence = pr.agence_id
      or (pr.role = 'direction' and exists (select 1 from agences a1 join agences a2 on a2.societe_id = a1.societe_id
            where a1.id = pr.agence_id and a2.id = p_agence and a1.societe_id is not null)))))
    from profils pr where pr.id = auth.uid()), false)
$$;
