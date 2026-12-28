# ProFusion Pilotage — règles du projet

Appli de gestion mise à disposition des adhérents du réseau ProFusion. Totalement indépendante de LMS Pilotage :
base Supabase dédiée (`funlmyruqluliggxiksh`, UE), déploiement dédié, données jamais partagées avec LMDS.

## Directive permanente sécurité, RGPD et qualité (décision de Xavier Maltzeff, déc. 2026)

1. **Priorité** : la sécurité (OWASP Top 10, OWASP ASVS niveau 2, recommandations ANSSI), la conformité RGPD/CNIL et la qualité
   passent avant la vitesse, l'esthétique et les nouvelles fonctions.
2. **Comptes** : MFA obligatoire pour tout compte administrateur (opérateurs de la console ProFusion, dirigeants d'adhérents).
3. **Cloisonnement** : chaque adhérent ne voit que ses données. Le cloisonnement est appliqué **dans la base (RLS)** et
   **côté serveur (fonctions)**, jamais seulement dans l'interface. La société d'une ligne est déduite par la base, jamais
   fournie par le navigateur. Tout nouveau tableau : RLS + politique restrictive `cloisonnement_vue` + test d'étanchéité
   entre deux sociétés fictives avant mise en production.
4. **Hébergement** : dans l'UE de préférence (Supabase eu-west-3). Tout sous-traitant qui traite des données d'adhérents
   (e-mail, SMS, IA…) doit être identifié et figurer au registre / contrat de sous-traitance.
5. **Secrets** : aucun secret dans le code, les logs, le frontend ou les messages de commit. Clés dans le coffre Supabase
   (vault) ou les secrets des fonctions. Seule la clé publique (publishable) est dans le frontend.
6. **Production** : aucune opération destructive ni modification sensible en production sans validation explicite de Xavier.
7. **Blocage** : une vulnérabilité critique ou élevée bloque la mise en production.
8. **Honnêteté** : ne jamais déclarer l'appli « sécurisée » ou « conforme » sans vérification réelle. Toujours distinguer
   **vérifié / non vérifié / partiel / nécessite une validation juridique**.
9. **Alerte** : signaler immédiatement tout risque, avec une alternative sûre.
10. Cette directive est reprise dans la documentation de chaque projet.

## Repères techniques

- Front : React + Vite, `VITE_MARQUE=profusion`. Les fonctions propres à ProFusion sont protégées par `estProfusion`.
- Migrations propres à cette base : `supabase/profusion/9xx_*.sql` (appliquées dans l'ordre).
- Fonctions serveur : `supabase/functions/*` ; `marque.ts` détecte l'instance ProFusion.
- Tests : `npm test` doit rester vert ; build : `VITE_MARQUE=profusion vite build`.
- Double authentification : `904_mfa_obligatoire.sql` (base) + `GardeDoubleAuth` (écran) + `mfaManquant()` (fonctions serveur).
  Toute nouvelle fonction serveur appelée par un utilisateur connecté doit appeler `mfaManquant(jwt)`.
- ⚠️ Double authentification DÉSACTIVÉE le 15/12/2026 à 15h29 à la demande de Xavier (réactivée puis retirée le même jour).
  La base bloque l'ouverture d'un accès adhérent tant qu'elle est désactivée. À réactiver AVANT toute donnée réelle
  (directive, point 2) : `update parametres set mfa_obligatoire = true where id = 1;`

## Règle de synchronisation avec LMS Pilotage (décision de Xavier, 12/12/2026)

- Toute modification faite sur ProFusion Pilotage est aussi faite sur LMS Pilotage (dépôt `profusionmenuiseries/lms-pilotage`,
  base `ivyaorkxieqtarhftoyv`), sauf ce qui est propre à ProFusion (double authentification, console réseau, marque).
- LMS est en production avec de vraies données : uniquement des migrations additives, testées d'abord dans une transaction
  annulée, avec test d'étanchéité ; mise en production après validation de Xavier (directive, point 6).
- Migrations ProFusion `supabase/profusion/9xx_*.sql` ↔ migrations LMS `supabase/migrations/0xx_*.sql` (même contenu, sans `mfa_ok`).

## Fonctions ajoutées le 12/12/2026

- 910 `tendance_carnet` (e-mail du lundi, Point du lundi) · 911 `liens_agenda` + fonction serveur `agenda` (flux iCalendar, jeton haché, révocable)
  · 912 `depots` (+ `stock_articles.depot_id`, `commandes.depot_id`, `transferer_stock`).
- Mode hors connexion : `src/lib/horsLigne.js` (comptes terrain uniquement, copie 3 jours, effacée à la déconnexion).

## Cloisonnement strict (913, 12/12/2026)

- Aucun droit « administrateur réseau » ni « vue toutes sociétés » dans cette base : refusé par la base (contrainte
  `profusion_aucun_droit_reseau`), `est_reseau()` répond toujours « non ». L'équipe ProFusion passe par la console (usage seulement).
- Réglages communs (`parametres`, ligne 1) : aucune donnée d'entreprise (contrainte `profusion_reglages_communs_sans_donnees_societe`).
- Test d'attaque du 12/12 (dirigeant d'une société fictive B contre la société A) : aucune lecture, écriture ni fonction n'a
  donné accès aux données de A. À rejouer avant chaque mise en production (script dans l'historique : lecture de toutes
  les tables/vues, changement de société affichée, élévation de droits, écritures, fonctions avec identifiants de A).
- 914 (12/12) : cohérence de société à l'écriture (`tg_coherence_societe` sur tâches, SAV, planning, comptes rendus, imports,
  heures, non-conformités, métrés, demandes) : une ligne, son dossier, son client et les personnes désignées doivent être
  de la même société. Testé : tous les rôles d'une société B refusés chez A, usage normal accepté.


## Connexions logiciels (915 appliquée le 12/12/2026 ; LMS 091 en attente)

- Paramètres > Connexions : chaque société enregistre sa clé API Revel'Home et sa clé connecteur ProDevis (ELCIA).
- Table `connexions_agence` sans accès direct (RLS, aucun droit) ; clé chiffrée dans `vault.secrets` (`cnx_<service>_<agence>`),
  jamais relisible par l'appli. RPC : `enregistrer_connexion`, `supprimer_connexion`, `etat_connexions` (sans la clé, direction de
  la société + MFA) ; `cle_connexion` et `noter_test_connexion` réservées à `service_role` (fonctions serveur).
- Test d'étanchéité du 12/12 (transaction annulée, deux sociétés fictives + un poseur + anonyme) : aucune lecture ni écriture croisée.
- Branchement réel (appel des API Revel'Home / ProDevis) à écrire quand la documentation API sera reçue.
- Console : colonne « Connexions » via `connexions_adherents()` (service_role) : branché / erreur / non + date, jamais la clé ni l'identifiant.

## Espace admin — démo par rôle (916, 13/12/2026)

- Console : « Voir l'appli comme… » (dirigeant, bureau, responsable, commercial, métreur, poseur, sous-traitant) → lien de connexion
  à usage unique vers le compte de démo du rôle (`demo_comptes`), UNIQUEMENT dans la société de démonstration (`societes.demo`).
  Garde en base : un compte de démo hors société de démo est refusé. Les comptes de démo n'ont pas de 2e facteur (données fictives).
- ⚠️ Ne JAMAIS saisir de données réelles dans la société de démonstration.
- Console : « Équipe ProFusion » (opérateurs) : ajout par e-mail, compte sans société, lien pour choisir le mot de passe.
- Le compte de Xavier (x.maltzeff@) est opérateur depuis le 13/12 (plus rattaché à la société de démo).
- Choix de Xavier (13/12) : PAS d'accès aux vraies données des adhérents (ni assistance, ni accès permanent) — 913 inchangé.


## Mise en service (15/12/2026)

- Vercel : double authentification active sur le compte. Supabase : protection contre les mots de passe compromis activée.
- Fonctions serveur redéployées sans adresse e-mail dans le code (espace-client v2 avec empreinte SHA-256 du devis signé, documents, relances, geocodage).
- Reste avant ouverture : cadre juridique (CGU, contrat de sous-traitance RGPD), test réel avec 2–3 adhérents pilotes.

## Ouverture pilote sans double authentification (917, 15/12/2026)

- Décision de Xavier : 5 adhérents pilotes (DP Menuiserie, Ecobaie, L'Habitat Français, Green Patrimoine, J2M Menuiserie)
  ouverts SANS double authentification. Le garde-fou `adherent_exige_mfa` (906) est supprimé par 917.
- ⚠️ Écart à la directive (point 2), accepté par Xavier. Risque : un mot de passe volé donne accès à toutes les données de la société.
- Ouverture faite par Xavier depuis la Console (« Ouvrir un accès ») : le mot de passe provisoire n'est jamais transmis à Claude.

## Envois d'e-mails gérés par chaque adhérent (15/12/2026)

- Paramètres (ProFusion, dirigeant) : onglets Objectifs et finances, E-mails et SMS (clé Brevo de SA société), Espace client, Automatisations.
- Contrôle en base : `enregistrer_reglages` (voit_chiffres + meme_agence), `enregistrer_cle_service` (direction + meme_agence), clé jamais relisible.
- Test d'étanchéité du 15/12 (transaction annulée) : dirigeant B refusé sur réglages, clé et lecture de A ; poseur refusé ; usage normal de B accepté.
- E-mails de connexion (mot de passe oublié, invitation…) : modèles FR au logo ProFusion dans Supabase Auth (`supabase/templates/auth/`).
  SMTP Brevo pré-rempli (expéditeur vérifié contact@profusionmenuiseries.com, smtp-relay.brevo.com:587, identifiant bd8643001@smtp-brevo.com) : identifiant et clé SMTP saisis par Xavier.

## Ouverture des 5 adhérents pilotes (15/12/2026, 16h03)

- DP Menuiserie (premium), Ecobaie, L'Habitat Français, Green Patrimoine, J2M Menuiserie (découverte) : société + agence + dirigeant
  (direction, accès chiffres), `reference_connect` = id ProFusion Connect. Invitation e-mail envoyée (SMTP Brevo, modèle ProFusion).
- Ouverture d'accès = invitation (`inviteUserByEmail`) : plus aucun mot de passe provisoire généré ni affiché. Annulation complète si une étape échoue.
- `console-reseau` accepte aussi l'action « ouvrir » appelée par la base (pg_net + `x-lms-secret` lu dans le coffre).
- Front : arrivée par un lien `type=invite|recovery` → écran « nouveau mot de passe » (`src/lib/auth.jsx`). Reporté sur LMS le 15/12.

## API Revel'Home branchée (918, 15/12/2026)

- Doc : https://aide.revelhome.app/fr/api-reference (API publique bêta, `X-API-Version: 2026.12-beta1`, clé `rvh_…` en Bearer).
- Fonction `revelhome` : `tester` (GET /v1/me), `synchroniser` (GET /v1/projects incrémental, lots de 200), `toutes` (cron horaire `revelhome-synchro`, sociétés au statut « ok »).
  Direction de la société uniquement ; clé lue par le serveur (`cle_connexion`), jamais envoyée au navigateur.
- Import commun avec la passerelle navigateur (`revelhome/import.ts`) : projets signés → client + dossier + devis ; non signés → « Demandes ».
- ⚠️ Montants NON repris (`MONTANTS_FIABLES = false`) : unité du champ `amount` non documentée (euros ou centimes). À vérifier sur un vrai compte puis activer.
- Non vérifié : aucun appel réel à l'API (pas encore de clé adhérent). Règlements, RDV et PV : pas d'endpoint de lecture (webhooks seulement, installés par Revel'Home).
- 918 : `connexions_agence.synchro_depuis / derniere_synchro / bilan_synchro`, `etat_connexions` enrichi, remise à zéro de la synchro si la clé change.
- Reporté sur LMS le 15/12 (migration LMS 095 = 915 + 918 sans `mfa_ok`, testée en transaction annulée + étanchéité A/B ; fonction `revelhome` déployée ; Paramètres > Connexions).
- 15/12 16h35 : 1re synchro API sur LMS Fréjus → doublons (ids prj_ ≠ anciens numéros) et infos écrasées (libellés, vues, dates, règlements).
  Restauré depuis `journal` (validé par Xavier). Correctif : rapprochement des anciens numéros (version API 2026.07-beta1, signature
  created_at + devis + adresse), jamais d'effacement de ce que l'API ne fournit pas, synchro refusée si statut ≠ « ok », simulation sans écriture.
  Simulation Fréjus après correctif : 919/919 anciens numéros trouvés, 171 dossiers + 506 contacts reconnus, 0 dossier créé, 3 contacts créés, 239 terminés ignorés.
  `amount` = TTC en euros (vérifié 7/8).
- 15/12 17h : synchro complète LMS Fréjus validée par Xavier (919 projets, 0 dossier créé, 28 contacts manquants créés, aucun champ effacé
  d'après le journal, 0 identifiant prj_). Marge incrémentale ramenée à 1 s (10 min relisait sans fin des centaines de projets modifiés
  à la même minute). Cron `revelhome-synchro` (17 * * * *) réactivé sur LMS.

## Report des nouveautés LMS (16/12/2026)

- Repris de LMS (14–16/12) : métré validé modifiable + heures prévues qui suivent, fusion de dossiers sans commande en double,
  cartes repliables du dossier, onglet Chantier réordonné, onglets sur plusieurs lignes, Demandes (montant du devis, colonne « Lu ? »,
  « Pas encore de devis » / « À traiter »), accueil sans fausse alerte Revel'Home, détection des nouvelles versions, notification « Devis signé ».
- Base : 919 = LMS 091 + 092 + 093 (aucune nouvelle table ; notifications limitées aux gestionnaires de la société du dossier). Appliquée le 16/12.
- Fonction `revelhome` redéployée (montant indicatif des devis non signés = TTC API ÷ 1,10).

## Design et textes : skill « appli-sans-look-ia »

Pour tout travail sur l'interface, les textes ou le code, appliquer `.claude/skills/appli-sans-look-ia/SKILL.md` (pas de look « généré par IA »). La directive sécurité / RGPD reste prioritaire.

## Logo de l'adhérent à l'ouverture (28/12/2026)

- `console-reseau` « ouvrir » accepte `logo` : image envoyée par la Console (data:image/png|jpeg|webp;base64) ou chemin du logo
  ProFusion Connect (/logos/… lu uniquement sur espace.profusionmenuiseries.fr). Type vérifié sur les premiers octets, 2 Mo max,
  jamais de SVG ; rangé dans le bucket `logos/<agence>/` puis `parametres_agence.reglages.logo_url`. Un échec n'empêche pas l'ouverture.
- Console : champ « Logo de l'entreprise » dans « Ouvrir un accès » ; l'écran de fin indique si le logo est en place.
- 28/12 : accès ouvert pour L'AGENCE STORISTE (premium, dirigeant Xavier via contact@lagencestoriste.fr, `reference_connect` = id Connect), logo Connect importé.

## Envois e-mails/SMS par le réseau (920, 28/12/2026)

- Les adhérents n'ont AUCUN abonnement Brevo à prendre : ils renseignent seulement l'adresse qui reçoit les réponses de leurs clients (Paramètres).
- Envoi par le compte Brevo unique de ProFusion : expéditeur = `expediteur_reseau` (coffre, domaine authentifié chez Brevo), nom affiché = raison sociale
  de l'adhérent, `replyTo` = adresse de l'adhérent. Clé `brevo_api_key` dans le coffre. Les deux sont saisies par Xavier dans Console › « E-mails et SMS
  des adhérents » (`envoi_reseau_regler`, clé vérifiée auprès de Brevo, jamais relisible).
- Un adhérent peut encore brancher sa propre clé Brevo (facultatif) : il envoie alors depuis sa propre adresse.
- `marque.ts` : `envoiPour()` (choix de l'envoi) + `compterEnvoi()` (consommation dans `envois_reseau`, par agence et par mois, jamais bloquant).
  Utilisé par messages-sortants, relances, gestion-utilisateurs, rapport-hebdo. LMS inchangé (`envoiPour` renvoie l'envoi direct).
- 920 : `envois_reseau` (RLS, aucun accès direct, politique restrictive), `compter_envoi`, `enregistrer_secret_reseau` (liste blanche), `etat_envoi_reseau` —
  réservés au serveur. Test d'étanchéité du 28/12 (transaction annulée) : utilisateur connecté refusé partout ; comptage OK.
- Console : colonne « Envois du mois » (e-mails / SMS par société). Quotas : comptage seulement, aucune limite appliquée (décision commerciale à prendre).
