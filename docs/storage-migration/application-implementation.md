# Application migration plan — private o2switch storage

## Goal

Move file bytes from Supabase Storage to the private filesystem on o2switch while keeping Supabase Postgres as the source of truth for metadata, logical paths, ownership, permissions and business records.

The migration must be reversible. No Supabase object is deleted during development or the first production cutover.

## Repository baseline

This implementation branch is based on the current `main` branch, not the older preparation branch. The previous preparation branch had diverged from `main` (58 commits ahead and 4 behind at branch creation), so its migration-only files were copied onto a fresh branch to avoid basing application work on stale application code.

Branch: `feat/o2switch-private-storage`.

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
- checks path components for symlinks and verifies resolved paths remain under the private root;
- writes with mode 0600 into a random temporary file, fsyncs, and uses an exclusive hard link so an existing object cannot be overwritten;
- computes SHA-256, exposes server-side stat/open/remove primitives, and enforces the known PDF bucket limits;
- never creates public URLs or serves files itself.

Focused Bun tests were added in `src/lib/__tests__/private-storage.test.ts` for SHA-256, write/read metadata, duplicate prevention, traversal, MIME mismatch and size limits. GitHub Actions run 53109829411 completed successfully: dependency installation, private storage unit tests, migration utility syntax, CLI smoke test and project-isolation guards all passed. A subsequent run (53109893734), including the public-webroot guard, also completed successfully; dependency installation, private storage tests, syntax validation, CLI smoke test and project-isolation guards all passed. The run 53111105578 also succeeded after the symlink test was corrected.

This is deliberately a provider prototype, not an application cutover. No existing browser or server Storage consumer has been switched to it. Authorization, opaque download-token issuance, signed-link compatibility and consumer-by-consumer migration remain mandatory before it can be used by production.


## Vérification de durcissement — 1er janvier 2027

Après revue du prototype, deux oublis ont été corrigés : la vérification de la racine réelle hors webroot est maintenant appliquée à chaque opération, et les lectures vérifient également les composants parents contre les liens symboliques. Le double contrôle redondant de `statPrivateObject` a été supprimé.

La suite CI 53111105578 a réussi les tests du provider, la syntaxe du script de migration, l'aide CLI et les garde-fous d'isolation. Une correction supplémentaire a ensuite été poussée dans le provider ; sa validation CI est en cours au moment de cette mise à jour. Aucun consommateur applicatif n'a été basculé.


## Validation boundary

The successful CI runs validate the isolated provider prototype and migration utility only. They do not prove full application compatibility, authorization correctness, production storage parity, or a successful o2switch transfer. The provider currently accepts an in-memory `Uint8Array`; a production integration still needs streaming upload handling and all existing Storage consumers must be migrated behind authenticated server functions. No production deployment has been attempted.


## Second security review — 1 January 2027

A further review found that recursive directory creation could follow a pre-existing symlink before the later path check. The write path now creates each directory component separately and validates it immediately; the configured storage root and its existing ancestors are also checked for symlinks before directory creation. The regression test confirms that rejected symlink paths leave the outside directory untouched, and that a symlinked root is rejected.

GitHub Actions run **53116829107** on commit `05878ccc2ab568ff6bbf27a20d3c9724331cfa32` passed all steps: dependency installation, private storage tests, Node/Bash syntax checks, CLI help and project-isolation guards. This validates the prototype only; the application consumers and authenticated access layer remain unmigrated.


## Validation TypeScript applicative — 1er janvier 2027

Le workflow CI a été étendu avec `bunx tsc --noEmit`. Le premier passage a révélé que le projet TypeScript incluait les fichiers de tests Bun, dont le module de test n'est pas déclaré dans le projet de types applicatif. Le dossier `src/lib/__tests__` est maintenant exclu de la compilation applicative ; les tests restent exécutés séparément par Bun. Le run **53117218536** a réussi : tests Bun (4/4), TypeScript, syntaxe Node/Bash, aide CLI et garde-fous d'isolation.


## Access capability foundation — 1 January 2027

A first database and server-side foundation has been added for replacing Supabase signed URLs:

- Migration `20270101140000_private_file_access_tokens.sql` creates a private token registry. It stores only SHA-256 digests, limits tokens to the six supported logical buckets, records audience/purpose/owner/expiry/revocation metadata, enables RLS, and grants table access only to `service_role`.
- `src/lib/private-file-access.server.ts` issues cryptographically random opaque tokens, persists only their digest, validates expiry/revocation on resolution, and supports revocation. The caller is explicitly responsible for authorizing the business object before issuing a token (client ownership, intervention ownership, share-token validity, suspension and expiry checks).
- `private-storage.server.ts` now also supports async-iterable streaming uploads, enforces bucket limits while consuming chunks, computes SHA-256 incrementally and atomically installs the completed object without buffering the whole upload in memory.
- A streaming-upload regression test covers byte count, hash parity and size-limit enforcement.

These are reusable foundations, not yet a production download endpoint or consumer migration. The token table migration has not been applied to the live Supabase database; no application flow issues or consumes these tokens yet. Existing Supabase signed URLs remain in use until the route, authorization checks and all call sites are migrated and tested.


### Capability download endpoint and share revocation

A server route is now present at `GET /api/private-file?token=...`. It accepts no bucket or path from the request; it resolves the opaque capability server-side, opens the file under the private root and streams it with attachment disposition, no-store caching, nosniff and a restrictive content-security policy. Unknown, expired, revoked and missing-file cases return the same 404 response.

Shared-link capabilities now carry a resource binding:
- client portal links bind to the client's current `share_token`;
- album links bind to the album's current `share_token` and owning client;
- each download rechecks that the resource still exists, the token has not been rotated/revoked, and the client space is not suspended.

This closes the gap where a previously issued file URL could otherwise outlive a suspended client or revoked share link. Authenticated and email capabilities remain revocable through the token registry; issuance and revocation still need to be wired into each business workflow.


### First progressive consumer: shared photo albums

`getSharedAlbum` now prefers a private-file capability URL for each photo when its local copy is present. If the private root is not configured, the file has not yet been copied, or the token registry is not deployed, it falls back to the existing one-hour Supabase signed URL. Album links are revalidated on every private download, including client suspension and album-token rotation/revocation. This is intentionally a read-side, per-file transition; uploads and all other consumers still use Supabase.

### Content validation and format compatibility

The private provider now checks leading file signatures for common image, PDF, ZIP/Office and legacy Office formats instead of trusting the extension or browser MIME header alone. The extension allowlist includes the existing PP CA `.xlsx` backups and common Premium document formats. Streaming uploads enforce size limits as chunks arrive and hash incrementally. JSON/text formats receive conservative header checks; full semantic document validation remains the responsibility of the calling workflow.


## Progressive application integration — 1 January 2027

The migration now has a guarded dual-read/dual-write path for a first set of application flows. Private writes require all three conditions: the private storage root is available, the token registry exists, and `PP_PRIVATE_STORAGE_WRITES_ENABLED=true`. Otherwise the existing Supabase upload/read path remains the fallback. The write switch is deliberately off by default so the app cannot start writing private files before the full source transfer is verified.

### Authenticated user flows moved behind the private bridge

- Intervention photos, worksite-sheet photos and subcontractor mission photos can upload to the private filesystem under user-owned path namespaces.
- Premium documents can upload to the private filesystem after checking the owning client and the caller's user/admin rights.
- Intervention report PDFs can upload to the private filesystem after checking that the intervention belongs to the authenticated user.
- Client planning PDFs can upload to the private filesystem after checking client ownership; finalization verifies the actual stored size before updating the database.
- Authenticated reads of intervention/worksite/subcontractor photos, Premium documents, reports and client planning PDFs now verify the corresponding database ownership before issuing a one-hour capability URL. Uncopied files fall back to Supabase signed URLs.
- Private deletes are attempted before legacy Supabase cleanup for photos, reports, Premium documents and planning PDFs. Worksite, subcontractor and intervention deletion flows now clean up associated private files while their ownership records still exist.

### Client share-token flows

- Client Premium documents, message attachments and Premium photos can upload through a separate share-token route. It rechecks the current client share token, suspension state and Premium entitlement where required.
- Shared album photos, client photos, Premium documents, attachments, intervention report PDFs and client planning PDFs prefer private capability URLs, with Supabase signed URLs retained as a migration fallback.
- Every shared download revalidates the live client/album share token and suspension state. Premium documents and Premium attachments additionally recheck that Premium is still enabled on every download.
- Capability issuance prunes expired tokens opportunistically. Raw tokens are never stored; only SHA-256 digests are persisted.

### Remaining work before full cutover

- Full-backup generation and 60-day retention now write to the private filesystem when it is active; a full restore drill and verification of every backup-consumer path are still required.
- CA backup generation, merged listing, two-file rotation and admin download now support private storage with Supabase fallback.
- AP supplier-order PDFs now use hashed, revocable email capabilities when private storage is active; the existing Supabase signed-URL path remains the fallback.
- Worksite method/SST PDFs now use private storage and seven-day email capabilities when available, with Supabase fallback.
- A final inventory and migration of any remaining direct Storage consumers is still required, followed by full regression tests.
- The token-table migration must be applied to the production database, the private root configured in the live Passenger environment, and the complete 7,056-object transfer verified against source hashes before production cutover.

No production data has been deleted, no Supabase Storage bucket has been changed, and no deployment or branch merge has been performed.


## Revue fonctionnelle complémentaire — 2 janvier 2027

Les derniers parcours d'upload ont été revus pour éviter tout appel préalable à Supabase Storage lorsqu'un dépôt privé peut être utilisé : calendrier client, photos Premium, documents Premium et pièces jointes de messages. Une URL d'upload Supabase n'est désormais demandée qu'en solution de repli, après échec d'indisponibilité du pont privé. Les pièces jointes de messages sont vérifiées dans le stockage privé avant l'enregistrement de leur référence.

Corrections complémentaires :
- prise en charge du format réel des jetons de partage clients (32 caractères hexadécimaux, vérifié sur les 275 clients de production) ;
- vérification des droits du propriétaire pour l'ouverture des pièces jointes de messages ;
- révocation et suppression des PDF SST associés à une fiche chantier supprimée ;
- suppression de toutes les versions de compte-rendu (PDF courant, PDF envoyé et historique) lors de la suppression d'une intervention ;
- maintien des sauvegardes CA et complètes lorsque la liste Supabase Storage devient indisponible mais que les fichiers privés sont présents.

La branche propre `feat/o2switch-private-storage-clean` est basée directement sur le `main` courant et porte la PR brouillon **#1020**. Cette branche évite d'embarquer l'historique divergent de l'ancienne branche de préparation. Les tests provider ont déjà passé dans le workflow de validation ; la génération des types de routes et la validation TypeScript sont en cours.

Les étapes hébergement restent externes : fin de copie et contrôle de tous les objets sur o2switch, configuration Passenger, application contrôlée de la migration SQL, tests fonctionnels sur le site, puis bascule. Aucun de ces changements de production n'a été exécuté.


## Exécution secondaire et contraintes de liens historiques — 2 janvier 2027

Un lanceur autonome a été ajouté pour le projet Supabase secondaire : `scripts/storage-migration/run-secondary-on-o2switch.sh`. Il demande la clé `service_role` dans le terminal (saisie masquée), la conserve uniquement dans `~/.config/pp-storage-migration-secondary.env` en mode 0600, vérifie l'URL exacte du projet secondaire, puis exécute huit lots reprenables de 200 objets vers `objects/pp-secours`. Il ne touche jamais au projet de production et ne supprime aucun objet source.

Le provider privé impose maintenant aussi les permissions POSIX : répertoires sans accès groupe/autres (mode 0700) et fichiers sans accès groupe/autres (mode 0600). Les tests couvrent les répertoires et fichiers trop permissifs.

**Attention aux anciens liens signés Supabase :** certains liens envoyés avant le basculement ont une durée de validité pouvant atteindre un an. Ils pointent directement vers le domaine Supabase et ne peuvent pas être redirigés vers o2switch. Les objets source correspondants doivent donc rester disponibles jusqu'à expiration de ces anciens liens, sauf décision explicite d'accepter leur invalidation. La copie privée ne signifie pas que les objets Supabase peuvent être supprimés immédiatement.
