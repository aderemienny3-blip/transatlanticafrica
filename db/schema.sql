-- Transatlantic Africa: database design for the three businesses under one roof.
-- Target: PostgreSQL 15+ (works on Supabase, Neon, RDS).
--
--   editorial : the magazine and archive writing. Public-facing, independent.
--   data      : artists, sources, signals and the published charts.
--   finance   : consents, income evidence, advances. Private and firewalled.
--
-- Three protections are enforced by the database itself, not by good intentions:
--   1. Published charts can never be edited or deleted (nobody can rewrite history).
--   2. Editorial roles cannot see the finance schema at all (the firewall).
--   3. An advance cannot move past "simulation" without a licence reference and live written consent.

create schema if not exists editorial;
create schema if not exists data;
create schema if not exists finance;

-- ---------------------------------------------------------------------------------------------
-- data
-- ---------------------------------------------------------------------------------------------
create table if not exists data.artists (
  id            text primary key,
  name          text not null,
  country       text,
  city          text,
  status        text not null default 'draft' check (status in ('verified', 'draft')),
  last_checked  date,
  created_at    timestamptz not null default now()
);

create table if not exists data.sources (
  id            bigserial primary key,
  artist_id     text not null references data.artists (id) on delete cascade,
  title         text not null,
  url           text not null check (url ~* '^https?://'),
  outlet        text not null,
  kind          text not null default 'evidence' check (kind in ('evidence', 'reference', 'streaming')),
  last_checked  date,
  unique (artist_id, url)
);

create table if not exists data.signals (
  id                bigserial primary key,
  artist_id         text not null references data.artists (id) on delete cascade,
  platform          text not null,
  metric            text not null check (metric in ('plays', 'shows', 'press_mentions')),
  period            char(7) not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  value             numeric not null check (value >= 0),
  collection_method text not null check (collection_method in ('official_export', 'api', 'manual', 'synthetic')),
  evidence          text,
  collected_at      date,
  unique (artist_id, platform, metric, period)
);

create table if not exists data.chart_runs (
  id                   bigserial primary key,
  period               char(7) not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  methodology_version  text not null,
  synthetic            boolean not null default false check (synthetic = false), -- demo charts are never stored
  published_at         timestamptz not null default now(),
  unique (period, methodology_version)
);

create table if not exists data.chart_entries (
  run_id      bigint not null references data.chart_runs (id),
  artist_id   text   not null references data.artists (id),
  rank        int    not null check (rank > 0),
  score       numeric not null,
  confidence  numeric not null check (confidence between 0 and 1),
  components  jsonb  not null,
  flags       text[] not null default '{}',
  primary key (run_id, artist_id),
  unique (run_id, rank)
);

-- Published charts and the audit log are permanent (insert only).
create or replace function data.forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'Records in % are permanent: % is not allowed. (Charts: publish a correction as a new methodology version.)', tg_table_name, tg_op;
end $$;

drop trigger if exists chart_runs_immutable on data.chart_runs;
create trigger chart_runs_immutable before update or delete on data.chart_runs
  for each row execute function data.forbid_change();
drop trigger if exists chart_entries_immutable on data.chart_entries;
create trigger chart_entries_immutable before update or delete on data.chart_entries
  for each row execute function data.forbid_change();

-- ---------------------------------------------------------------------------------------------
-- finance (private)
-- ---------------------------------------------------------------------------------------------
create table if not exists finance.consents (
  id            bigserial primary key,
  artist_id     text not null,           -- deliberately no foreign key into data: the firewall runs one way
  scope         text not null check (scope in ('data_sharing', 'income_verification', 'financing_offer')),
  jurisdiction  text not null,
  evidence_ref  text not null,           -- where the signed consent is stored
  granted_at    timestamptz not null,
  revoked_at    timestamptz,
  check (revoked_at is null or revoked_at > granted_at)
);

create or replace function finance.has_consent(p_artist text, p_scope text) returns boolean
language sql stable as $$
  select exists (
    select 1 from finance.consents c
    where c.artist_id = p_artist and c.scope = p_scope
      and c.granted_at <= now() and (c.revoked_at is null or c.revoked_at > now())
  )
$$;

create table if not exists finance.income_events (
  id                 bigserial primary key,
  artist_id          text not null,
  month              date not null check (month = date_trunc('month', month)::date),
  category           text not null check (category in ('streaming', 'shows', 'brands', 'publishing', 'other')),
  amount_usd         numeric not null check (amount_usd >= 0),
  original_currency  text,
  original_amount    numeric,
  evidence_ref       text not null,
  verified           boolean not null default false
);

create table if not exists finance.advances (
  id               bigserial primary key,
  artist_id        text not null,
  status           text not null default 'simulation'
                   check (status in ('simulation', 'proposed', 'offered', 'accepted', 'active', 'recouped', 'written_off', 'cancelled')),
  advance_usd      numeric not null check (advance_usd > 0),
  recoup_multiple  numeric not null check (recoup_multiple between 1 and 3),
  recoup_share     numeric not null check (recoup_share > 0 and recoup_share <= 0.8),
  term_months      int not null check (term_months between 3 and 60),
  jurisdiction     text not null,
  licence_ref      text,
  terms_version    text,
  created_at       timestamptz not null default now(),
  -- A real advance needs a licence reference and the terms the artist was shown.
  check (status = 'simulation' or (licence_ref is not null and terms_version is not null))
);

create or replace function finance.require_consent() returns trigger language plpgsql as $$
begin
  if new.status not in ('simulation', 'cancelled') and not finance.has_consent(new.artist_id, 'financing_offer') then
    raise exception 'No live written consent (financing_offer) on file for artist %, so an advance cannot be %.', new.artist_id, new.status;
  end if;
  return new;
end $$;

drop trigger if exists advances_consent_gate on finance.advances;
create trigger advances_consent_gate before insert or update on finance.advances
  for each row execute function finance.require_consent();

create table if not exists finance.audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  actor       text not null default current_user,
  action      text not null,
  detail      jsonb not null default '{}'
);

drop trigger if exists audit_log_append_only on finance.audit_log;
create trigger audit_log_append_only before update or delete on finance.audit_log
  for each row execute function data.forbid_change();

-- ---------------------------------------------------------------------------------------------
-- roles: the firewall
-- ---------------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'editorial_rw') then create role editorial_rw nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'data_rw')      then create role data_rw nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'finance_rw')   then create role finance_rw nologin; end if;
end $$;

-- Start from nothing.
revoke all on schema editorial, data, finance from public;
revoke all on all tables in schema editorial, data, finance from public;

-- Editorial: its own schema plus read-only access to data. Nothing in finance, ever.
grant usage on schema editorial, data to editorial_rw;
grant all on all tables in schema editorial to editorial_rw;
grant select on all tables in schema data to editorial_rw;

-- Data team: maintain artists, sources and signals; publish charts (insert only).
grant usage on schema data to data_rw;
grant select on all tables in schema data to data_rw;
grant insert, update, delete on data.artists, data.sources, data.signals to data_rw;
grant insert on data.chart_runs, data.chart_entries to data_rw;
grant usage on all sequences in schema data to data_rw;

-- Finance: reads data (to underwrite), can never change a chart.
grant usage on schema data, finance to finance_rw;
grant select on all tables in schema data to finance_rw;
grant all on all tables in schema finance to finance_rw;
grant usage on all sequences in schema finance to finance_rw;
revoke update, delete on finance.audit_log from finance_rw;

-- Row level security is the next layer when real data arrives: enable it on every finance table and
-- write policies per jurisdiction, so staff only see the artists they are cleared for.
