-- Add shared explanation popup and one-card follow-up draw flow.
alter table public.room_spreads
  add column if not exists explain_position smallint,
  add column if not exists return_to_reading boolean not null default false;
alter table public.room_spreads
  drop constraint if exists room_spreads_explain_position_range;
alter table public.room_spreads
  add constraint room_spreads_explain_position_range
  check (explain_position is null or explain_position between 1 and 10);
