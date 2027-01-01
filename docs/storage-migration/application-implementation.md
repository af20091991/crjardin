# Application migration plan — private o2switch storage

## Goal

Move file bytes from Supabase Storage to the private filesystem on o2switch while keeping Supabase Postgres as the source of truth for metadata, logical paths, ownership, permissions and business records.

The migration must be reversible. No Supabase object is deleted during development or the first production cutover.

## Repository baseline

This implementation branch is based on the current `main` branch, not the older preparation branch. The previous preparation branch had diverged from `main` (58 commits ahead and 4 behind at branch creation), so its migration-only files were copied onto a fresh branch to avoid basing application work on stale application code.

Branch: `feat/o2switch-private-storage-final` (recreated from the latest `main` so the branch has no commits missing from the current application baseline).

## Direct Storage consumers found in current main

### Browser/client-side operations
- `src/lib/storage.ts`: upload chantier photo and intervention photo; creates one-year signed URL.
- `src/lib/worksite.ts`: fiche photo upload, SST method PDF upload, signed URL for worksite photo.
- `src/lib/interventions.ts`: intervention photo delete and signed URL.
- `src/lib/subcontractors.ts`: SST mission photo upload and signed URL.
- `src/lib/client-premium.ts`: Premium document upload and signed URL.
- `src/components/ClientCalendarPanel.tsx`: upload calendar PDF through signed upload token.
- `src/components/share/ShareMessages.tsx`: client attachment upload.
- `src/components/share/PremiumHome.tsx`: Premium document upload and message attachment flow.
- `src/components/share/PremiumPhotos.tsx`: Premium photo upload.

### Server-side operations
- `src/lib/report-history.ts`: report PDF upload and signed URL.
- `src/lib/client-portal.functions.ts`: planning upload/delete and public token-based signed URL.
- `src/lib/share.functions.ts`: client share/Premium documents, attachments, photo access and cleanup.
- `src/lib/album-share.functions.ts`: photo URLs for shared albums.
- `src/lib/ai.functions.ts`: temporary signed URLs consumed by AI image analysis.
- `src/lib/ap-order-send.functions.ts`: AP order PDF upload and signed email URL.
- `src/lib/admin.functions.ts`: administrator cleanup of stored photos.
- `src/lib/premium-planning-import.server.ts`: planning/document cleanup.
- `src/lib/pp-ca-backup.server.ts`, `src/lib/pp-ca-backup.functions.ts`, `src/lib/pp-full-backup.server.ts`: backup listing, signed downloads, retention/purge.

### Critical design constraints

1. **Never expose the private filesystem path or a service credential to the browser.** Only server-side code may read/write the private storage root.
2. **Do not serve files by guessing a path.** Resolve only normalized logical paths; reject absolute paths, traversal, NUL bytes, encoded traversal and symlink escapes.
3. **Authenticate before access.** Existing Supabase bearer authentication remains the identity source for authenticated application operations. Server functions using service-role access must independently enforce ownership/role checks.
4. **Preserve public-by-token portal flows deliberately.** A client share token or CEEV token is a separate capability and must be checked against the relevant DB row, suspension state and expiry/revocation rules before a file is returned.
5. **Replace signed URLs with revocable access.** For short-lived browser access, issue short-lived opaque download tokens stored hashed in the database, or stream through an authenticated server endpoint. One-year email links require an explicit compatibility mechanism (hashed token with expiry/revocation) rather than a filesystem URL.
6. **Keep logical bucket/path references unchanged initially.** Map each logical bucket to a directory under the private root. Do not rewrite existing DB paths as part of the first cutover.
7. **Dual-read during transition.** New uploads may be written to the private store only after the private provider is deployed and verified; reads should fall back to Supabase while legacy objects remain there.
8. **Write atomically.** Stream to a random staging file inside the private storage volume, enforce size/MIME policy, calculate SHA-256, fsync where appropriate, then atomic rename. Never overwrite an existing path silently.
9. **Do not trust client MIME/size.** Validate extension, sniff known signatures (PDF/image), enforce bucket limits and store content type/size/hash metadata.
10. **Deletion is a two-phase operation.** Remove DB references or mark the file pending deletion, then delete bytes after confirming no live references. Preserve backups according to retention rules.

## Proposed implementation sequence

### Phase A — shared server provider
- Add a server-only filesystem provider with `put`, `open/read stream`, `stat`, `remove`, `list` (restricted to admin/backup use), hash verification and strict path guards.
- Configure root explicitly with the absolute environment variable `PP_PRIVATE_STORAGE_ROOT` (on o2switch, `/home/foan8002/pp-private-storage/objects`). The provider fails closed if the variable is absent or the resolved root points inside the public webroot.
- Add a single authenticated server-function/API boundary. The browser never receives an OS path.
- Add automated tests for traversal, symlink escape, MIME/size, atomic write, duplicate path, missing file and unauthorized access.

### Phase B — access tokens and compatibility
- Add a database table for hashed opaque file-access tokens with logical bucket/path, audience, expiry, revoked timestamp, purpose and optional max-use count.
- Token issuance must be performed only after the calling flow validates the corresponding client/intervention/document ownership or share token.
- Implement a server download endpoint that resolves the token, checks expiry/revocation/suspension and streams the private file with private/no-store headers and safe content disposition.
- Preserve long-lived email links through revocable tokens; do not make private storage publicly readable.

### Phase C — migrate all consumers
- Replace every direct browser `supabase.storage` operation with server provider calls.
- Replace every server `supabaseAdmin.storage` operation with the same provider.
- Keep Supabase Storage read fallback until full verification.
- Keep backup routines separate from user-facing file operations and preserve their retention semantics.

### Phase D — data, tests and controlled cutover
- Verify every source object has a matching private file by byte count and SHA-256.
- Reconcile all DB paths, including JSON arrays, RPC results, portal documents, message attachments, report history and backup manifests.
- Test authenticated owner, admin, subcontractor, Premium client, share-token client, expired/revoked token, suspended client and unauthorized cross-client access.
- Test uploads from browser and server, downloads, email links, deletion, backups, restore and rollback.
- Switch reads/writes only after all tests pass. Retain Supabase objects for a defined observation period; deletion requires separate approval.

## Current limitations of the execution environment

Repository access is available through GitHub and database inspection through Supabase connectors. There is no live shell/SFTP/SSH access to o2switch in this session. Therefore the assistant can prepare and review repository changes and CI, but cannot itself run the migration process on the host, inspect runtime files, install environment variables or deploy the application. Those host-only steps remain an external execution boundary.

## Status at creation

This document is a technical implementation plan, not a claim that the private provider is already implemented. Existing application source files have not yet been changed, and production remains untouched.


## Provider prototype added on 1 January 2027

A server-only filesystem provider now exists at `src/lib/private-storage.server.ts`. It:
- requires an absolute `PP_PRIVATE_STORAGE_ROOT` at runtime and refuses a root inside the public webroot;
- allows only the six production logical buckets (empty legacy buckets are intentionally excluded);
- validates relative object paths and rejects traversal, absolute paths, NUL bytes and backslashes;
- checks path components for symlinks, requires private directories to remain mode 0700 and object files not to be group/world-readable, and verifies resolved paths remain under the private root;
- writes with mode 0600 into a random temporary file, fsyncs, and uses an exclusive hard link so an existing object cannot be overwritten;
- computes SHA-256, exposes server-side stat/open/remove/list primitives, and enforces the known bucket size limits;
- validates file signatures for the audited formats, including JPEG, PNG, WEBP, HEIC, PDF, JSON, ZIP and XLSX; the SQL audit found two XLSX files in `pp-backups`.
- never creates public URLs or serves files itself.

Focused Bun tests were added in `src/lib/__tests__/private-storage.test.ts` for SHA-256, write/read metadata, duplicate prevention, traversal, symlink rejection, directory/file permissions, MIME mismatch, file signatures, streaming reads, listing, deletion, size limits and XLSX backup objects. GitHub Actions run 53109829411 completed successfully: dependency installation, private storage unit tests, migration utility syntax, CLI smoke test and project-isolation guards all passed. A subsequent run (53109893734), including the public-webroot guard, also completed successfully; dependency installation, private storage tests, syntax validation, CLI smoke test and project-isolation guards all passed. The run 53111105578 also succeeded after the symlink test was corrected.

This is deliberately a provider prototype, not an application cutover. No existing browser or server Storage consumer has been switched to it. Authorization, opaque download-token issuance, signed-link compatibility and consumer-by-consumer migration remain mandatory before it can be used by production.


## Validation finale — 1er janvier 2027

L'implémentation isolée est portée sur `feat/o2switch-private-storage-final`, créée depuis le `main` courant (`396e4fe03eaa1f7392e81fd4c2cc0535019871eb`). La branche est **16 commits en avance et 0 en retard** ; aucun PR, merge ou déploiement n'a été effectué.

Le run GitHub Actions **53116109034** a réussi sur cette branche. Toutes les étapes sont vertes :
- tests unitaires du provider privé ;
- syntaxe Node et scripts Bash ;
- aide CLI et garde-fous d'isolation des projets ;
- contrôle TypeScript complet ;
- formatage Prettier et ESLint ciblé sur les deux fichiers TypeScript modifiés ;
- build de production.

Le contrôle `bun run lint` global a été essayé sur le dépôt, mais il échoue sur environ 1 275 erreurs de formatage préexistantes réparties dans le reste du projet. Pour ne pas transformer ce chantier en refonte globale, la validation ESLint de la branche est ciblée sur `private-storage.server.ts` et son test ; elle passe.

Le provider serveur comprend désormais les primitives d'écriture atomique sans écrasement, stat/hash, lecture en flux, suppression contrôlée et listing, avec contrôles de chemin, symlink, racine hors webroot, signatures de fichiers, limites de buckets et permissions privées. L'audit SQL des formats a révélé deux sauvegardes XLSX ; leur format est pris en charge.

L'utilitaire de copie inclut `--verify-local`, qui rapproche chaque objet source de son manifeste, de son `updated_at`, de sa taille locale et de son SHA-256. Le script `finish-production-transfer.sh` met à jour l'utilitaire sur o2switch, attend qu'aucun transfert ne soit actif, puis reprend les lots manquants et effectue la vérification finale.

**Première intégration applicative préparée :** les deux producteurs de sauvegardes ([0m`pp-ca-backup.server.ts` et `pp-full-backup.server.ts`) utilisent maintenant le stockage privé pour les nouvelles sauvegardes et leur rétention locale lorsque `PP_PRIVATE_STORAGE_ROOT` est défini ; sans cette variable, ils conservent le comportement Supabase. La liste des sauvegardes CA combine les copies privées et les copies sources, et le téléchargement CA passe par une route serveur qui revalide le bearer Supabase et le rôle admin avant de streamer le fichier privé ; un fallback signé Supabase reste disponible si la copie locale est absente. La rétention privée ne supprime jamais les objets sources Supabase.\n\n**Limite fonctionnelle restante :** les autres consommateurs Storage (photos chantier/intervention, documents Premium, plannings, pièces jointes, rapports, albums et liens d'emails) ne sont pas encore basculés. Les jetons révocables pour les liens longue durée et les contrôles d'accès par client/prestataire restent à intégrer et tester avant toute mise en production. La variable `PP_PRIVATE_STORAGE_ROOT` n'a pas été installée sur l'hôte dans cette session ; cette première intégration ne s'active qu'après déploiement contrôlé et configuration serveur. Le provider est une base validée, pas une bascule applicative achevée.

**Limite d'exécution restante :** l'accès direct au shell o2switch n'est pas disponible dans cette session. Le dernier état du transfert communiqué depuis le Terminal reste 2 460 objets parcourus sur 7 056, avec 2 260 fichiers vérifiés et 200 nouveaux transferts ; le processus en arrière-plan lancé ensuite n'a pas de bilan final accessible ici. Aucun objet Supabase n'a été supprimé ou modifié et aucune référence SQL n'a été changée.
