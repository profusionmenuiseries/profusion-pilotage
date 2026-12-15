-- 15/12/2026 — Décision de Xavier Maltzeff : ouvrir l'appli à 5 adhérents pilotes (DP Menuiserie, Ecobaie,
-- L'Habitat Français, Green Patrimoine, J2M Menuiserie) SANS double authentification.
-- Le garde-fou de 906 (« pas d'ouverture d'accès adhérent tant que la double authentification est désactivée ») est levé.
-- ⚠️ Écart à la directive (point 2 : MFA obligatoire pour les dirigeants), accepté par Xavier.
-- Pour remettre le garde-fou :
--   create trigger adherent_exige_mfa before insert on adherents_acces for each row execute function tg_adherent_exige_mfa();
drop trigger if exists adherent_exige_mfa on adherents_acces;
