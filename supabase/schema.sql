-- CleanLoop production schema: two ESP32 LoRa bin nodes and one ESP8266 LoRa gateway.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'civilian' check (role in ('civilian','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.bins (
  id uuid primary key default gen_random_uuid(),
  bin_code text not null unique check (bin_code in ('BIN-01','BIN-02')),
  name text not null,
  latitude double precision,
  longitude double precision,
  location_label text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null and longitude is null) or
    (latitude between -90 and 90 and longitude between -180 and 180))
);

create table if not exists public.telemetry (
  id bigint generated always as identity primary key,
  bin_id uuid not null references public.bins(id) on delete cascade,
  fill_percent numeric(5,2) not null check (fill_percent between 0 and 100),
  distance_cm numeric(8,2) check (distance_cm is null or distance_cm >= 0),
  battery_percent numeric(5,2) check (battery_percent is null or battery_percent between 0 and 100),
  rssi integer,
  snr numeric(6,2),
  received_at timestamptz not null default now()
);
create index if not exists telemetry_bin_received_idx on public.telemetry(bin_id, received_at desc);

create table if not exists public.gateway_status (
  id bigint generated always as identity primary key,
  gateway_code text not null default 'GATEWAY-01',
  online boolean not null default false,
  rssi integer,
  snr numeric(6,2),
  last_seen_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);

create table if not exists public.collection_events (
  id bigint generated always as identity primary key,
  bin_id uuid not null references public.bins(id),
  collected_by uuid references auth.users(id) on delete set null,
  collected_at timestamptz not null default now(),
  fill_percent_before numeric(5,2) check (fill_percent_before is null or fill_percent_before between 0 and 100),
  notes text
);

create table if not exists public.reward_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null check (points <> 0),
  reason text not null,
  reference text,
  created_at timestamptz not null default now()
);
create index if not exists reward_transactions_user_created_idx on public.reward_transactions(user_id, created_at desc);

-- Profile is created automatically on signup. Clients cannot choose or update their role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Helper used only by signed-in RLS policies. It accepts no caller-supplied user ID.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.bins enable row level security;
alter table public.telemetry enable row level security;
alter table public.gateway_status enable row level security;
alter table public.collection_events enable row level security;
alter table public.reward_transactions enable row level security;

-- Remove broad client write privileges. The gateway uses the server-only service key.
revoke all on public.profiles, public.bins, public.telemetry, public.gateway_status,
  public.collection_events, public.reward_transactions from anon, authenticated;

grant select on public.profiles to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant select on public.bins, public.telemetry, public.gateway_status to anon, authenticated;
grant update(latitude, longitude, location_label, name, is_active) on public.bins to authenticated;
grant select, insert on public.collection_events to authenticated;
grant select, insert on public.reward_transactions to authenticated;

drop policy if exists "profiles read own" on public.profiles;
drop policy if exists "profiles admin read" on public.profiles;
drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin" on public.profiles
  for select to authenticated using ((select auth.uid()) = id or (select private.is_admin()));
drop policy if exists "profiles update own display name" on public.profiles;
create policy "profiles update own display name" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
drop policy if exists "profiles admin read" on public.profiles;
create policy "profiles admin read" on public.profiles
  for select to authenticated using ((select private.is_admin()));

drop policy if exists "bins readable" on public.bins;
create policy "bins readable" on public.bins
  for select to anon, authenticated using (true);
drop policy if exists "bins admin update" on public.bins;
create policy "bins admin update" on public.bins
  for update to authenticated using ((select public.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "telemetry readable" on public.telemetry;
create policy "telemetry readable" on public.telemetry
  for select to anon, authenticated using (true);
drop policy if exists "gateway status readable" on public.gateway_status;
create policy "gateway status readable" on public.gateway_status
  for select to anon, authenticated using (true);

drop policy if exists "collection events readable" on public.collection_events;
drop policy if exists "collection events admin read" on public.collection_events;
create policy "collection events admin read" on public.collection_events
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "collection events admin insert" on public.collection_events;
create policy "collection events admin insert" on public.collection_events
  for insert to authenticated with check ((select public.is_admin()));

drop policy if exists "users read own rewards" on public.reward_transactions;
create policy "users read own rewards" on public.reward_transactions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "reward transactions admin read" on public.reward_transactions;
create policy "reward transactions admin read" on public.reward_transactions
  for select to authenticated using ((select public.is_admin()));
drop policy if exists "reward transactions admin insert" on public.reward_transactions;
create policy "reward transactions admin insert" on public.reward_transactions
  for insert to authenticated with check ((select public.is_admin()));

insert into public.bins (bin_code, name)
values ('BIN-01', 'Smart Bin 01'), ('BIN-02', 'Smart Bin 02')
on conflict (bin_code) do nothing;
