-- ============================================================================
-- Uganda Science Holiday EdTech App — Neon PostgreSQL Schema & Seed
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- 1.1 Auth credentials (isolated from public profile queries)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1.2 Profiles (role & display details)
create table if not exists public.profiles (
  id uuid primary key references public.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  phone_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);

-- 1.3 Holiday Periods (controls active holiday window and UGX base rate)
create table if not exists public.holiday_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  base_price_ugx integer not null check (base_price_ugx > 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint holiday_dates_valid check (end_date >= start_date)
);

-- Ensure at most one holiday period can be active at any given time
create unique index if not exists one_active_holiday_period
  on public.holiday_periods (is_active)
  where (is_active = true);

-- 1.4 Core Science Subjects (strictly 4 subjects)
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique check (slug in ('mathematics', 'biology', 'chemistry', 'physics')),
  description text not null,
  created_at timestamptz not null default now()
);

-- 1.5 Mobile Money Transactions (MTN MoMo & Airtel Money)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  holiday_period_id uuid not null references public.holiday_periods (id) on delete restrict,
  tx_ref text not null unique,
  flw_tx_id text,
  amount_ugx integer not null check (amount_ugx > 0),
  network text not null check (network in ('MTN', 'AIRTEL')),
  phone_number text not null,
  subject_ids uuid[] not null check (cardinality(subject_ids) between 1 and 4),
  status text not null default 'pending' check (status in ('pending', 'successful', 'failed')),
  raw_webhook_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transactions_student_id on public.transactions (student_id);
create index if not exists idx_transactions_status on public.transactions (status);

-- 1.6 Subject Subscriptions (unlocked only after verified payment)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  holiday_period_id uuid not null references public.holiday_periods (id) on delete cascade,
  transaction_id uuid references public.transactions (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unique_student_subject_holiday unique (student_id, subject_id, holiday_period_id)
);

create index if not exists idx_subscriptions_lookup
  on public.subscriptions (student_id, subject_id, holiday_period_id, status);

-- 1.7 Structured Lessons (video + PDF paths or external HTTPS URLs)
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  video_url text,
  pdf_url text,
  topic_order integer not null default 1 check (topic_order > 0),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lessons_subject_order on public.lessons (subject_id, topic_order);

-- 1.8 Scheduled Live Sessions
create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  holiday_period_id uuid references public.holiday_periods (id) on delete set null,
  title text not null,
  meeting_url text not null,
  scheduled_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_live_sessions_subject_time on public.live_sessions (subject_id, scheduled_at);

-- ============================================================================
-- 2. UPDATED_AT TRIGGER
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_holiday_periods_updated_at on public.holiday_periods;
create trigger trg_holiday_periods_updated_at
  before update on public.holiday_periods
  for each row execute function public.set_updated_at();

drop trigger if exists trg_transactions_updated_at on public.transactions;
create trigger trg_transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_lessons_updated_at on public.lessons;
create trigger trg_lessons_updated_at
  before update on public.lessons
  for each row execute function public.set_updated_at();

drop trigger if exists trg_live_sessions_updated_at on public.live_sessions;
create trigger trg_live_sessions_updated_at
  before update on public.live_sessions
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. SEED DATA (4 Core Subjects + Initial Holiday Period)
-- ============================================================================

insert into public.subjects (name, slug, description)
values
  (
    'Mathematics',
    'mathematics',
    'Pure & Applied Mathematics aligned with UNEB O-Level and A-Level syllabi: calculus, vectors, probability, and algebraic proofs.'
  ),
  (
    'Biology',
    'biology',
    'Cellular physiology, genetics, ecology, and practical specimen analysis tailored for Ugandan UNEB holiday revision.'
  ),
  (
    'Chemistry',
    'chemistry',
    'Stoichiometry, organic synthesis, thermochemistry, and volumetric titration mastery with worked UNEB past paper drills.'
  ),
  (
    'Physics',
    'physics',
    'Mechanics, electricity, waves, optics, and modern physics taught through structured derivations and lab simulations.'
  )
on conflict (slug) do update
set
  name = excluded.name,
  description = excluded.description;

insert into public.holiday_periods (name, start_date, end_date, base_price_ugx, is_active)
select
  'End-of-Year Long Holiday (2026)',
  date '2026-12-01',
  date '2027-01-25',
  35000,
  true
where not exists (select 1 from public.holiday_periods);
