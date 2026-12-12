-- Music submissions, release records and public submission tracking.

-- Every artist submission gets a tracking reference the submitter can use to see its status.
alter table editorial.submissions add column if not exists ref text;
alter table editorial.submissions add column if not exists public_note text check (public_note is null or length(public_note) <= 500);
update editorial.submissions set ref = 'TAW-' || upper(substr(md5(id::text || clock_timestamp()::text), 1, 10)) where ref is null;
create unique index if not exists submissions_ref_uq on editorial.submissions (ref);

-- Songs, EPs and albums sent in by the public. A research queue, never published directly.
create table if not exists editorial.music_submissions (
  id            uuid primary key default gen_random_uuid(),
  ref           text not null unique check (ref ~ '^TAW-[A-Z0-9]{10}$'),
  artist_name   text not null check (length(artist_name) between 1 and 120),
  title         text not null check (length(title) between 1 and 200),
  kind          text not null check (kind in ('single', 'ep', 'album', 'mixtape')),
  release_year  int check (release_year is null or release_year between 1970 and 2100),
  source_urls   text[] not null check (cardinality(source_urls) between 1 and 5),
  contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status        text not null default 'pending' check (status in ('pending', 'in_research', 'accepted', 'rejected', 'duplicate')),
  reviewer_note text,
  public_note   text check (public_note is null or length(public_note) <= 500),
  ip_hash       text not null,
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz
);
create index if not exists music_submissions_status_idx on editorial.music_submissions (status, created_at desc);
create index if not exists music_submissions_ip_idx on editorial.music_submissions (ip_hash, created_at desc);

-- Release records in the archive. Same rule as artists: "verified" needs two different outlets.
create table if not exists data.releases (
  id              uuid primary key default gen_random_uuid(),
  artist_id       text not null references data.artists (id),
  title           text not null check (length(title) between 1 and 200),
  kind            text not null check (kind in ('single', 'ep', 'album', 'mixtape')),
  release_year    int check (release_year is null or release_year between 1970 and 2100),
  status          text not null default 'draft' check (status in ('draft', 'verified')),
  source_urls     text[] not null default '{}',
  outlets         text[] not null default '{}',
  from_submission uuid references editorial.music_submissions (id),
  verified_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint release_verified_needs_two_outlets check (status <> 'verified' or cardinality(outlets) >= 2)
);
create unique index if not exists releases_unique on data.releases (artist_id, lower(title), coalesce(release_year, 0));
create index if not exists releases_artist_idx on data.releases (artist_id);
