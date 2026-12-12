-- Contacts Revel'Home (projets non signés) dans « Demandes » : pas de notification pour l'historique
create or replace function tg_demande_apres() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; recent boolean;
begin
  recent := new.source not in ('krafteo', 'revelhome') or (case when tg_op = 'INSERT' then new.created_at else coalesce(new.derniere_activite, new.created_at) end) > now() - interval '2 days';
  if not recent then return null; end if;
  if tg_op = 'INSERT' then
    for r in select id from profils where actif and role in ('direction', 'responsable', 'commercial') and (admin_reseau or agence_id = new.agence_id) loop
      perform notifier(r.id, case when new.source = 'revelhome' then 'Nouveau contact (Revel''Home)' else 'Nouvelle demande de travaux' end, new.nom || coalesce(' — ' || new.ville, '') || coalesce(' : ' || left(new.projet, 60), ''), '/demandes');
    end loop;
  elsif new.commercial_id is distinct from old.commercial_id then
    perform notifier(new.commercial_id, 'Demande attribuée', new.nom || coalesce(' — ' || new.ville, ''), '/demandes');
  end if;
  return null;
end $$;
