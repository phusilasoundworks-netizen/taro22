-- TARO22 Blog V1: categories and articles
create table if not exists public.blog_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,100}$'),
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.blog_articles (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.blog_categories(id) on delete set null,
  title text not null check (char_length(title) between 1 and 220),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,140}$'),
  excerpt text,
  content_html text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  seo_title text,
  seo_description text,
  cover_image_url text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists blog_articles_public_idx on public.blog_articles(status,published_at desc) where status='published';
create index if not exists blog_articles_category_idx on public.blog_articles(category_id,status,published_at desc);
alter table public.blog_categories enable row level security;
alter table public.blog_articles enable row level security;
revoke all on public.blog_categories, public.blog_articles from anon, authenticated;
grant select, insert, update, delete on public.blog_categories, public.blog_articles to service_role;
insert into public.blog_categories(name,slug,description,sort_order)
select 'ความรู้เกี่ยวกับไพ่ทาโรต์','tarot-knowledge','บทความและความรู้เกี่ยวกับไพ่ทาโรต์',1
where not exists(select 1 from public.blog_categories);

insert into public.public_navigation(label,href,sort_order,is_visible)
select 'บทความ','/blog.html',6,true
where not exists(select 1 from public.public_navigation where href='/blog.html');
