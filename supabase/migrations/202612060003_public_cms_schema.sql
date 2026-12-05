-- TARO22 public website CMS schema. Content is separate from operational/customer data.
-- Only Cloudflare Pages Functions using service_role may read or write these tables.

create table if not exists public.site_settings (
  id boolean primary key default true check (id = true),
  site_name text not null default 'TARO22',
  canonical_origin text not null default 'https://taro22.com',
  logo_asset text,
  support_email text,
  support_url text,
  social_links jsonb not null default '{}'::jsonb,
  default_meta_title text,
  default_meta_description text,
  updated_at timestamptz not null default now()
);

create table if not exists public.public_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,100}$'),
  title text not null,
  description text,
  content_json jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  seo_title text,
  seo_description text,
  canonical_path text,
  og_image text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.public_navigation (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  href text not null,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.public_faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer_json jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('privacy','terms')),
  version integer not null,
  content_json jsonb not null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  effective_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (document_type, version)
);

create table if not exists public.content_revisions (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('site_settings','public_pages','public_navigation','public_faqs','legal_documents')),
  entity_id uuid,
  action text not null check (action in ('create','update','publish','unpublish','archive','delete')),
  snapshot_json jsonb not null,
  actor text not null default 'platform-owner',
  created_at timestamptz not null default now()
);

create index if not exists public_pages_status_updated_idx on public.public_pages(status, updated_at desc);
create index if not exists public_navigation_visible_order_idx on public.public_navigation(is_visible, sort_order);
create index if not exists public_faqs_published_order_idx on public.public_faqs(is_published, sort_order);
create index if not exists legal_documents_type_status_idx on public.legal_documents(document_type, status, version desc);
create index if not exists content_revisions_entity_created_idx on public.content_revisions(entity_type, entity_id, created_at desc);

alter table public.site_settings enable row level security;
alter table public.public_pages enable row level security;
alter table public.public_navigation enable row level security;
alter table public.public_faqs enable row level security;
alter table public.legal_documents enable row level security;
alter table public.content_revisions enable row level security;

revoke all on public.site_settings, public.public_pages, public.public_navigation,
  public.public_faqs, public.legal_documents, public.content_revisions from anon, authenticated;
grant select, insert, update, delete on public.site_settings, public.public_pages,
  public.public_navigation, public.public_faqs, public.legal_documents,
  public.content_revisions to service_role;

comment on table public.public_pages is 'CMS pages. Store structured JSON blocks; never render untrusted HTML without sanitization.';
comment on table public.content_revisions is 'Append-only snapshots for platform-owner content changes.';
comment on table public.legal_documents is 'Versioned legal documents; publish only after legal review.';
