-- Platform: magazine, corrections, takedowns, artist claims and consents, video and live (rights-gated), licensed API.
create schema if not exists media;

-- ---------------------------------------------------------------------------------------------
-- consents (artist permission for specific uses of their data or media)
-- ---------------------------------------------------------------------------------------------
create table if not exists data.data_consents (
  id          bigserial primary key,
  artist_id   text not null references data.artists (id),
  scope       text not null check (scope in ('chart-signals', 'video-hosting', 'live-feed', 'data-licensing')),
  granted_by  text not null check (length(granted_by) >= 2),
  granted_on  date not null,
  evidence    text not null check (length(evidence) >= 5),
  expires_on  date check (expires_on is null or expires_on > granted_on),
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists data_consents_lookup on data.data_consents (artist_id, scope);

create or replace function data.has_active_consent(p_artist text, p_scope text) returns boolean
language sql stable as $$
  select exists (
    select 1 from data.data_consents c
    where c.artist_id = p_artist and c.scope = p_scope and c.revoked_at is null
      and (c.expires_on is null or c.expires_on >= current_date)
  )
$$;

create table if not exists data.artist_claims (
  id             uuid primary key default gen_random_uuid(),
  artist_id      text not null references data.artists (id),
  claimant_name  text not null check (length(claimant_name) between 2 and 120),
  email          text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role           text not null check (role in ('artist', 'manager', 'label', 'publicist')),
  evidence_url   text not null check (evidence_url ~* '^https?://'),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_note  text,
  ip_hash        text not null,
  created_at     timestamptz not null default now(),
  reviewed_at    timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- magazine
-- ---------------------------------------------------------------------------------------------
create table if not exists editorial.articles (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title         text not null check (length(title) between 3 and 200),
  dek           text,
  body_md       text not null default '',
  author        text not null check (length(author) >= 2),
  kind          text not null default 'feature' check (kind in ('feature', 'news', 'interview', 'essay', 'chart-note')),
  status        text not null default 'draft' check (status in ('draft', 'in_review', 'published', 'retracted')),
  source_urls   text[] not null default '{}',
  artist_ids    text[] not null default '{}',
  reviewed_by   text,
  substack_url  text check (substack_url is null or substack_url ~* '^https?://'),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- the rules, enforced by the database
  constraint published_needs_sources check (status <> 'published' or cardinality(source_urls) >= 1),
  constraint published_needs_reviewer check (status <> 'published' or (reviewed_by is not null and published_at is not null)),
  constraint reviewer_is_not_author check (reviewed_by is null or lower(reviewed_by) <> lower(author))
);
create index if not exists articles_published_idx on editorial.articles (published_at desc) where status = 'published';

-- Public corrections log: permanent.
create table if not exists editorial.corrections (
  id              bigserial primary key,
  target_type     text not null check (target_type in ('article', 'artist', 'chart', 'other')),
  target_ref      text not null,
  what_was_wrong  text not null check (length(what_was_wrong) >= 5),
  correction      text not null check (length(correction) >= 5),
  created_at      timestamptz not null default now()
);
drop trigger if exists corrections_append_only on editorial.corrections;
create trigger corrections_append_only before update or delete on editorial.corrections
  for each row execute function data.forbid_change();

-- Takedown and complaint requests from the people we write about.
create table if not exists editorial.takedown_requests (
  id              uuid primary key default gen_random_uuid(),
  requester_name  text not null check (length(requester_name) between 2 and 120),
  email           text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  target          text not null check (length(target) between 3 and 500),
  reason          text not null check (length(reason) between 10 and 3000),
  status          text not null default 'open' check (status in ('open', 'accepted', 'declined', 'resolved')),
  resolution_note text,
  ip_hash         text not null,
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);

-- ---------------------------------------------------------------------------------------------
-- video and live: nothing can be public without cleared rights AND active artist consent
-- ---------------------------------------------------------------------------------------------
create table if not exists media.videos (
  id            uuid primary key default gen_random_uuid(),
  artist_id     text not null references data.artists (id),
  title         text not null check (length(title) between 2 and 200),
  provider      text not null check (provider in ('youtube', 'vimeo', 'mux')),
  provider_ref  text not null check (provider_ref ~ '^[A-Za-z0-9_-]{3,100}$'),
  rights_status text not null default 'pending' check (rights_status in ('pending', 'cleared', 'rejected')),
  status        text not null default 'draft' check (status in ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz not null default now(),
  unique (provider, provider_ref)
);

create table if not exists media.live_events (
  id            uuid primary key default gen_random_uuid(),
  artist_id     text not null references data.artists (id),
  title         text not null check (length(title) between 2 and 200),
  provider      text not null check (provider in ('youtube', 'vimeo', 'mux')),
  provider_ref  text not null check (provider_ref ~ '^[A-Za-z0-9_-]{3,100}$'),
  starts_at     timestamptz not null,
  state         text not null default 'scheduled' check (state in ('scheduled', 'live', 'ended', 'cancelled')),
  rights_status text not null default 'pending' check (rights_status in ('pending', 'cleared', 'rejected')),
  published     boolean not null default false,
  created_at    timestamptz not null default now()
);

create or replace function media.require_clearance() returns trigger language plpgsql as $$
declare scope text; is_public boolean;
begin
  if tg_table_name = 'videos' then scope := 'video-hosting'; is_public := new.status = 'published';
  else scope := 'live-feed'; is_public := new.published;
  end if;
  if is_public then
    if new.rights_status <> 'cleared' then raise exception 'Cannot publish: rights are not cleared (%).', new.rights_status; end if;
    if not data.has_active_consent(new.artist_id, scope) then raise exception 'Cannot publish: no active % consent from this artist.', scope; end if;
  end if;
  return new;
end $$;
drop trigger if exists videos_clearance on media.videos;
create trigger videos_clearance before insert or update on media.videos for each row execute function media.require_clearance();
drop trigger if exists live_clearance on media.live_events;
create trigger live_clearance before insert or update on media.live_events for each row execute function media.require_clearance();

-- Revoking consent pulls the artist's media offline immediately.
create or replace function data.on_consent_revoked() returns trigger language plpgsql as $$
begin
  if old.revoked_at is null and new.revoked_at is not null then
    if new.scope = 'video-hosting' then update media.videos set status = 'draft', published_at = null where artist_id = new.artist_id and status = 'published'; end if;
    if new.scope = 'live-feed' then update media.live_events set published = false where artist_id = new.artist_id and published; end if;
  end if;
  return new;
end $$;
drop trigger if exists consent_revoked on data.data_consents;
create trigger consent_revoked after update on data.data_consents for each row execute function data.on_consent_revoked();

-- ---------------------------------------------------------------------------------------------
-- data business: licensed API clients and usage
-- ---------------------------------------------------------------------------------------------
create table if not exists data.api_clients (
  id            bigserial primary key,
  name          text not null check (length(name) >= 2),
  contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  licence_ref   text not null check (length(licence_ref) >= 3),
  tier          text not null default 'research' check (tier in ('research', 'commercial')),
  daily_limit   int not null default 1000 check (daily_limit between 1 and 1000000),
  key_prefix    text not null,
  key_hash      text not null unique,
  active        boolean not null default true,
  expires_on    date,
  created_at    timestamptz not null default now()
);
create table if not exists data.api_usage (
  id         bigserial primary key,
  client_id  bigint not null references data.api_clients (id),
  path       text not null,
  status     int not null,
  created_at timestamptz not null default now()
);
create index if not exists api_usage_client_day on data.api_usage (client_id, created_at);
drop trigger if exists api_usage_append_only on data.api_usage;
create trigger api_usage_append_only before update or delete on data.api_usage for each row execute function data.forbid_change();
