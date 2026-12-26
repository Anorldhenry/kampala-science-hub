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
  username text,
  password_hash text not null,
  session_version integer not null default 1 check (session_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users add column if not exists username text;
alter table public.users add column if not exists session_version integer not null default 1;
create unique index if not exists idx_users_username_lower
  on public.users (lower(username))
  where username is not null;

-- 1.2 Profiles (role & display details)
create table if not exists public.profiles (
  id uuid primary key references public.users (id) on delete cascade,
  email text not null unique,
  username text,
  full_name text not null default '',
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  phone_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists username text;
create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(username))
  where username is not null;

create index if not exists idx_profiles_role on public.profiles (role);

-- 1.3 Holiday Periods (controls active holiday window, UGX base rate, and 2–4 subject discounts)
create table if not exists public.holiday_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date not null,
  base_price_ugx integer not null check (base_price_ugx > 0),
  discount_2_percent integer not null default 10 check (discount_2_percent between 0 and 95),
  discount_3_percent integer not null default 15 check (discount_3_percent between 0 and 95),
  discount_4_percent integer not null default 25 check (discount_4_percent between 0 and 95),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint holiday_dates_valid check (end_date >= start_date)
);

alter table public.holiday_periods add column if not exists discount_2_percent integer not null default 10;
alter table public.holiday_periods add column if not exists discount_3_percent integer not null default 15;
alter table public.holiday_periods add column if not exists discount_4_percent integer not null default 25;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'holiday_discount_2_valid'
  ) then
    alter table public.holiday_periods
      add constraint holiday_discount_2_valid check (discount_2_percent between 0 and 95);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'holiday_discount_3_valid'
  ) then
    alter table public.holiday_periods
      add constraint holiday_discount_3_valid check (discount_3_percent between 0 and 95);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'holiday_discount_4_valid'
  ) then
    alter table public.holiday_periods
      add constraint holiday_discount_4_valid check (discount_4_percent between 0 and 95);
  end if;
end
$$;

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
create unique index if not exists idx_transactions_flw_tx_id_successful
  on public.transactions (flw_tx_id)
  where flw_tx_id is not null and status = 'successful';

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

-- 1.7 Structured Lessons (A-Level S.5/S.6 video + PDF paths, units, & free previews)
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  class_level text not null default 'A-Level',
  unit_name text not null default 'Core A-Level Syllabus',
  is_free_preview boolean not null default false,
  video_url text,
  video_size_bytes bigint,
  pdf_url text,
  pdf_size_bytes bigint,
  topic_order integer not null default 1 check (topic_order > 0),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lessons add column if not exists class_level text not null default 'A-Level';
alter table public.lessons add column if not exists unit_name text not null default 'Core A-Level Syllabus';
alter table public.lessons add column if not exists is_free_preview boolean not null default false;
alter table public.lessons add column if not exists video_size_bytes bigint;
alter table public.lessons add column if not exists pdf_size_bytes bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'lessons_class_level_valid'
  ) then
    alter table public.lessons
      add constraint lessons_class_level_valid
      check (class_level in ('A-Level', 'S.5', 'S.6', 'O-Level', 'S.1', 'S.2', 'S.3', 'S.4'));
  end if;
end
$$;

create index if not exists idx_lessons_subject_order on public.lessons (subject_id, topic_order);
create index if not exists idx_lessons_free_preview on public.lessons (subject_id, is_free_preview) where is_free_preview = true and is_published = true;

-- 1.8 Scheduled Live Sessions
create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  holiday_period_id uuid references public.holiday_periods (id) on delete set null,
  title text not null,
  class_level text not null default 'A-Level',
  meeting_url text not null,
  scheduled_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.live_sessions add column if not exists class_level text not null default 'A-Level';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'live_sessions_class_level_valid'
  ) then
    alter table public.live_sessions
      add constraint live_sessions_class_level_valid
      check (class_level in ('A-Level', 'S.5', 'S.6', 'O-Level', 'S.1', 'S.2', 'S.3', 'S.4'));
  end if;
end
$$;

create index if not exists idx_live_sessions_subject_time on public.live_sessions (subject_id, scheduled_at);

-- 1.9 Lesson Progress Tracking
create table if not exists public.lesson_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  completed boolean not null default true,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unique_student_lesson_progress unique (student_id, lesson_id)
);

create index if not exists idx_lesson_progress_student
  on public.lesson_progress (student_id, completed);

-- 1.10 Lesson Q&A (Student questions & Teacher answers)
create table if not exists public.lesson_questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_text text not null,
  answer_text text,
  answered_by uuid references public.profiles (id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lesson_questions_lesson_time
  on public.lesson_questions (lesson_id, created_at desc);

-- 1.11 Quick Self-Check Quizzes (UNEB-style MCQs per lesson)
create table if not exists public.lesson_quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  question text not null,
  options jsonb not null,
  correct_option_index integer not null check (correct_option_index between 0 and 3),
  explanation text not null default '',
  question_order integer not null default 1 check (question_order > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lesson_quizzes_lesson_order
  on public.lesson_quizzes (lesson_id, question_order);

-- 1.12 Student Quiz Attempts
create table if not exists public.lesson_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  score integer not null check (score >= 0),
  total_questions integer not null check (total_questions > 0),
  answers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_lesson_quiz_attempts_lookup
  on public.lesson_quiz_attempts (student_id, lesson_id, created_at desc);

-- 1.13 Self-Service Password Reset Tokens (single-use, SHA-256 hashed)
create table if not exists public.password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  requested_ip text not null default 'local',
  created_at timestamptz not null default now()
);

create index if not exists idx_password_reset_tokens_user_active
  on public.password_reset_tokens (user_id, expires_at desc)
  where used_at is null;

-- 1.14 Admin Security & Operations Audit Log
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null,
  action text not null,
  target_type text not null,
  target_id text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created
  on public.admin_audit_logs (created_at desc);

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

drop trigger if exists trg_lesson_progress_updated_at on public.lesson_progress;
create trigger trg_lesson_progress_updated_at
  before update on public.lesson_progress
  for each row execute function public.set_updated_at();

drop trigger if exists trg_lesson_questions_updated_at on public.lesson_questions;
create trigger trg_lesson_questions_updated_at
  before update on public.lesson_questions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_lesson_quizzes_updated_at on public.lesson_quizzes;
create trigger trg_lesson_quizzes_updated_at
  before update on public.lesson_quizzes
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3. SEED DATA (4 Core Subjects + Initial Holiday Period)
-- ============================================================================

insert into public.subjects (name, slug, description)
values
  (
    'Mathematics',
    'mathematics',
    'Principal Pure & Applied Mathematics aligned with the UNEB A-Level (S.5–S.6) syllabus: calculus, vectors, mechanics, probability, and algebraic proofs.'
  ),
  (
    'Biology',
    'biology',
    'A-Level cellular physiology, genetics, ecology, and practical specimen analysis tailored for Ugandan UNEB S.5–S.6 holiday revision.'
  ),
  (
    'Chemistry',
    'chemistry',
    'A-Level stoichiometry, organic synthesis, physical equilibria, and volumetric titration mastery with worked UNEB S.5–S.6 past paper drills.'
  ),
  (
    'Physics',
    'physics',
    'A-Level mechanics, current electricity, waves, optics, and modern physics taught through structured UNEB derivations and lab simulations.'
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
