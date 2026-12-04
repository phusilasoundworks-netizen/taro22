-- TARO22: persistent, ordered customer card selections for each reading room.
-- Apply this migration in the Supabase SQL Editor before testing the selection flow.

create table if not exists public.room_selections (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  member_id uuid not null references public.room_members(id) on delete cascade,
  card_id integer not null check (card_id between 0 and 21),
  selection_order smallint not null check (selection_order between 1 and 10),
  table_position smallint not null check (table_position between 1 and 22),
  created_at timestamptz not null default now(),
  constraint room_selections_unique_card unique (room_id, card_id),
  constraint room_selections_unique_order unique (room_id, selection_order)
);

create index if not exists room_selections_room_order_idx
  on public.room_selections(room_id, selection_order);

alter table public.room_selections enable row level security;
revoke all on public.room_selections from anon, authenticated;
grant select, insert, update, delete on public.room_selections to service_role;

create or replace function public.replace_room_selections(
  p_room_id uuid,
  p_member_id uuid,
  p_selections jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_status text;
  v_member_room uuid;
  v_member_role text;
  v_count integer;
  v_item jsonb;
  v_card_id integer;
  v_order integer;
begin
  select status into v_room_status
  from public.rooms where id = p_room_id for update;

  if not found then
    raise exception 'ไม่พบห้องนี้';
  end if;
  if v_room_status = 'completed' then
    raise exception 'ห้องนี้ปิดการใช้งานแล้ว';
  end if;

  select room_id, role into v_member_room, v_member_role
  from public.room_members where id = p_member_id;

  if v_member_room is distinct from p_room_id or v_member_role is distinct from 'guest' then
    raise exception 'ไม่มีสิทธิ์ส่งผลการเลือกในห้องนี้';
  end if;

  if jsonb_typeof(p_selections) is distinct from 'array' then
    raise exception 'รูปแบบรายการไพ่ไม่ถูกต้อง';
  end if;

  v_count := jsonb_array_length(p_selections);
  if v_count > 10 then
    raise exception 'เลือกไพ่ได้ไม่เกิน 10 ใบ';
  end if;

  for v_item in select value from jsonb_array_elements(p_selections)
  loop
    begin
      v_card_id := (v_item->>'card_id')::integer;
      v_order := (v_item->>'position')::integer;
    exception when others then
      raise exception 'ข้อมูลไพ่ไม่ถูกต้อง';
    end;
    if v_card_id < 0 or v_card_id > 21 or v_order < 1 or v_order > 10 then
      raise exception 'ข้อมูลไพ่ไม่ถูกต้อง';
    end if;
  end loop;

  if (select count(distinct (value->>'card_id')) from jsonb_array_elements(p_selections)) <> v_count
     or (select count(distinct (value->>'position')) from jsonb_array_elements(p_selections)) <> v_count then
    raise exception 'พบไพ่หรือลำดับซ้ำกัน';
  end if;

  delete from public.room_selections where room_id = p_room_id;

  insert into public.room_selections(room_id, member_id, card_id, selection_order, table_position)
  select p_room_id, p_member_id,
         (value->>'card_id')::integer,
         (value->>'position')::smallint,
         (value->>'card_id')::integer + 1
  from jsonb_array_elements(p_selections)
  order by (value->>'position')::integer;
end;
$$;

revoke all on function public.replace_room_selections(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_room_selections(uuid, uuid, jsonb) to service_role;
