-- ============================================================
-- RIDGELINE POOLS — CLIENT PORTAL · FULL SUPABASE SETUP
-- ------------------------------------------------------------
-- Safe to run top-to-bottom on a fresh project, and safe to
-- re-run (everything is idempotent: "if not exists" / "drop
-- policy if exists" / "create or replace").
--
-- After running this, make yourself an admin with the snippet
-- at the very bottom (swap in your email).
-- ============================================================


-- ============================================================
-- 1. PROJECTS — one row per client's pool project
-- ============================================================
create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references auth.users(id) not null,
  project_name text,
  status text,
  phase text,
  est_completion text,
  project_manager text,
  timeline jsonb default '[]',
  notes jsonb default '[]',
  photos jsonb default '[]',
  updated_at timestamptz default now()
);
alter table projects enable row level security;

drop policy if exists "Clients see only their own project" on projects;
create policy "Clients see only their own project"
  on projects for select using ( auth.uid() = client_id );


-- ============================================================
-- 2. ADMINS + is_admin() helper
-- ============================================================
create table if not exists admins (
  user_id uuid primary key references auth.users(id)
);
alter table admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$ select exists (select 1 from admins where user_id = auth.uid()) $$;

-- Admins can read & edit ALL projects
drop policy if exists "Admins read all projects"   on projects;
drop policy if exists "Admins insert projects"      on projects;
drop policy if exists "Admins update projects"      on projects;
drop policy if exists "Admins delete projects"      on projects;
create policy "Admins read all projects"   on projects for select using ( public.is_admin() );
create policy "Admins insert projects"      on projects for insert with check ( public.is_admin() );
create policy "Admins update projects"      on projects for update using ( public.is_admin() );
create policy "Admins delete projects"      on projects for delete using ( public.is_admin() );


-- ============================================================
-- 3. PROFILES — readable client list for the admin panel
-- ============================================================
create table if not exists profiles (
  id uuid primary key references auth.users(id),
  email text,
  first_name text,
  last_name text,
  created_at timestamptz default now()
);
alter table profiles enable row level security;

drop policy if exists "Users read their own profile" on profiles;
drop policy if exists "Admins read all profiles"      on profiles;
create policy "Users read their own profile" on profiles for select using ( auth.uid() = id );
create policy "Admins read all profiles"      on profiles for select using ( public.is_admin() );

-- Auto-create a profile whenever someone signs up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, first_name, last_name)
  values (new.id, new.email,
          new.raw_user_meta_data->>'first_name',
          new.raw_user_meta_data->>'last_name');
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for anyone who signed up before the trigger existed
insert into public.profiles (id, email, first_name, last_name)
select id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
from auth.users
on conflict (id) do nothing;


-- ============================================================
-- 4. PROJECT PHOTOS — public bucket (shown on the dashboard)
-- ============================================================
insert into storage.buckets (id, name, public)
values ('project-photos', 'project-photos', true)
on conflict (id) do nothing;

drop policy if exists "Admins upload project photos" on storage.objects;
create policy "Admins upload project photos"
  on storage.objects for insert to authenticated
  with check ( bucket_id = 'project-photos' and public.is_admin() );

drop policy if exists "Admins delete project photos" on storage.objects;
create policy "Admins delete project photos"
  on storage.objects for delete to authenticated
  using ( bucket_id = 'project-photos' and public.is_admin() );


-- ============================================================
-- 5. DOCUMENTS & RESOURCES
-- Files (welcome package, contracts) + educational links.
-- client_id = null  =>  shared with ALL clients.
-- ============================================================
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references auth.users(id),   -- null => shared with everyone
  title text not null,
  category text default 'Document',
  kind text default 'file',                   -- 'file' or 'link'
  file_path text,                             -- storage path (kind = 'file')
  file_name text,
  url text,                                   -- external URL (kind = 'link')
  created_at timestamptz default now()
);
alter table documents enable row level security;

drop policy if exists "Clients read own + shared documents" on documents;
create policy "Clients read own + shared documents"
  on documents for select
  using ( public.is_admin() or client_id = auth.uid() or client_id is null );

drop policy if exists "Admins insert documents" on documents;
drop policy if exists "Admins update documents" on documents;
drop policy if exists "Admins delete documents" on documents;
create policy "Admins insert documents" on documents for insert with check ( public.is_admin() );
create policy "Admins update documents" on documents for update using ( public.is_admin() );
create policy "Admins delete documents" on documents for delete using ( public.is_admin() );

-- Private bucket for document files (contracts shouldn't be public)
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- Files live under <client_id>/...  or  global/...
-- (the first folder segment controls who may read the file)
drop policy if exists "Read own or shared documents" on storage.objects;
create policy "Read own or shared documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documents' and (
      public.is_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or (storage.foldername(name))[1] = 'global'
    )
  );

drop policy if exists "Admins upload documents" on storage.objects;
create policy "Admins upload documents"
  on storage.objects for insert to authenticated
  with check ( bucket_id = 'documents' and public.is_admin() );

drop policy if exists "Admins delete document files" on storage.objects;
create policy "Admins delete document files"
  on storage.objects for delete to authenticated
  using ( bucket_id = 'documents' and public.is_admin() );


-- ============================================================
-- 6. MAKE YOURSELF AN ADMIN  (swap in your email, run separately)
-- ============================================================
-- insert into admins (user_id)
-- select id from auth.users where email = 'PASTE_YOUR_EMAIL_HERE'
-- on conflict (user_id) do nothing;
