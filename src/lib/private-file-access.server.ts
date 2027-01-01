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
  token_hash: string;
  bucket: string;
  object_path: string;
  owner_user_id: string | null;
  audience: "authenticated" | "share-token" | "email";
  purpose: string;
  expires_at: string;
  revoked_at: string | null;
};

type QueryResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type TokenTable = {
  insert: (row: Record<string, unknown>) => QueryResult<unknown>;
  select: (columns: string) => {
    eq: (column: string, value: string) => {
      maybeSingle: () => QueryResult<TokenRow>;
    };
  };
  update: (patch: Record<string, unknown>) => {
    eq: (column: string, value: string) => QueryResult<unknown>;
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

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000).toISOString();
  const { error } = await table().insert({
    token_hash: digest(token),
    bucket: input.bucket,
    object_path: input.objectPath,
    owner_user_id: input.ownerUserId ?? null,
    audience: input.audience,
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
    .select("id,token_hash,bucket,object_path,owner_user_id,audience,purpose,expires_at,revoked_at")
    .eq("token_hash", digest(token))
    .maybeSingle();
  if (error) throw new Error(`Vérification du lien privé impossible : ${error.message}`);
  if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now()) {
    throw new Error("Lien de fichier expiré ou révoqué");
  }
  validateObject(data.bucket, data.object_path);
  return data;
}

/** Revoke a capability by its raw token; only server-side callers may invoke this. */
export async function revokePrivateFileToken(token: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) throw new Error("Lien de fichier invalide");
  const { error } = await table()
    .update({ revoked_at: new Date().toISOString() })
    .eq("token_hash", digest(token));
  if (error) throw new Error(`Révocation du lien privé impossible : ${error.message}`);
}
