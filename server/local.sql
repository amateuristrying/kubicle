create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
 id uuid primary key default gen_random_uuid(), email text unique not null,
 password_hash text not null, recovery_hash text,
 created_at timestamptz default now()
);
create table auth.sessions (
 digest text primary key, user_id uuid not null references auth.users on delete cascade,
 expires timestamptz not null default now() + interval '14 days'
);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
 select nullif(current_setting('request.jwt.claims',true),'')::jsonb
$$;
create table public.local_migrations (name text primary key);
