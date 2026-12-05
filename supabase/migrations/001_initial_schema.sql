-- Learnwise — AI Learning Companion
-- Initial PostgreSQL Schema, Indexes, Triggers, and Row Level Security (RLS)
-- Compatible with Supabase PostgreSQL 15+

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Helper Trigger Function for updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Profiles & Preferences
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  learning_level text not null default 'beginner'
    check (learning_level in ('beginner', 'intermediate', 'advanced')),
  preferred_language text not null default 'python'
    check (preferred_language in ('c', 'cpp', 'java', 'python', 'javascript')),
  preferred_explanation_style text not null default 'step_by_step'
    check (preferred_explanation_style in ('simple', 'step_by_step', 'analogy', 'code_example', 'visual', 'practice_first')),
  learning_goal text not null default 'Build strong problem-solving skills',
  diagnostic_score integer,
  diagnostic_recommended_level text
    check (diagnostic_recommended_level in ('beginner', 'intermediate', 'advanced')),
  diagnostic_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.learning_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  daily_goal_minutes integer not null default 20
    check (daily_goal_minutes between 5 and 240),
  preferred_learning_style text not null default 'step_by_step'
    check (preferred_learning_style in ('simple', 'step_by_step', 'analogy', 'code_example', 'visual', 'practice_first')),
  reminder_preference text not null default 'none'
    check (reminder_preference in ('none', 'daily', 'weekdays')),
  updated_at timestamptz not null default now()
);

create trigger trg_learning_preferences_updated_at
  before update on public.learning_preferences
  for each row execute function public.set_updated_at();

-- Auto-create profile & preferences when a user signs up via Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  initial_name text;
begin
  initial_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(coalesce(new.email, 'Learner'), '@', 1)
  );

  insert into public.profiles (id, display_name)
  values (new.id, initial_name)
  on conflict (id) do nothing;

  insert into public.learning_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Curriculum Structure: Subjects, Courses, Lessons, Exercises
-- ---------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null,
  icon text not null default 'book',
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  slug text not null unique,
  description text not null,
  difficulty_level text not null default 'beginner'
    check (difficulty_level in ('beginner', 'intermediate', 'advanced', 'all')),
  availability_status text not null default 'available'
    check (availability_status in ('available', 'coming_soon')),
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_courses_subject_id on public.courses(subject_id);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  slug text not null unique,
  summary text not null default '',
  content text not null,
  content_by_level jsonb not null default '{}'::jsonb,
  difficulty_level text not null default 'beginner'
    check (difficulty_level in ('beginner', 'intermediate', 'advanced')),
  sequence_number integer not null default 1,
  estimated_minutes integer not null default 15,
  topic_slug text not null,
  prerequisite_topic_slug text,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  unique (course_id, sequence_number)
);

create index if not exists idx_lessons_course_id on public.lessons(course_id);
create index if not exists idx_lessons_topic_slug on public.lessons(topic_slug);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  question text not null,
  exercise_type text not null
    check (exercise_type in ('interactive_trace', 'concept_check', 'code_reasoning', 'debugging', 'complexity_analysis')),
  difficulty_level text not null
    check (difficulty_level in ('beginner', 'intermediate', 'advanced')),
  starter_data jsonb not null default '{}'::jsonb,
  is_demo_available boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_exercises_lesson_id on public.exercises(lesson_id);

-- Private evaluation table: stores expected answers, grading rubrics, and full solutions.
-- No public or authenticated SELECT policies are granted so client queries can never read answers.
-- Only server-side service_role access reads this table.
create table if not exists public.exercise_solutions (
  exercise_id uuid primary key references public.exercises(id) on delete cascade,
  expected_answer text not null,
  evaluation_config jsonb not null default '{}'::jsonb,
  hint_templates jsonb not null default '[]'::jsonb,
  solution_explanation text not null,
  updated_at timestamptz not null default now()
);

create trigger trg_exercise_solutions_updated_at
  before update on public.exercise_solutions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Learner Activity: Enrollments, Sessions, Responses, Hints, Mastery
-- ---------------------------------------------------------------------------
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'completed')),
  enrolled_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, course_id)
);

create index if not exists idx_enrollments_user_id on public.enrollments(user_id);
create index if not exists idx_enrollments_course_id on public.enrollments(course_id);

create table if not exists public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  session_mode text not null default 'standard' check (session_mode in ('demo', 'standard')),
  max_turns integer not null default 10 check (max_turns > 0),
  max_hints integer not null default 5 check (max_hints >= 0),
  learning_level_snapshot text not null default 'beginner',
  explanation_style_snapshot text not null default 'step_by_step',
  preferred_language_snapshot text not null default 'python',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  last_activity_at timestamptz not null default now(),
  turn_count integer not null default 0 check (turn_count >= 0),
  hints_used integer not null default 0 check (hints_used >= 0),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  summary jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_learning_sessions_user_id on public.learning_sessions(user_id);
create index if not exists idx_learning_sessions_lesson_id on public.learning_sessions(lesson_id);
create index if not exists idx_learning_sessions_user_status on public.learning_sessions(user_id, status);

create table if not exists public.learner_responses (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.learning_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid references public.exercises(id) on delete set null,
  response_text text not null,
  is_correct boolean,
  verification_source text not null default 'ai_guided'
    check (verification_source in ('deterministic', 'ai_guided', 'self_check')),
  feedback jsonb not null default '{}'::jsonb,
  misconception_tags text[] not null default '{}'::text[],
  attempt_number integer not null check (attempt_number > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_learner_responses_session_id on public.learner_responses(session_id);
create index if not exists idx_learner_responses_user_id on public.learner_responses(user_id);

create table if not exists public.session_hints (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.learning_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hint_number integer not null check (hint_number > 0),
  hint_text text not null,
  created_at timestamptz not null default now(),
  unique (session_id, hint_number)
);

create index if not exists idx_session_hints_session_id on public.session_hints(session_id);
create index if not exists idx_session_hints_user_id on public.session_hints(user_id);

create table if not exists public.topic_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic_slug text not null,
  topic_name text not null,
  subject_id uuid references public.subjects(id) on delete set null,
  mastery_score integer not null default 0 check (mastery_score between 0 and 100),
  mastery_status text not null default 'Not started'
    check (mastery_status in ('Not started', 'In progress', 'Developing', 'Mastered')),
  attempts_count integer not null default 0 check (attempts_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  hints_used_count integer not null default 0 check (hints_used_count >= 0),
  recent_misconceptions text[] not null default '{}'::text[],
  last_practiced_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, topic_slug)
);

create index if not exists idx_topic_mastery_user_id on public.topic_mastery(user_id);

create trigger trg_topic_mastery_updated_at
  before update on public.topic_mastery
  for each row execute function public.set_updated_at();

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null,
  criteria jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  earned_at timestamptz not null default now(),
  unique (user_id, achievement_id)
);

create index if not exists idx_user_achievements_user_id on public.user_achievements(user_id);

-- ---------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.learning_preferences enable row level security;
alter table public.subjects enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_solutions enable row level security;
alter table public.enrollments enable row level security;
alter table public.learning_sessions enable row level security;
alter table public.learner_responses enable row level security;
alter table public.session_hints enable row level security;
alter table public.topic_mastery enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;

-- Profiles: users can read, insert, and update only their own profile
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Learning preferences: users own their preferences
create policy "preferences_select_own"
  on public.learning_preferences for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "preferences_insert_own"
  on public.learning_preferences for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "preferences_update_own"
  on public.learning_preferences for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Public curriculum: published subjects, courses, lessons, and exercises are readable by anon & authenticated
create policy "subjects_select_published"
  on public.subjects for select
  to anon, authenticated
  using (is_published = true);

create policy "courses_select_published"
  on public.courses for select
  to anon, authenticated
  using (is_published = true);

create policy "lessons_select_published"
  on public.lessons for select
  to anon, authenticated
  using (
    is_published = true
    and exists (
      select 1 from public.courses c
      where c.id = course_id and c.is_published = true
    )
  );

create policy "exercises_select_published"
  on public.exercises for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = lesson_id and l.is_published = true and c.is_published = true
    )
  );

-- exercise_solutions: NO policies for anon or authenticated.
-- Only service_role (bypasses RLS on backend server) can query exercise_solutions.

-- Enrollments: users can read and manage only their own enrollments
create policy "enrollments_select_own"
  on public.enrollments for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "enrollments_insert_own"
  on public.enrollments for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "enrollments_update_own"
  on public.enrollments for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Learning sessions: users can read, create, and update only their own sessions
create policy "sessions_select_own"
  on public.learning_sessions for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "sessions_insert_own"
  on public.learning_sessions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "sessions_update_own"
  on public.learning_sessions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Learner responses: users can read and insert only their own responses inside their own session
create policy "responses_select_own"
  on public.learner_responses for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "responses_insert_own"
  on public.learner_responses for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.learning_sessions s
      where s.id = session_id and s.user_id = (select auth.uid())
    )
  );

-- Session hints: users can read and insert only their own hints
create policy "hints_select_own"
  on public.session_hints for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "hints_insert_own"
  on public.session_hints for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.learning_sessions s
      where s.id = session_id and s.user_id = (select auth.uid())
    )
  );

-- Topic mastery: users can read, insert, and update only their own mastery records
create policy "topic_mastery_select_own"
  on public.topic_mastery for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "topic_mastery_insert_own"
  on public.topic_mastery for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "topic_mastery_update_own"
  on public.topic_mastery for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Achievements: catalog is readable by authenticated users; earned records are per-user
create policy "achievements_select_all"
  on public.achievements for select
  to anon, authenticated
  using (true);

create policy "user_achievements_select_own"
  on public.user_achievements for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "user_achievements_insert_own"
  on public.user_achievements for insert
  to authenticated
  with check ((select auth.uid()) = user_id);
