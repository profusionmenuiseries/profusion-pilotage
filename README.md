# LMS PILOTAGE — Les Menuiseries du Soleil

Application web de pilotage (PWA) : tableau de bord direction, tâches, planning, SAV, pointage, clients/chantiers, rentabilité, objectifs.

## Technique
- Interface : React 18 + Vite (dossier `src/`), déployée sur Vercel (`vercel.json`).
- Base de données, authentification, stockage des photos : Supabase (projet `lms-pilotage`, région Paris).
- Les droits d'accès sont appliqués **dans la base** (Row Level Security) : voir `supabase/migrations/`.
- Fonction serveur `supabase/functions/gestion-utilisateurs` : création des comptes par la direction.

## Développement
```bash
npm install
npm run dev     # http://localhost:5173
npm test        # tests des calculs (rentabilité, CA, pointage, objectifs)
npm run build
```
Variables facultatives : `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (valeurs par défaut intégrées, clé publique).

## Schéma de données (principal)
profils · agences · parametres · clients · chantiers · factures · encaissements · sav · taches · evenements (planning) ·
pointages · temps_chantier (chronomètres) · commentaires · pieces_jointes · notifications · journal (historique).
Vues : `v_rentabilite`, `v_pointage_jours`, `v_sav_couts`, `chantiers_terrain` (sans données financières).

Les migrations appliquées sont aussi consultables dans Supabase (`supabase_migrations.schema_migrations`).
