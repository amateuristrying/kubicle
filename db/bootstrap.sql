-- A fresh, dedicated PostgreSQL database only. Run as the migration owner.
create role anon nologin;
create role authenticated nologin;
create role cubikal_runtime login noinherit nobypassrls connection limit 8;
create role cubikal_identity login noinherit nobypassrls connection limit 6;
create role cubikal_worker login noinherit nobypassrls connection limit 3;
create role cubikal_backup login inherit connection limit 2;
grant pg_read_all_data to cubikal_backup;
alter role cubikal_backup bypassrls;
revoke create on schema public from public;
create schema auth;
create table public.ba_user (
 id uuid primary key default gen_random_uuid(), name text not null, email text not null unique, "emailVerified" boolean not null default false,
 image text, "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create unique index ba_email_normalized on public.ba_user(lower(email));
create table public.ba_session (
 id uuid primary key default gen_random_uuid(), token text not null unique, "expiresAt" timestamptz not null,
 "userId" uuid not null references public.ba_user on delete cascade, "ipAddress" text, "userAgent" text,
 "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create index ba_user_sessions on public.ba_session("userId");
create index ba_session_expiry on public.ba_session("expiresAt");
create table public.ba_account (
 id uuid primary key default gen_random_uuid(), "userId" uuid not null references public.ba_user on delete cascade,
 "accountId" text not null, "providerId" text not null, password text,
 "accessToken" text, "refreshToken" text, "idToken" text, scope text,
 "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz,
 "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now(),
 unique("providerId","accountId")
);
create index ba_user_accounts on public.ba_account("userId");
create table public.ba_verification (
 id uuid primary key default gen_random_uuid(), identifier text not null, value text not null, "expiresAt" timestamptz not null,
 "createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()
);
create index ba_challenge on public.ba_verification(identifier);
create table public.ba_limit (key text primary key, hits int not null, until_at timestamptz not null);
grant select,insert,update,delete on public.ba_user,public.ba_account,public.ba_session,public.ba_verification,public.ba_limit to cubikal_identity;
-- Keep the original UUID and FK chain. No password or session copies.
create table auth.users (id uuid primary key references public.ba_user(id) on delete cascade);
create function auth.link_user() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into auth.users values(new.id); return new; end $$;
revoke execute on function auth.link_user() from public;
create trigger link_user after insert on public.ba_user for each row execute function auth.link_user();
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
 select nullif(current_setting('request.jwt.claims',true),'')::jsonb
$$;
create function auth.clear_challenges() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.ba_verification where identifier in ('email-verification-otp-'||old.email,'forget-password-otp-'||old.email);
 return old;
end $$;
create trigger clear_codes after delete on public.ba_user for each row execute function auth.clear_challenges();
