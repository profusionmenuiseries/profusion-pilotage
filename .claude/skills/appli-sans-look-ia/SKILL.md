---
name: appli-sans-look-ia
description: Pour concevoir ou revoir les applis et sites du groupe (ProFusion Connect, Emporium Pilotage, LMS Pilotage…) afin que l'interface, les textes et le code ne fassent pas « générés par IA ».
---

# Appli sans look IA

Objectif : des applis qui ressemblent à des outils pensés par des gens du métier (menuiserie, fermeture, protection solaire), pas à un template sorti d'un générateur.

**Priorité absolue** : ce skill ne passe jamais avant la directive sécurité / RGPD / qualité de Xavier (OWASP, ANSSI, CNIL, MFA admin, cloisonnement adhérents, aucun secret dans le code). En cas de conflit, la sécurité gagne.

## 1. Interface (le plus visible)

À éviter, ce sont les signatures des applis générées :
- Dégradés violet/bleu, fonds « glassmorphism », halos lumineux.
- Un emoji devant chaque titre, bouton ou ligne de menu.
- Grilles de cartes identiques partout, toutes arrondies au maximum avec la même ombre.
- Hero énorme avec titre ronflant + sous-titre + deux boutons, sur une appli interne.
- Icônes décoratives sans fonction, étoiles « ✨ IA », badges « Nouveau » partout.
- Police unique par défaut sans hiérarchie.

À faire :
- Partir de la charte de la marque concernée (logo, couleurs ProFusion / LMDS / Emporium), une couleur d'accent, le reste neutre.
- Densité d'outil métier : tableaux lisibles, filtres, chiffres alignés à droite, unités (€ HT, m², ml).
- Hiérarchie nette : un titre de page, des sections, pas de décor.
- Arrondis et ombres sobres et cohérents.
- Vraies données ou données de démo réalistes (noms de fournisseurs, références de chantiers plausibles), jamais « Lorem ipsum » ni « John Doe ».
- États vides utiles : dire quoi faire, pas une illustration mignonne.

## 1 bis. Liste noire visuelle (inspirée du profil unslop « react-design » de mshumer)

Règle générale : ne pas remplacer un motif standard par un autre motif standard. Partir du contenu réel et du besoin de l'écran.

**Mise en page (surtout sites vitrines LMDS, Storiste, ProFusion, Ombre & Habitat)**
- Pas l'enchaînement automatique hero → chiffres → fonctionnalités → tarifs → témoignages → CTA final.
- Pas de hero centré en colonne étroite avec deux boutons dessous.
- Pas de rangée de statistiques sous le hero ni de bande de logos « pour remplir ».
- Pas de sections pleine hauteur pour étirer un contenu maigre, ni de grands vides entre sections.
- Pas de barre de navigation fixe en verre flou par défaut.

**Visuels**
- Pas de halos, orbes flous ou brumes derrière le hero ; pas d'empilement de dégradés.
- Pas de fond anthracite à lueurs cyan/violet, ni de fond crème à accents pastel « rassurants » par réflexe.
- Pas de mot du titre en texte dégradé.
- Pas de cartes en verre dépoli, de trames de points, de grilles décoratives ou de faux grain.
- Préférer de vraies photos de chantiers, de poses et de produits (Adobe Stock sous licence ou photos maison).

**Typographie**
- Pas Inter par défaut ; pas d'association réflexe « serif d'affichage + sans générique ».
- Pas de police monospace sauf pour afficher du code ou des références techniques.
- La typo ne remplace pas une mise en page pensée.

**Composants**
- Pas de tarifs en trois cartes avec la carte du milieu mise en avant, ni de badge « Le plus populaire ».
- Pas de témoignages type cinq étoiles + paragraphe + avatar rond ; uniquement de vrais avis, cités tels quels avec leur source.
- Pas de FAQ en lignes fines identiques avec un « + » à droite par réflexe.
- Pas de badges de conformité décoratifs (RGPD, ISO…) : la conformité se démontre, elle ne s'affiche pas, et on n'affirme jamais une conformité non vérifiée.
- Jamais de chiffres inventés (« 2 400 clients », « 4,9/5 », « 99,9 % ») : seulement des chiffres fournis par Xavier.
- Pas de bannière CTA collante qui relance en bas de page.

**Code et animations**
- Pas de `position: fixed` + `backdrop-filter` comme recette de navigation, pas de blobs flous en position absolue, pas de `background-clip: text` sur les titres.
- Pas d'animations « fade-up » sur chaque section pour masquer un contenu faible.
- Pas de `100vh` pour créer du spectacle sur un contenu court.

## 2. Textes de l'interface

- Français naturel, phrases courtes, vocabulaire du métier (adhérent, déclaratif fournisseur, chantier, devis, pose, métré).
- Boutons = verbe d'action clair : « Enregistrer », « Ajouter un fournisseur ». Pas « Lancez-vous ! » ni « Boostez votre activité ».
- Bannir : « révolutionnaire », « incontournable », « au cœur de », « propulsé par l'IA », « expérience fluide », « en quelques clics », « n'hésitez pas ».
- Bannir aussi les formules de landing page : « Ils nous font confiance », « Pensé pour… », « Tout ce dont votre équipe a besoin », « Prêt à… ? », « Des tarifs simples et transparents », et les boutons standards « Commencer », « Essai gratuit », « Réserver une démo ». Préférer une action concrète du métier : « Demander un devis de pergola », « Prendre rendez-vous au showroom », « Rejoindre le réseau ».
- Messages d'erreur : ce qui s'est passé + quoi faire, sans excuses en cascade ni détail technique sensible.
- Tutoiement pour ce qui s'adresse aux artisans du réseau si c'est le ton choisi pour l'appli ; vouvoiement pour les particuliers (sites B2C). Rester cohérent sur tout l'écran.

## 3. Code et dépôt GitHub

- Commentaires seulement quand ils expliquent un « pourquoi » ; pas de commentaire qui paraphrase la ligne suivante.
- Pas de code mort, de fonctions génériques inutilisées, de `console.log` oubliés, de TODO vagues.
- Noms de variables et de fonctions métier (`declaratifFournisseur`, `adherentId`) plutôt que `data`, `item`, `handleStuff`.
- Messages de commit courts et factuels : « Ajoute le filtre par fournisseur sur les déclaratifs ». Pas d'emoji, pas de « 🚀 Amélioration majeure ».
- README sobre : à quoi sert l'appli, comment la lancer, variables d'environnement attendues (sans valeurs), lien vers la directive sécurité. Pas de badges décoratifs ni de paragraphes marketing.
- Descriptions de pull request : ce qui change, pourquoi, comment tester, risques sécurité éventuels.

## 4. Procédure de revue

Quand on demande de passer une appli ou un écran au crible :
1. Lister les signes « look IA » trouvés, classés par impact (interface, textes, code).
2. Proposer les corrections, en commençant par les plus visibles pour l'utilisateur.
3. Appliquer sans toucher à la logique métier, aux droits d'accès ni à la sécurité.
4. Toute modification sur ProFusion Pilotage est reportée sur LMS Pilotage (sauf ce qui est propre à ProFusion).
5. Aucun déploiement en production sans validation de Xavier.
6. Finir par une relecture : « qu'est-ce qui fait encore généré ? » et corriger.
