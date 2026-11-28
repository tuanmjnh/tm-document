-- ============================================================
-- TM Document — Supabase Postgres & Storage Schema
-- Run this SQL in Supabase Dashboard > SQL Editor
-- ============================================================

-- 1. Documents (DocModel JSON + version)
create table if not exists public.tm_documents (
  id text primary key,
  workspace_id text not null default 'default',
  title text not null,
  profile_id text not null,
  model jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create index if not exists idx_tm_documents_workspace
  on public.tm_documents (workspace_id, updated_at desc);

-- 2. Custom Style Profiles
create table if not exists public.tm_style_profiles (
  id text primary key,
  workspace_id text not null default 'default',
  name text not null,
  short_name text not null,
  is_system boolean not null default false,
  verified boolean not null default false,
  version integer not null default 1,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. AI Providers & Model Configurations (API keys remain client session-only or server env)
create table if not exists public.tm_ai_providers (
  id text primary key,
  workspace_id text not null default 'default',
  definition_key text not null,
  name text not null,
  adapter_type text not null,
  base_url text not null,
  mode text not null default 'server',
  is_active boolean not null default true,
  is_default boolean not null default false,
  models jsonb not null default '[]'::jsonb,
  selected_model text not null default '',
  capabilities jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 4. Storage Providers (IndexedDB, Supabase Storage, R2, S3, Google Drive, Cloudinary)
create table if not exists public.tm_storage_providers (
  id text primary key,
  workspace_id text not null default 'default',
  driver text not null,
  name text not null,
  bucket text not null,
  endpoint text not null default '',
  region text not null default 'auto',
  public_url text,
  max_quota_mb integer not null default 512,
  is_active boolean not null default true,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 5. Library File Metadata (binary blobs stored in Supabase Storage bucket)
create table if not exists public.tm_library_files (
  id text primary key,
  workspace_id text not null default 'default',
  root text not null,
  folder text not null,
  name text not null,
  mime text not null,
  size bigint not null default 0,
  format text not null,
  storage_path text,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Storage Bucket for TM Document files
insert into storage.buckets (id, name, public)
values ('tm-documents', 'tm-documents', false)
on conflict (id) do nothing;

-- 7. Grants for PostgREST / Supabase Service Role API access
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.tm_documents,
  public.tm_style_profiles,
  public.tm_ai_providers,
  public.tm_storage_providers,
  public.tm_library_files
to service_role;
