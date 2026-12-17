-- CleanLoop two-bin schema. Enable RLS on every exposed table.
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
  rssi integer, snr numeric(6,2), received_at timestamptz not null default now()
);
create index if not exists telemetry_bin_received_idx on public.telemetry(bin_id, received_at desc);
create table if not exists public.gateway_status (
  id bigint generated always as identity primary key,
  gateway_code text not null default 'GATEWAY-01',
  online boolean not null default false,
  rssi integer, snr numeric(6,2), last_seen_at timestamptz not null default now(),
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
  points integer not null check (points <> 0), reason text not null,
  reference text, created_at timestamptz not null default now()
);
create index if not exists reward_transactions_user_created_idx on public.reward_transactions(user_id, created_at desc);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.bins enable row level security;
alter table public.telemetry enable row level security;
alter table public.gateway_status enable row level security;
alter table public.collection_events enable row level security;
alter table public.reward_transactions enable row level security;

drop policy if exists "profiles read own" on public.profiles;
create policy "profiles read own" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "bins readable" on public.bins;
create policy "bins readable" on public.bins for select to anon, authenticated using (true);
drop policy if exists "telemetry readable" on public.telemetry;
create policy "telemetry readable" on public.telemetry for select to anon, authenticated using (true);
drop policy if exists "gateway status readable" on public.gateway_status;
create policy "gateway status readable" on public.gateway_status for select to anon, authenticated using (true);
drop policy if exists "collection events readable" on public.collection_events;
create policy "collection events readable" on public.collection_events for select to anon, authenticated using (true);
drop policy if exists "users read own rewards" on public.reward_transactions;
create policy "users read own rewards" on public.reward_transactions for select to authenticated using (auth.uid() = user_id);

insert into public.bins (bin_code, name)
values ('BIN-01', 'Smart Bin 01'), ('BIN-02', 'Smart Bin 02')
on conflict (bin_code) do nothing;