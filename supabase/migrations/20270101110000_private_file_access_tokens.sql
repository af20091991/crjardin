-- Revocable opaque access capabilities for files stored on the private o2switch volume.
-- The raw token is never persisted. Only its SHA-256 digest is stored.
create table if not exists public.private_file_access_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  bucket text not null check (bucket in (
    'ap-orders',
    'chantier-photos',
    'client-plannings',
    'client-premium',
    'intervention-reports',
    'pp-backups'
  )),
  object_path text not null check (
    object_path <> ''
    and object_path !~ '(^/|\\|(^|/)\.\.?(/|$))'
  ),
  owner_user_id uuid null references auth.users(id) on delete cascade,
  audience text not null check (audience in ('authenticated', 'share-token', 'email')),
  resource_type text null check (resource_type in ('client', 'album')),
  resource_id uuid null,
  resource_token_hash text null check (resource_token_hash is null or resource_token_hash ~ '^[0-9a-f]{64}  purpose text not null check (length(trim(purpose)) between 1 and 120),
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  created_by uuid null references auth.users(id) on delete set null,
  check (
    (audience = 'share-token' and resource_type is not null and resource_id is not null and resource_token_hash is not null)
    or (audience <> 'share-token' and resource_type is null and resource_id is null and resource_token_hash is null)
  ),
  last_used_at timestamptz null
);

create index if not exists private_file_access_tokens_expiry_idx
  on public.private_file_access_tokens (expires_at)
  where revoked_at is null;
create index if not exists private_file_access_tokens_owner_idx
  on public.private_file_access_tokens (owner_user_id, created_at desc);

alter table public.private_file_access_tokens enable row level security;
revoke all on table public.private_file_access_tokens from anon, authenticated;
grant select, insert, update, delete on table public.private_file_access_tokens to service_role;

comment on table public.private_file_access_tokens is
  'Hashed, revocable capabilities for private filesystem downloads. Never expose raw tokens or filesystem paths to clients.';
),
  purpose text not null check (length(trim(purpose)) between 1 and 120),
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  created_by uuid null references auth.users(id) on delete set null,
  last_used_at timestamptz null
);

create index if not exists private_file_access_tokens_expiry_idx
  on public.private_file_access_tokens (expires_at)
  where revoked_at is null;
create index if not exists private_file_access_tokens_owner_idx
  on public.private_file_access_tokens (owner_user_id, created_at desc);

alter table public.private_file_access_tokens enable row level security;
revoke all on table public.private_file_access_tokens from anon, authenticated;
grant select, insert, update, delete on table public.private_file_access_tokens to service_role;

comment on table public.private_file_access_tokens is
  'Hashed, revocable capabilities for private filesystem downloads. Never expose raw tokens or filesystem paths to clients.';
