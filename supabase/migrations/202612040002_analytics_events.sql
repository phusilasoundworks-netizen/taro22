-- TARO22: unified analytics event log and daily mother rollups
-- Apply once in Supabase SQL Editor. Does not modify existing tarot/room tables.

create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  mother_id uuid null references public.mother_profiles(user_id) on delete set null,
  room_id uuid null references public.rooms(id) on delete set null,
  event_type text not null check (event_type in (
    'profile_view',
    'join_click',
    'room_created',
    'room_joined',
    'reading_completed'
  )),
  visitor_key text null
    check (visitor_key is null or char_length(visitor_key) between 16 and 128),
  page_path text null
    check (page_path is null or char_length(page_path) <= 500),
  referrer_host text null
    check (referrer_host is null or char_length(referrer_host) <= 255),
  event_key uuid null,
  created_at timestamptz not null default now()
);

-- A retried event can be safely ignored when the caller supplies the same event_key.
create unique index if not exists analytics_events_event_key_uidx
  on public.analytics_events(event_key)
  where event_key is not null;

create index if not exists analytics_events_mother_created_idx
  on public.analytics_events(mother_id, created_at desc);

create index if not exists analytics_events_type_created_idx
  on public.analytics_events(event_type, created_at desc);

create index if not exists analytics_events_room_idx
  on public.analytics_events(room_id)
  where room_id is not null;

create table if not exists public.mother_daily_stats (
  mother_id uuid not null references public.mother_profiles(user_id) on delete cascade,
  stat_date date not null,
  page_views bigint not null default 0 check (page_views >= 0),
  join_clicks bigint not null default 0 check (join_clicks >= 0),
  rooms_created bigint not null default 0 check (rooms_created >= 0),
  rooms_joined bigint not null default 0 check (rooms_joined >= 0),
  readings_completed bigint not null default 0 check (readings_completed >= 0),
  updated_at timestamptz not null default now(),
  primary key (mother_id, stat_date)
);

create index if not exists mother_daily_stats_date_idx
  on public.mother_daily_stats(stat_date desc);

-- One event stream feeds both mother-level rollups and platform-wide reporting.
create or replace function public.taro22_rollup_analytics_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.mother_id is null then
    return new;
  end if;

  insert into public.mother_daily_stats (
    mother_id, stat_date, page_views, join_clicks,
    rooms_created, rooms_joined, readings_completed, updated_at
  )
  values (
    new.mother_id,
    (new.created_at at time zone 'UTC')::date,
    case when new.event_type = 'profile_view' then 1 else 0 end,
    case when new.event_type = 'join_click' then 1 else 0 end,
    case when new.event_type = 'room_created' then 1 else 0 end,
    case when new.event_type = 'room_joined' then 1 else 0 end,
    case when new.event_type = 'reading_completed' then 1 else 0 end,
    now()
  )
  on conflict (mother_id, stat_date) do update set
    page_views = public.mother_daily_stats.page_views + excluded.page_views,
    join_clicks = public.mother_daily_stats.join_clicks + excluded.join_clicks,
    rooms_created = public.mother_daily_stats.rooms_created + excluded.rooms_created,
    rooms_joined = public.mother_daily_stats.rooms_joined + excluded.rooms_joined,
    readings_completed = public.mother_daily_stats.readings_completed + excluded.readings_completed,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists analytics_events_rollup on public.analytics_events;
create trigger analytics_events_rollup
after insert on public.analytics_events
for each row execute function public.taro22_rollup_analytics_event();

-- Analytics writes and reads are server-side only. Do not expose raw visitor events to browsers.
alter table public.analytics_events enable row level security;
alter table public.mother_daily_stats enable row level security;

revoke all on table public.analytics_events from anon, authenticated;
revoke all on table public.mother_daily_stats from anon, authenticated;
grant select, insert on table public.analytics_events to service_role;
grant select on table public.mother_daily_stats to service_role;
grant usage, select on sequence public.analytics_events_id_seq to service_role;

comment on table public.analytics_events is
'TARO22 single source of truth for profile and reading journey analytics. Server-side access only.';
comment on table public.mother_daily_stats is
'TARO22 daily rollups derived automatically from analytics_events; not a separate event stream.';
