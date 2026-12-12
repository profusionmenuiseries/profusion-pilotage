-- Tableau de bord de rentabilité par agence : hypothèses, bilan de l'exercice précédent, notes ; séparation des sociétés / agences
alter table compte_resultat_annee add column if not exists hypotheses jsonb not null default '{}'::jsonb,
  add column if not exists bilan jsonb, add column if not exists notes text;

-- Agence de la société AJL Menuiseries (Saint-Just-Saint-Rambert) pour cloisonner ses chiffres
insert into agences (nom, societe_id) select 'Saint-Just-Saint-Rambert', 'e81aa3e2-0bc4-42eb-9ee9-00098d0564e2'
  where not exists (select 1 from agences where societe_id = 'e81aa3e2-0bc4-42eb-9ee9-00098d0564e2');

-- Les dossiers importés (Revel'Home, Krafteo, ProDevis) sont ceux de l'agence de Fréjus
update chantiers set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update clients set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update evenements set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update sav set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update taches set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update demandes set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;
update commandes set agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' where agence_id is null;

-- Classeur « LMS Tableau de bord rentabilité 2026 » : agence de Fréjus
insert into compte_resultat_annee (agence_id, annee, taux_marge, taux_charges_variables, hypotheses, bilan, notes)
values ('1bf11bba-b22e-4959-9f29-d36d6371bb4b', 2026, 46, 0, '{"taux_marge": 0.46, "interets_annuels": 0, "deficit_reportable": 251301, "is_reduit": 0.15, "plafond_is": 42500, "is_normal": 0.25, "treso_depart": null, "frais_variables": null, "ca_prevu": null, "explications": {"Taux de marge brute retenu pour 2026": "Taux retenu par la direction : 46 %. Pour mémoire, marge réelle 2025 calculée par le comptable : 35,9 % sur la production (47,2 % sur l''exercice 2024). À confronter à la marge réelle mesurée chantier par chantier.", "Pour mémoire : hypothèse de l''ancien tableau": "Taux saisi dans l''ancien tableau de bord", "Frais variables chantier (transport, fournitures) en % du CA": "Calculé sur le réel 2025. Remplace la ligne « charges variables 12 % » de l''ancien tableau : ces charges sont désormais détaillées poste par poste.", "CA prévisionnel par défaut des mois à venir": "Moyenne des mois réalisés. Tu peux écraser le prévisionnel mois par mois (ligne 8 de « Suivi 2026 »), par ex. avec le carnet de commandes.", "Intérêts et frais financiers annuels 2026": "Mis à 0 : selon la direction, les 53 794 € de 2025 correspondent aux sommes versées au titre du plan de sortie de crise. Ces versements ne sont pas une charge du résultat : ils sont à suivre dans le bloc Trésorerie de « Suivi 2026 » (ligne Échéance du plan). Saisir ici d''éventuels agios ou frais d''emprunt réels.", "Déficit fiscal reportable à imputer": "Déficit fiscal 2025 (liasse 2058-A). Des déficits antérieurs peuvent s''y ajouter : à confirmer avec le comptable. Tant que le résultat reste en dessous, pas d''IS.", "IS taux réduit PME": "15 % jusqu''à 42 500 € de bénéfice (l''ancien tableau utilisait l''ancien seuil de 38 120 €)", "Dette du plan de sortie de crise au 30/09/2025": "Lien vers le bilan. Saisis les échéances mensuelles dans « Suivi 2026 », ligne Échéance du plan.", "Trésorerie de départ (au 01/01/2026)": "À saisir (relevés bancaires). Sert au calcul de la trésorerie cumulée."}}'::jsonb, '{"annee": 2025, "exercice": "Source : comptes annuels Novaconseils, exercice du 01/10/2024 au 30/09/2025 (12 mois) ; N-1 = exercice de 9 mois clos le 30/09/2024. Montants en euros HT.", "n": {"ca_facture": 1251683.0, "variation_encours": -231729.0, "achats": 654294.0, "sous_traitance": 9700.0, "transport": 5071.0, "fournitures": 10425.0, "salaires": 221563.0, "charges_sociales": 81553.0, "loyer": 43333.0, "charges_locaux": 8480.0, "vehicules": 47634.0, "location_materiel": 5645.0, "informatique": 25084.0, "publicite": 39361.0, "honoraires": 19362.0, "deplacements": 12771.0, "cotisations": 4783.0, "frais_bancaires": 4097.0, "impots_taxes": 7891.0, "autres_charges": 1860.0, "penalites": 5558.0, "autres_produits": 3739.0, "dotations": 11234.0, "depreciation_clients": 11052.0, "interets": 53794.0, "depreciation_cc": 0.0, "exceptionnel": -1372.0, "impot": 0.0, "capitaux_propres": -412132.0, "dette_plan": 581465.0, "emprunts": 0.0, "dettes_fournisseurs": 233960.0, "dettes_fiscales": 76874.0, "acomptes_clients": 130400.0, "creances_clients": 91414.0, "travaux_en_cours": 122513.0, "stock": 42024.0, "acomptes_fournisseurs": 100586.0, "comptes_courants": 270506.0, "tresorerie": 11357.0}, "n1": {"ca_facture": 886013.0, "variation_encours": 137287.0, "achats": 539823.0, "sous_traitance": 12950.0, "transport": 4556.0, "fournitures": 4584.0, "salaires": 205311.0, "charges_sociales": 75617.0, "loyer": 31208.0, "charges_locaux": 6635.0, "vehicules": 55454.0, "location_materiel": 5817.0, "informatique": 20660.0, "publicite": 47708.0, "honoraires": 10838.0, "deplacements": 5598.0, "cotisations": 1520.0, "frais_bancaires": 4339.0, "impots_taxes": 5045.0, "autres_charges": 2524.0, "penalites": 0.0, "autres_produits": 28011.0, "dotations": 8814.0, "depreciation_clients": 0.0, "interets": 12078.0, "depreciation_cc": 176447.0, "exceptionnel": -464.0, "impot": 0.0, "capitaux_propres": -149908.0, "dette_plan": 0.0, "emprunts": 297411.0, "dettes_fournisseurs": 182277.0, "dettes_fiscales": 181090.0, "acomptes_clients": 254611.0, "creances_clients": 191320.0, "travaux_en_cours": 354242.0, "stock": 42224.0, "acomptes_fournisseurs": 47873.0, "comptes_courants": 247956.0, "tresorerie": 7936.0}, "libelles": {"ca_facture": "Chiffre d''affaires facturé", "variation_encours": "Variation des travaux en cours", "achats": "Achats matières consommés", "sous_traitance": "Sous-traitance", "transport": "Transport sur achats", "fournitures": "Fournitures chantier, consommables, entretien", "salaires": "Salaires bruts", "charges_sociales": "Charges sociales", "loyer": "Loyer", "charges_locaux": "Charges des locaux (énergie, assurance, TEOM)", "vehicules": "Véhicules (leasing, LOA, carburant, entretien, assurance, TVS)", "location_materiel": "Location matériel", "informatique": "Informatique, logiciels, télécom, bureau", "publicite": "Publicité & marketing", "honoraires": "Honoraires & frais d''actes", "deplacements": "Déplacements, missions, réceptions", "cotisations": "Cotisations & redevance réseau Profusion", "frais_bancaires": "Frais bancaires", "impots_taxes": "Impôts & taxes (hors TVS et TEOM)", "autres_charges": "Autres charges de gestion", "penalites": "Pénalités et amendes", "autres_produits": "Autres produits (transferts de charges) — en déduction", "dotations": "Dotations aux amortissements", "depreciation_clients": "Dépréciation créances clients", "interets": "Intérêts et frais financiers nets", "depreciation_cc": "Dépréciation comptes courants du groupe (nette)", "exceptionnel": "Résultat exceptionnel", "impot": "Impôt sur les sociétés", "capitaux_propres": "Capitaux propres", "dette_plan": "Dette plan de traitement de sortie de crise", "emprunts": "Emprunts bancaires", "dettes_fournisseurs": "Dettes fournisseurs (dont factures non parvenues)", "dettes_fiscales": "Dettes fiscales et sociales", "acomptes_clients": "Acomptes clients reçus", "creances_clients": "Créances clients (nettes)", "travaux_en_cours": "Travaux en cours", "stock": "Stock matières", "acomptes_fournisseurs": "Acomptes versés aux fournisseurs", "comptes_courants": "Comptes courants groupe (bruts, avant dépréciation)", "tresorerie": "Trésorerie disponible"}, "commentaires": {"ca_facture": "706xxx prestations (5,5 % / 10 % / 20 %), FAE, refacturation logiciel", "variation_encours": "71345000 — baisse des en-cours : une partie du CA facturé avait été produite l''exercice précédent", "achats": "601 / 6012 achats matières (dont intra), 604 prestations, 6026, 608, 6031 variation de stock — même périmètre que les SIG du comptable", "sous_traitance": "611 sous-traitants (dont autoliquidé, exo)", "transport": "6241 transport s/achats (dont intracom)", "fournitures": "6063 fournitures diverses, 60631 vêtements de travail, 615 entretien", "salaires": "641xxx rémunérations, congés payés, indemnités", "charges_sociales": "645xxx URSSAF, retraite, prévoyance, médecine du travail", "loyer": "6132 locations immobilières", "charges_locaux": "6061 eau / électricité, 616 multirisque local, 6351 ordures ménagères", "vehicules": "6122 crédit-bail, 6135 LOA Jaguar, 6061 carburant, 6155 entretien, 6161 assurances, TVS", "location_materiel": "6135 locations mobilières", "informatique": "P8 / ProDevis, Twineo, Canon, TPE, Revel''home, ChatGPT, site, télécom, poste, fournitures bureau", "publicite": "6231 publicité (dont intracom 36 010 €), cadeaux", "honoraires": "6226 honoraires (comptable, juridique, divers), 6227 frais d''actes", "deplacements": "6251 voyages, 6256 missions, 6257 réceptions", "cotisations": "6281 cotisations diverses, 6510 redevance Profusion", "frais_bancaires": "627 frais bancaires, commissions CB", "impots_taxes": "CFE, CVAE, taxe d''apprentissage, formation, droits d''enregistrement", "autres_charges": "6288 autres dépenses, 658, assurance prêt, commissions, pertes s/créances (arrondis inclus)", "penalites": "6582 pénalités — non récurrent en principe", "autres_produits": "791 transferts de charges, 758 produits divers", "dotations": "6811", "depreciation_clients": "6817 — clients douteux", "interets": "6611 intérêts d''emprunt 53 162 €, agios, change (N-1 net de l''escompte obtenu)", "depreciation_cc": "6866 / 7866 — Dreamouse : dépréciée en 2024, dotation et reprise égales en 2025", "exceptionnel": "771/778 - 671/678", "impot": "Déficit : pas d''IS", "capitaux_propres": "Négatifs : inférieurs à la moitié du capital social", "dette_plan": "Jugement du 07/11/2024 — aucune défaillance à ce jour selon l''annexe", "emprunts": "Intégrés au plan de sortie de crise", "dettes_fournisseurs": "Crédit fournisseur moyen : 84,5 jours (57,3 en 2024)", "dettes_fiscales": null, "acomptes_clients": "Chantiers encaissés en partie, non encore réalisés", "creances_clients": "Crédit client moyen : 27 jours", "travaux_en_cours": null, "stock": null, "acomptes_fournisseurs": null, "comptes_courants": "Dreamouse 116 589 (déprécié), Lily''s Food 59 858, Les Men. du Golfe 24 153, Fermetures Varoises 21 788, Emporium 20 310…", "tresorerie": "Crédit Agricole + Crédit Mutuel", "ligne12": "Marge réelle de l''activité, calculée par l''expert-comptable (SIG)", "ligne13": "Flatteur en 2025 : le CA facturé intègre des chantiers déjà comptés en production l''an passé", "ligne35": "SIG du comptable : -180 893 € (pénalités, redevances et transferts de charges classés différemment)", "ligne38": "Contrôle compta : -207 058 € (2025) / 2 310 € (2024)", "ligne41": "Contrôle compta : -260 852 € / -186 216 €", "ligne44": "Contrôle compta : -262 224 € / -186 680 €"}}'::jsonb, '1. Hypothèse retenue : 46 % de marge brute. À surveiller : le comptable a mesuré 35,9 % en 2025 (47,2 % en 2024) ; chaque point de marge pèse environ 12,5 k€.
2. L''ancienne référence « 2025 » du tableau (CA 1 514 961 €, résultat +213 220 €) ne correspond pas aux comptes : CA 1 251 683 €, perte -262 224 €.
3. Les 53 794 € d''« intérêts » de 2025 correspondent aux versements du plan : ils ne sont plus comptés dans le résultat 2026, mais à saisir en trésorerie.
4. Capitaux propres négatifs et plan de sortie de crise : le suivi de trésorerie mensuel est indispensable (saisir les échéances du plan).')
on conflict (agence_id, annee) do update set taux_marge = 46, hypotheses = excluded.hypotheses, bilan = excluded.bilan, notes = excluded.notes;
delete from compte_resultat where agence_id = '1bf11bba-b22e-4959-9f29-d36d6371bb4b' and annee = 2026;
insert into compte_resultat (agence_id, annee, mois, poste, montant) values
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'ca',87350.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'sous_traitance',0.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,1,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'ca',85578.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'sous_traitance',0.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,2,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'ca',94987.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'sous_traitance',0.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,3,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'ca',127222.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'sous_traitance',1000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,4,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'ca',115094.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'sous_traitance',1000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,5,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'ca',63501.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'sous_traitance',1000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,6,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'ca',81000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'sous_traitance',1000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,7,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'ca',126164.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'sous_traitance',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,8,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'ca',108897.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'sous_traitance',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,9,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'realise',1),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'ca',154080.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'sous_traitance',5000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,10,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'realise',0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'ca',13364.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'sous_traitance',5000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,11,'location_materiel',442.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'realise',0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'sous_traitance',5000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'masse_salariale',21417.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'loyer',3651.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'vehicules',4000.0),
('1bf11bba-b22e-4959-9f29-d36d6371bb4b',2026,12,'location_materiel',442.0);

-- 036b : liste des postes autorisés élargie aux lignes du classeur
alter table compte_resultat drop constraint if exists compte_resultat_poste_check;
alter table compte_resultat add constraint compte_resultat_poste_check check (poste in (
  'realise','ca','ca_prevu','variation_encours','achats_reels','sous_traitance','autres_produits','dotations','exceptionnel','echeance_plan','autres_remboursements',
  'masse_salariale','loyer','charges_locaux','vehicules','location_materiel','informatique','publicite','honoraires','deplacements','cotisations','frais_bancaires','impots_taxes','autres_charges'));
-- Création par une passerelle (sans utilisateur) : agence de Fréjus par défaut
create or replace function tg_agence_defaut() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.agence_id is null then
    new.agence_id := coalesce((select agence_id from profils where id = auth.uid()), (select id from agences where nom = 'Fréjus' limit 1));
  end if;
  return new;
end $$;
-- 036c : même règle pour les rendez-vous et les SAV
drop trigger if exists agence_defaut on evenements;
create trigger agence_defaut before insert on evenements for each row execute function tg_agence_defaut();
drop trigger if exists agence_defaut on sav;
create trigger agence_defaut before insert on sav for each row execute function tg_agence_defaut();
