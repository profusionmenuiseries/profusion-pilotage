-- La colonne admin_reseau doit être lisible par l'application (droits par colonne sur profils)
grant select (admin_reseau) on profils to authenticated;
