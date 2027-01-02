import { createHash, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const ALLOWED_BUCKETS = new Set([
  "ap-orders",
  "chantier-photos",
  "client-plannings",
  "client-premium",
  "intervention-reports",
  "pp-backups",
]);
const MAX_TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 366;

type TokenRow = {
  id: string;
  bucket: string;
  object_path: string;
  owner_user_id: string | null;
  audience: "authenticated" | "share-token" | "email";
  requires_premium: boolean;
  resource_type: "client" | "album" | null;
  resource_id: string | null;
  resource_token_hash: string | null;
  purpose: string;
  expires_at: string;
  revoked_at: string | null;
};

type QueryResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type TokenUpdateQuery = QueryResult<unknown> & {
  eq: (column: string, value: string) => TokenUpdateQuery;
};
let lastExpiredTokenPruneAt = 0;

type TokenTable = {
  insert: (row: Record<string, unknown>) => QueryResult<unknown>;
  select: (columns: string) => {
    eq: (column: string, value: string) => {
      maybeSingle: () => QueryResult<TokenRow>;
    };
  };
  update: (patch: Record<string, unknown>) => TokenUpdateQuery;
  delete: () => {
    lt: (column: string, value: string) => QueryResult<unknown>;
  };
};

function table(): TokenTable {
  return (supabaseAdmin as unknown as { from: (name: string) => TokenTable }).from(
    "private_file_access_tokens",
  );
}

function digest(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function validateObject(bucket: string, objectPath: string): void {
  if (!ALLOWED_BUCKETS.has(bucket)) throw new Error("Conteneur de fichier non autorisé");
  if (
    !objectPath ||
    objectPath.length > 1024 ||
    objectPath.startsWith("/") ||
    objectPath.includes("\\") ||
    objectPath.includes("\0") ||
    objectPath.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("Chemin de fichier invalide");
  }
}

export interface IssuePrivateFileTokenInput {
  bucket: string;
  objectPath: string;
  ownerUserId?: string | null;
  audience: "authenticated" | "share-token" | "email";
  purpose: string;
  expiresInSeconds: number;
  createdBy?: string | null;
  resource?: { type: "client" | "album"; id: string; token: string };
  requiresPremium?: boolean;
}

/**
 * Issue a random, revocable download capability.
 * IMPORTANT: the caller must first authorize the requested business object,
 * including owner/client/share-token status and suspension/expiry rules.
 */
export async function issuePrivateFileToken(input: IssuePrivateFileTokenInput) {
  validateObject(input.bucket, input.objectPath);
  if (!input.purpose.trim() || input.purpose.trim().length > 120) {
    throw new Error("Motif du lien invalide");
  }
  if (
    !Number.isInteger(input.expiresInSeconds) ||
    input.expiresInSeconds < 1 ||
    input.expiresInSeconds > MAX_TOKEN_LIFETIME_SECONDS
  ) {
    throw new Error("Durée du lien invalide");
  }

  if (input.audience === "share-token" && (!input.resource?.id || !input.resource.token)) {
    throw new Error("Un contexte de partage révocable est requis");
  }
  if (input.audience !== "share-token" && input.resource) {
    throw new Error("Contexte de partage inattendu");
  }

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + input.expiresInSeconds * 1000).toISOString();
  // Prune expired capabilities at most once per process per hour.
  if (now.getTime() - lastExpiredTokenPruneAt >= 60 * 60 * 1000) {
    await table().delete().lt("expires_at", now.toISOString());
    lastExpiredTokenPruneAt = now.getTime();
  }
  const { error } = await table().insert({
    token_hash: digest(token),
    bucket: input.bucket,
    object_path: input.objectPath,
    owner_user_id: input.ownerUserId ?? null,
    audience: input.audience,
    requires_premium: input.requiresPremium ?? false,
    resource_type: input.resource?.type ?? null,
    resource_id: input.resource?.id ?? null,
    resource_token_hash: input.resource ? digest(input.resource.token) : null,
    purpose: input.purpose.trim(),
    expires_at: expiresAt,
    created_by: input.createdBy ?? null,
  });
  if (error) throw new Error(`Création du lien privé impossible : ${error.message}`);
  return { token, expiresAt };
}

/** Resolve a token without ever returning its digest to the caller. */
export async function resolvePrivateFileToken(token: string): Promise<TokenRow> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new Error("Lien de fichier invalide");
  const { data, error } = await table()
    .select(
      "id,bucket,object_path,owner_user_id,audience,requires_premium,resource_type,resource_id,resource_token_hash,purpose,expires_at,revoked_at",
    )
    .eq("token_hash", digest(token))
    .maybeSingle();
  if (error) throw new Error(`Vérification du lien privé impossible : ${error.message}`);
  if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now()) {
    throw new Error("Lien de fichier expiré ou révoqué");
  }
  validateObject(data.bucket, data.object_path);
  if (data.audience === "share-token") await assertShareCapabilityActive(data);
  return data;
}

async function assertShareCapabilityActive(capability: TokenRow): Promise<void> {
  if (
    !capability.resource_type ||
    !capability.resource_id ||
    !capability.resource_token_hash
  ) {
    throw new Error("Lien de partage invalide");
  }

  type Row = Record<string, unknown>;
  type Db = {
    from: (name: string) => {
      select: (columns: string) => {
        eq: (column: string, value: string) => {
          maybeSingle: () => QueryResult<Row>;
        };
      };
    };
  };
  const db = supabaseAdmin as unknown as Db;

  if (capability.resource_type === "client") {
    const { data: client, error } = await db
      .from("clients")
      .select("id,share_token,espace_client_suspendu,ceev_enabled,ceev_planning_path")
      .eq("id", capability.resource_id)
      .maybeSingle();
    if (
      error ||
      !client ||
      client.espace_client_suspendu === true ||
      typeof client.share_token !== "string" ||
      digest(client.share_token) !== capability.resource_token_hash
    ) {
      throw new Error("Lien de partage expiré ou révoqué");
    }
    if (capability.requires_premium) {
      const { data: premium, error: premiumError } = await db
        .from("client_premium")
        .select("enabled")
        .eq("client_id", capability.resource_id)
        .maybeSingle();
      if (premiumError || premium?.enabled !== true) {
        throw new Error("Espace Premium désactivé");
      }
    }
    if (
      capability.purpose.toLowerCase().includes("calendrier travaux") &&
      (client.ceev_enabled !== true || client.ceev_planning_path !== capability.object_path)
    ) {
      throw new Error("Calendrier client désactivé ou remplacé");
    }
    return;
  }

  const { data: album, error: albumError } = await db
    .from("client_photo_albums")
    .select("id,share_token,client_id")
    .eq("id", capability.resource_id)
    .maybeSingle();
  if (
    albumError ||
    !album ||
    typeof album.share_token !== "string" ||
    digest(album.share_token) !== capability.resource_token_hash ||
    typeof album.client_id !== "string"
  ) {
    throw new Error("Lien de partage expiré ou révoqué");
  }

  const { data: client, error: clientError } = await db
    .from("clients")
    .select("id,espace_client_suspendu")
    .eq("id", album.client_id)
    .maybeSingle();
  if (clientError || !client || client.espace_client_suspendu === true) {
    throw new Error("Espace client suspendu ou indisponible");
  }
}

/**
 * Return a relative download URL only when the private copy and token registry
 * are both available. Callers may safely retain their existing Supabase
 * signed-URL fallback while the initial transfer is incomplete.
 */
export async function tryCreatePrivateFileUrl(
  input: IssuePrivateFileTokenInput,
): Promise<string | null> {
  try {
    const { openPrivateObject } = await import("@/lib/private-storage.server");
    const file = await openPrivateObject(input.bucket, input.objectPath);
    file.stream.destroy();
    const capability = await issuePrivateFileToken(input);
    return `/api/private-file?token=${encodeURIComponent(capability.token)}`;
  } catch {
    return null;
  }
}


/** Revoke every outstanding capability that points at a logical object. */
export async function revokePrivateFileTokensForObject(
  bucket: string,
  objectPath: string,
): Promise<void> {
  const { error } = await table()
    .update({ revoked_at: new Date().toISOString() })
    .eq("bucket", bucket)
    .eq("object_path", objectPath);
  if (error) throw new Error(`Révocation des liens privés impossible : ${error.message}`);
}

/** Revoke a capability by its raw token; only server-side callers may invoke this. */
export async function revokePrivateFileToken(token: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new Error("Lien de fichier invalide");
  const { error } = await table()
    .update({ revoked_at: new Date().toISOString() })
    .eq("token_hash", digest(token));
  if (error) throw new Error(`Révocation du lien privé impossible : ${error.message}`);
}
