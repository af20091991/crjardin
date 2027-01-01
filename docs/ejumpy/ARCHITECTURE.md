# E-Jumpy — Phase B : architecture, modèle de données, plan

Statut : **proposition**, à relire avant la phase D. Aucune migration n'est appliquée en production.

## 1. Périmètre livré dans ce lot (phases A, B, C, début de D)

| Élément | Fichier | Statut |
|---|---|---|
| Audit du dépôt | `docs/ejumpy/AUDIT.md` | fait |
| Architecture (ce document) | `docs/ejumpy/ARCHITECTURE.md` | fait |
| Migration socle (3 tables, RLS owner) | `supabase/migrations/20270101100000_ejumpy_socle.sql` | écrit, **non appliqué** |
| Retour arrière | `docs/ejumpy/ROLLBACK.sql` | écrit, **non exécuté** |
| Provenance, horodatage, fraîcheur | `src/lib/ejumpy-provenance.ts` | fait, 19 tests verts avec les suivants |
| Cœur de calcul autonomie par segment | `src/lib/ejumpy-autonomie.ts` | fait, testé |

Hors lot (non commencé) : écrans et entrées de menu, Trajectoire (routage), Transport, Climat, Télémétrie,
Maintenance, Statistiques, intégrations Clients/Fournisseurs/Chantiers. Voir §6.

## 2. Architecture cible

- **Logique métier pure** : `src/lib/ejumpy-*.ts`, sans accès réseau ni base, testée par `bun test`.
- **Persistance** : trois tables `ejumpy_*` (owner RLS). Aucune table PP existante n'est modifiée.
- **Accès serveur** : `*.functions.ts` (createServerFn) avec `requireSupabaseAuth` pour les écritures.
- **Écrans** : routes sous `src/routes/_authenticated/ejumpy.*`, menu dans `AppShell.tsx` dans l'ordre officiel
  (Trajectoire, Autonomie, Transport, Climat, Télémétrie, Maintenance, Statistiques).
- **Intégrations** : lecture seule des adresses `clients.address`, `ap_suppliers.address`, `sites.address/latitude/longitude`.
  Un champ `profil` (Client/Fournisseur) est à ajouter à `ap_suppliers` dans une migration ultérieure, après validation.

## 3. Modèle de données (socle)

```
ejumpy_vehicles      id, user_id, label, model, nominal_battery_kwh,
                     usable_battery_kwh, usable_battery_status ('non_confirmee'|'confirmee'),
                     usable_battery_source, safety_reserve_pct (défaut 15), gps_tracking_enabled (défaut false)
ejumpy_parameters    vehicle_id, key, value, unit, provenance, source, recorded_at   [UNIQUE vehicle_id,key]
ejumpy_observations  vehicle_id, metric, value, unit, provenance, source, observed_at, received_at
```

Règles portées par le schéma :
- `usable_battery_status = 'confirmee'` exige `usable_battery_kwh` et `usable_battery_source` (CHECK).
- `provenance` ∈ {mesuree, recuperee, calculee, estimee, indisponible, perimee} (CHECK).
- Aucune valeur véhicule n'est insérée : capacité utile, limites PTAC/PTRA/charges restent NULL tant qu'elles ne sont pas sourcées.
- Les 75 kWh nominaux sont saisissables mais ne servent jamais de capacité de calcul.

## 4. Règles de calcul

**Autonomie par segment** (`computeSegment`) :
- Énergie = distance (km) × consommation (kWh/100 km) / 100.
- Batterie d'arrivée = max(0, départ − énergie).
- Réserve = capacité utile confirmée × réserve % (défaut 15 %).
- Statut : `suffisant` si arrivée ≥ réserve, sinon `energie_insuffisante` avec énergie de recharge requise.
- Sans capacité utile confirmée : `donnees_insuffisantes`, **aucun chiffre** n'est produit.
- Entrées invalides (distance < 0, consommation ≤ 0, batterie > capacité) : `entree_invalide`.

La consommation de référence n'est pas codée : elle doit venir d'une mesure ou d'une estimation étiquetée.

**Provenance** : toute valeur affichée porte son libellé de provenance. Une valeur indisponible n'est jamais remplacée
silencieusement (`describeSourced`).

## 5. Tests

Exécutés et réussis dans une copie de travail (dépendances installées hors lockfile) :

```
bun test src/lib/__tests__/ejumpy   →  19 pass, 0 fail, 43 expect()
eslint (fichiers E-Jumpy)            →  0 erreur
prettier --check (fichiers E-Jumpy)  →  conforme
tsc --noEmit                         →  aucune erreur dans les fichiers E-Jumpy
```

Les valeurs numériques des tests (60 kWh, 20 kWh/100 km) sont des **fixtures arithmétiques**, explicitement
signalées comme non représentatives du véhicule.

Non couvert à ce stade : tests de migration sur PostgreSQL (aucun serveur de test Supabase disponible, voir AUDIT §3f),
tests UI, tests d'intégration RLS.

## 6. Plan d'implémentation restant

| Lot | Contenu | Dépendances | Bloquant externe |
|---|---|---|---|
| D1 | Écrans Autonomie (saisie véhicule, segments) branchés sur `computeSegment` | migration socle validée | capacité utile confirmée (fournie par vous) |
| D2 | Trajectoire : routage multi-étapes OSM + moteur libre | choix d'hébergement du moteur | OSRM sur VPS = coût à autoriser |
| D3 | Transport : catalogue matériel, remorque, contrôles PTAC/PTRA/attelage | limites réelles | certificat de conformité ou carte grise |
| D4 | Climat : prévisions + historique, conditions d'usage | vérification Open-Meteo / Météo-France | décision sur Open-Meteo (AUDIT §3a) |
| D5 | Télémétrie OBD-II en lecture seule | matériel choisi | adaptateur acheté, test sur véhicule par vous |
| D6 | Maintenance | arbitrage avec Parc matériel (AUDIT §3) | — |
| D7 | Statistiques et bilan CO₂ (méthodologie sourcée) | coûts réels fournis | — |

Ordre imposé par le cahier : D1 et D2 (priorité 1), puis D3 et D4 (priorité 2), D5 (priorité 3), D6 et D7 (priorité 4).

## 7. Risques et décisions ouvertes (non tranchées par moi)

1. **Fusion = déploiement** (`deploy-o2switch.yml` sur push `main`). Aucune fusion vers `main` sans votre accord explicite.
2. **Open-Meteo** et **Google Maps** déjà présents dans le dépôt ; conditions et coûts à vérifier (AUDIT §3a, §3b).
3. **Registre privé Lovable** dans `bun.lock` : la CI actuelle ne peut pas s'exécuter depuis cette session ; le lockfile doit être régénéré vers un registre public avant toute validation fiable.
4. **`.env` versionné** (AUDIT §3c).
5. **Parc matériel existant** : chevauchement avec la Maintenance E-Jumpy ; à arbitrer avant D6.
6. **Rollback de la migration** : `docs/ejumpy/ROLLBACK.sql` détruit les données ; à n'exécuter qu'avec accord.

## 8. Procédure de déploiement (à n'exécuter qu'avec autorisation)

1. Validation CI verte sur la branche, relue par vous.
2. Sauvegarde des tables `ejumpy_*` (vides à ce stade) et export de la base de production.
3. Application manuelle de la migration via `supabase-apply-migrations.yml` (workflow_dispatch). Le workflow refuse de s'exécuter si `SUPABASE_PROJECT_REF` ne correspond pas au projet de l'application ; la base effective est `wdygsbmivqxvgkgpbrqc` (mémoire PP, 25/11/2026).
4. Vérification : `list_tables`, RLS activée, politiques présentes, `anon` sans droit.
5. Retour arrière si besoin : `docs/ejumpy/ROLLBACK.sql`.
