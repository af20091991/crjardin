# E-Jumpy — Phase A : audit du dépôt (lecture seule)

Référence auditée : `af20091991/crjardin`, commit `243160540763eac90dd9aea0125203d405538a96`
(« Add GitHub Actions workflow for manual deployment (#1002) », 31/12/2026).
Aucune modification de code n'a été faite pendant cette phase.

## 1. Existant réutilisable

| Élément | État constaté | Usage pour E-Jumpy |
|---|---|---|
| Stack | TanStack Start v1, React 19, Vite 7, Nitro, Supabase, Bun | Conforme au cahier (React, TanStack Start, Nitro, Supabase) |
| Routes protégées | `src/routes/_authenticated/**`, 70+ routes `pilot.*` | Emplacement des écrans `ejumpy.*` |
| Clients | table `clients`, colonne `address` | Source de destination (intégration Clients) |
| Fournisseurs | table `ap_suppliers`, colonne `address` ; **pas de colonne `profil`** | Intégration Fournisseurs ; ajout de `profil` requis |
| Chantiers | tables `sites` (`address`, `latitude`, `longitude`) et `ap_worksites` | Intégration Chantiers |
| Parc matériel | tables `equipment`, `equipment_maintenance*`, routes `/parc-materiel` | **Chevauchement partiel** avec Maintenance E-Jumpy : à arbitrer (voir §3) |
| Météo SST | `src/lib/meteo-sst.ts` (Open-Meteo) | Point de départ pour Climat, sous réserve de §3 |
| Empreinte | `src/lib/empreinte-eau-carbone.ts`, `empreinte-distance.ts`, facteurs `pilot_carbon_factors` | Réutilisable pour Statistiques CO₂ (facteurs à sourcer) |
| Transport utilitaire | migrations `20261223100000_transport_utilitaire_facteur.sql`, `20261223180000_empreinte_facteur_camion_18t.sql` | À examiner avant tout nouveau facteur |
| Tests | `bun test src/lib/__tests__` | Cadre de test à réutiliser |
| Validation | workflow `adpp-validate.yml` (protection, versions, typecheck, lint, tests, build) | Contrôle de référence |

Aucune trace d'E-Jumpy n'existe dans le dépôt (recherche « jumpy », « e-jumpy », « ejumpy » : aucun résultat).
Aucun module OSRM, routage, OBD ou véhicule n'existe.

## 2. Conventions à respecter (AGENTS.md)

- Frontières client/serveur : `*.functions.ts` (createServerFn), `*.server.ts`, endpoints `src/routes/api/public/*`.
- Schéma : migration SQL dans `supabase/migrations/`, `GRANT` puis `ENABLE ROW LEVEL SECURITY` puis `CREATE POLICY`.
- Modèle owner : `auth.uid() = user_id` (139 occurrences de ce motif dans les migrations).
- Logique métier pure dans `src/lib/*.ts`, tests dans `src/lib/__tests__/`.
- Interdits : modifier `src/routeTree.gen.ts`, `src/integrations/supabase/{client,client.server,types,auth-middleware,auth-attacher,previewAuthStorage}.ts`, `.env`, `supabase/config.toml`.
- Entrée `changelog.ts` pour toute évolution visible.

## 3. Points relevés qui touchent directement le cahier

**a. Open-Meteo (contrainte « gratuité » et usage professionnel).**
`src/lib/meteo-sst.ts` appelle `https://api.open-meteo.com/v1/forecast` sans clé, et
`customer-api.open-meteo.com` si une clé est présente. Le cahier exclut l'offre gratuite si ses conditions
n'autorisent pas l'usage professionnel. Je n'ai pas pu vérifier ces conditions depuis cette session.
→ À vérifier par vous ; aucune modification faite.

**b. Google Maps (« aucune API payante »).**
Le dépôt utilise Google Maps JavaScript, Geocoding (`maps.googleapis.com/maps/api/geocode/json`) et Static Maps
(`src/lib/maps.functions.ts`, `google-maps-loader.ts`). Le cahier impose OpenStreetMap et un moteur libre pour
Trajectoire. Ces usages existent déjà et ne sont pas à modifier sans accord : ils ne doivent pas être étendus à E-Jumpy.

**c. `.env` versionné.**
`.env` est suivi par Git (`git ls-files .env` le confirme) et contient `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_*`, `VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_*`.
Ce fichier est protégé par `scripts/check-protected-files.mjs`. Les clés présentes sont publiques par nature
(clé publishable), mais la présence d'un `.env` versionné est un risque ; à traiter par vous, sans modification de ma part.

**d. Fusion = déploiement.**
`.github/workflows/deploy-o2switch.yml` se déclenche sur **chaque push sur `main`**.
Une fusion de PR vers `main` déploie donc en production. Le cahier interdit tout déploiement avant tests
concluants et plan de retour arrière. La préférence enregistrée « fusionner automatiquement dès CI verte »
entre en conflit avec cette règle : **aucune fusion n'a été faite**. Décision à prendre par vous.

**e. Migrations.**
`db-migrate-supabase.yml` et `supabase-apply-migrations.yml` sont en `workflow_dispatch` uniquement : une migration
ajoutée au dépôt n'est pas appliquée automatiquement. Son application reste une action manuelle de votre part.

**f. Dépendances : registre privé.**
`bun.lock` contient 834 URL vers `europe-west1-npm.pkg.dev/lovable-core-prod/...` (registre privé Lovable).
Depuis cette session, ces URL sont refusées par le proxy (HTTP 403). `bun install --frozen-lockfile` échoue.
Une installation hors lockfile dans une copie de travail réussit (737 paquets), mais ne reproduit pas
exactement les versions de la CI. Cette dépendance au registre Lovable contredit le principe « aucune dépendance payante
ni hors PP » du cahier ; à arbitrer.

**g. Ligne de base non fiable.**
Dans la copie sans lockfile : `tsc --noEmit` signale 286 erreurs et `bun test` 11 échecs / 11 erreurs
(sur 941 tests). Ces chiffres reflètent probablement la dérive de versions, pas l'état de `main`.
Ils ne sont donc pas utilisables comme référence de régression tant que le lockfile n'est pas résolu.

**h. Sécurité Supabase (héritée).**
Les migrations `supabase/migrations/20261227*` traitent déjà des droits `anon` et des `SECURITY DEFINER`.
Les nouvelles tables E-Jumpy ne doivent pas être exposées à `anon`.

## 4. Conclusion de la phase A

- Le chantier est **réalisable dans ce dépôt**, avec des conventions claires et des briques réutilisables.
- Les blocages réels relèvent de décisions et d'accès de votre part : conditions Open-Meteo, registre
  Lovable, politique de fusion/déploiement, `.env` versionné, chiffres du véhicule (capacité utile, limites de charge).
- Aucune de ces décisions n'a été prise à votre place.
