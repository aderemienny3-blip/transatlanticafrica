-- Own video platform: accounts, channels, native videos, engagement, captions, playlists, reports, live ingest.
create schema if not exists accounts;

create table if not exists accounts.users (
  id            bigserial primary key,
  username      text not null check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name  text not null check (length(display_name) between 2 and 60),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  pass_hash     text not null,
  signup_ip_hash text,
  banned_at     timestamptz,
  created_at    timestamptz not null default now()
);
create table if not exists accounts.login_attempts (
  id bigserial primary key, ip_hash text not null, ok boolean not null, created_at timestamptz not null default now()
);
create index if not exists login_attempts_ip on accounts.login_attempts (ip_hash, created_at desc);
create unique index if not exists users_username_uq on accounts.users (lower(username));
create unique index if not exists users_email_uq on accounts.users (lower(email));

create table if not exists accounts.sessions (
  token_hash  text primary key,
  user_id     bigint not null references accounts.users (id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists sessions_user_idx on accounts.sessions (user_id);

-- One channel per artist. The owner is an account an admin has approved (usually after an artist claim).
create table if not exists media.channels (
  artist_id         text primary key references data.artists (id),
  owner_account_id  bigint references accounts.users (id),
  trusted           boolean not null default false, -- trusted channels skip manual rights review
  about             text check (about is null or length(about) <= 2000),
  created_at        timestamptz not null default now()
);

-- Native videos live in media.videos beside embedded ones.
alter table media.videos drop constraint if exists videos_provider_check;
alter table media.videos add constraint videos_provider_check check (provider in ('youtube', 'vimeo', 'mux', 'native'));
alter table media.videos add column if not exists description       text check (description is null or length(description) <= 5000);
alter table media.videos add column if not exists visibility        text not null default 'public' check (visibility in ('public', 'unlisted', 'private'));
alter table media.videos add column if not exists processing_state  text not null default 'ready' check (processing_state in ('awaiting_upload', 'queued', 'processing', 'ready', 'failed'));
alter table media.videos add column if not exists processing_error  text;
alter table media.videos add column if not exists attempts          int not null default 0;
alter table media.videos add column if not exists source_key        text;
alter table media.videos add column if not exists source_bytes      bigint;
alter table media.videos add column if not exists hls_key           text;
alter table media.videos add column if not exists thumb_key         text;
alter table media.videos add column if not exists duration_seconds  numeric check (duration_seconds is null or duration_seconds >= 0);
alter table media.videos add column if not exists renditions        jsonb not null default '[]';
alter table media.videos add column if not exists uploader_id       bigint references accounts.users (id);
alter table media.videos add column if not exists review_requested  boolean not null default false;
alter table media.videos add column if not exists view_count        bigint not null default 0;
alter table media.videos add column if not exists like_count        int not null default 0;
alter table media.videos add column if not exists comment_count     int not null default 0;
alter table media.videos add column if not exists watch_seconds     bigint not null default 0;
alter table media.videos add column if not exists removed_at        timestamptz;
alter table media.videos add column if not exists language          text check (language is null or language ~ '^[a-z]{2,3}(-[A-Za-z0-9]+)?$');
alter table media.videos add column if not exists search            tsvector generated always as (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, ''))) stored;
create index if not exists videos_search_idx on media.videos using gin (search);
create index if not exists videos_queue_idx on media.videos (processing_state, created_at) where processing_state in ('queued', 'processing');
create index if not exists videos_public_idx on media.videos (published_at desc) where status = 'published';

-- A video cannot be public unless it is playable and not removed.
create or replace function media.require_playable() returns trigger language plpgsql as $$
begin
  if new.status = 'published' and (new.processing_state <> 'ready' or new.removed_at is not null) then
    raise exception 'Cannot publish: the video is not ready or has been removed.';
  end if;
  return new;
end $$;
drop trigger if exists videos_playable on media.videos;
create trigger videos_playable before insert or update on media.videos for each row execute function media.require_playable();

create table if not exists media.captions (
  id        bigserial primary key,
  video_id  uuid not null references media.videos (id) on delete cascade,
  lang      text not null check (lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]+)?$'),
  label     text not null check (length(label) between 2 and 40),
  vtt_key   text not null,
  unique (video_id, lang)
);

create table if not exists media.video_views (
  id          bigserial primary key,
  video_id    uuid not null references media.videos (id) on delete cascade,
  viewer_key  text not null,
  created_at  timestamptz not null default now()
);
create index if not exists video_views_dedupe on media.video_views (video_id, viewer_key, created_at desc);
create index if not exists video_views_day on media.video_views (video_id, created_at);

create table if not exists media.video_likes (
  user_id    bigint not null references accounts.users (id) on delete cascade,
  video_id   uuid not null references media.videos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
create table if not exists media.subscriptions (
  user_id    bigint not null references accounts.users (id) on delete cascade,
  artist_id  text not null references media.channels (artist_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, artist_id)
);
create table if not exists media.watch_progress (
  user_id    bigint not null references accounts.users (id) on delete cascade,
  video_id   uuid not null references media.videos (id) on delete cascade,
  seconds    numeric not null default 0 check (seconds >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists media.comments (
  id          bigserial primary key,
  video_id    uuid not null references media.videos (id) on delete cascade,
  user_id     bigint not null references accounts.users (id),
  parent_id   bigint references media.comments (id),
  body        text not null check (length(body) between 1 and 2000),
  status      text not null default 'visible' check (status in ('visible', 'hidden', 'removed')),
  created_at  timestamptz not null default now()
);
create index if not exists comments_video_idx on media.comments (video_id, created_at desc);

create table if not exists media.playlists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    bigint not null references accounts.users (id) on delete cascade,
  title       text not null check (length(title) between 2 and 100),
  visibility  text not null default 'public' check (visibility in ('public', 'private')),
  created_at  timestamptz not null default now()
);
create table if not exists media.playlist_items (
  playlist_id uuid not null references media.playlists (id) on delete cascade,
  video_id    uuid not null references media.videos (id) on delete cascade,
  position    int not null default 0,
  primary key (playlist_id, video_id)
);

create table if not exists media.reports (
  id           bigserial primary key,
  target_type  text not null check (target_type in ('video', 'comment', 'live')),
  target_id    text not null,
  reason       text not null check (reason in ('copyright', 'wrong-information', 'harassment', 'unsafe', 'spam', 'other')),
  detail       text check (detail is null or length(detail) <= 2000),
  reporter_id  bigint references accounts.users (id),
  status       text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  note         text,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz
);

-- Live: own ingest. The stream key is shown once; only its hash is stored.
alter table media.live_events drop constraint if exists live_events_provider_check;
alter table media.live_events add constraint live_events_provider_check check (provider in ('youtube', 'vimeo', 'mux', 'native'));
alter table media.live_events add column if not exists stream_key_hash text unique;
alter table media.live_events add column if not exists path_name text unique check (path_name is null or path_name ~ '^[a-z0-9]{12,40}$');
alter table media.live_events add column if not exists description text;
create table if not exists media.live_chat (
  id        bigserial primary key,
  event_id  uuid not null references media.live_events (id) on delete cascade,
  user_id   bigint not null references accounts.users (id),
  body      text not null check (length(body) between 1 and 300),
  status    text not null default 'visible' check (status in ('visible', 'removed')),
  created_at timestamptz not null default now()
);
create index if not exists live_chat_idx on media.live_chat (event_id, id);
