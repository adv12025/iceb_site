-- ============================================================================
-- 0014: one-time password reset codes
--   * only the Edge Function (service role) can read or write this table
--   * codes are stored as SHA-256 hashes, expire in 15 minutes, single use
-- ============================================================================

create table public.password_reset_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null check (char_length(code_hash) = 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);

create index password_reset_codes_user_created_idx
  on public.password_reset_codes (user_id, created_at desc);

alter table public.password_reset_codes enable row level security;
revoke all on public.password_reset_codes from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.password_reset_codes to service_role;
