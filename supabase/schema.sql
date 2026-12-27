-- Arps Decline Curve Analysis — Supabase schema
-- Run in the SQL editor of YOUR Supabase project (demo project, not a production app database).
-- Then set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.

create table if not exists public.decline_forecasts (
  id uuid primary key default gen_random_uuid(),
  scenario_name text not null,
  model text not null,
  qi_bbl_d double precision,
  di_per_month double precision,
  b_factor double precision,
  r_squared double precision,
  q_econ_bbl_d double precision,
  eur_remaining_bbl double precision,
  eur_total_bbl double precision,
  source_label text,
  created_at timestamptz not null default now()
);

alter table public.decline_forecasts enable row level security;

-- Demo-open policies (tighten with auth before production use)
drop policy if exists "anon insert forecasts" on public.decline_forecasts;
create policy "anon insert forecasts" on public.decline_forecasts for insert to anon with check (true);
drop policy if exists "anon select forecasts" on public.decline_forecasts;
create policy "anon select forecasts" on public.decline_forecasts for select to anon using (true);
