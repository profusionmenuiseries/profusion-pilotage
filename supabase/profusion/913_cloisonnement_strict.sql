-- 913 — Cloisonnement strict entre adhérents (propre à ProFusion Pilotage).
-- 1. Aucun compte « administrateur réseau » ni « vue toutes sociétés » dans cette base : ces droits ouvriraient les
--    données de TOUS les adhérents (règles d'accès, notifications, relances). L'équipe ProFusion passe par la console
--    (usage seulement, table operateurs_console). La base refuse désormais tout compte portant ces droits.
-- 2. Les réglages communs (table parametres, ligne 1) sont lisibles par tous les adhérents : ils ne doivent contenir
--    aucune donnée d'entreprise (coordonnées bancaires, lien de paiement, expéditeur, destinataires, CGV).
--    Ces informations se règlent par société (parametres_agence).
alter table public.profils drop constraint if exists profusion_aucun_droit_reseau;
alter table public.profils add constraint profusion_aucun_droit_reseau
  check (admin_reseau is not true and vue_toutes is not true);

alter table public.parametres drop constraint if exists profusion_reglages_communs_sans_donnees_societe;
alter table public.parametres add constraint profusion_reglages_communs_sans_donnees_societe
  check (iban is null and bic is null and titulaire_compte is null and lien_paiement is null
         and email_expediteur is null and cgv is null and coalesce(cardinality(rapport_destinataires), 0) = 0);

-- 3. Le droit réseau ne peut plus rien ouvrir, même par erreur de données : la fonction répond toujours « non ».
create or replace function public.est_reseau()
returns boolean language sql stable security definer set search_path = public as $$ select false $$;
