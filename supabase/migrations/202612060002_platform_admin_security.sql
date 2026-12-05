-- TARO22 single-owner platform admin authentication.
-- No mother account can become a platform admin. All access is server-side via service_role.

create table if not exists public.platform_admin_auth (
  id boolean primary key default true check (id = true),
  username text not null unique,
  password_salt text not null,
  password_hash text not null,
  totp_secret_ciphertext text,
  pending_totp_secret_ciphertext text,
  totp_enabled boolean not null default false,
  last_totp_step bigint not null default 0,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  session_version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_admin_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

alter table public.platform_admin_auth enable row level security;
alter table public.platform_admin_recovery_codes enable row level security;
revoke all on public.platform_admin_auth from anon, authenticated;
revoke all on public.platform_admin_recovery_codes from anon, authenticated;
grant select, insert, update, delete on public.platform_admin_auth to service_role;
grant select, insert, update, delete on public.platform_admin_recovery_codes to service_role;

comment on table public.platform_admin_auth is
'Single TARO22 platform owner. Credentials and TOTP state are only accessed by Cloudflare Pages Functions using service_role.';
comment on table public.platform_admin_recovery_codes is
'Hashed, one-time emergency login recovery codes for the single platform owner.';
