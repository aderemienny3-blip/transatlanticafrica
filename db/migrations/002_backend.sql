-- Backend tables: public submissions, import history, admin audit trail, full chart snapshots.

-- Submissions from the public form. Nothing here is published; it is a research queue.
create table if not exists editorial.submissions (
  id            uuid primary key default gen_random_uuid(),
  artist_name   text not null check (length(artist_name) between 1 and 120),
  city          text not null check (length(city) between 1 and 80),
  country       text not null check (length(country) between 1 and 80),
  why           text not null check (length(why) between 10 and 2000),
  source_urls   text[] not null check (cardinality(source_urls) between 1 and 5),
  contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status        text not null default 'pending' check (status in ('pending', 'in_research', 'rejected', 'duplicate')),
  reviewer_note text,
  ip_hash       text not null,
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz
);
create index if not exists submissions_status_idx on editorial.submissions (status, created_at desc);
create index if not exists submissions_ip_idx on editorial.submissions (ip_hash, created_at desc);

-- Every signal import is recorded, so every number in a chart can be traced to a file and a time.
create table if not exists data.signal_imports (
  id          bigserial primary key,
  period_min  char(7),
  period_max  char(7),
  filename    text,
  row_count   int not null,
  sha256      text not null,
  created_at  timestamptz not null default now()
);
alter table data.signals add column if not exists import_id bigint references data.signal_imports (id);

-- Full chart as published (the exact JSON the public page shows). Permanent like the rest of the run.
alter table data.chart_runs add column if not exists snapshot jsonb;

-- Append-only admin audit trail.
create table if not exists data.admin_log (
  id         bigserial primary key,
  action     text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);
drop trigger if exists admin_log_append_only on data.admin_log;
create trigger admin_log_append_only before update or delete on data.admin_log
  for each row execute function data.forbid_change();
