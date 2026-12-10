-- Magazine issues: a designed PDF edition plus its contents.
-- A published issue's PDF is a permanent snapshot (same idea as published charts): it cannot be swapped, only retracted.
create table if not exists editorial.issues (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  issue_number       int unique check (issue_number is null or issue_number > 0),
  title              text not null check (length(title) between 3 and 200),
  dek                text check (dek is null or length(dek) <= 600),
  issue_date         date,
  status             text not null default 'draft' check (status in ('draft', 'published', 'retracted')),
  pdf_key            text,
  pdf_bytes          bigint check (pdf_bytes is null or pdf_bytes > 0),
  pdf_sha256         text check (pdf_sha256 is null or pdf_sha256 ~ '^[0-9a-f]{64}$'),
  cover_key          text,
  rights_attested_by text check (rights_attested_by is null or length(rights_attested_by) >= 2),
  rights_attested_at timestamptz,
  rights_note        text check (rights_note is null or length(rights_note) <= 2000),
  published_at       timestamptz,
  retracted_at       timestamptz,
  retract_reason     text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint issue_published_needs_pdf    check (status = 'draft' or (pdf_key is not null and pdf_bytes is not null and pdf_sha256 is not null)),
  constraint issue_published_needs_rights check (status = 'draft' or (rights_attested_by is not null and rights_attested_at is not null)),
  constraint issue_published_needs_date   check (status = 'draft' or (issue_date is not null and published_at is not null))
);

create table if not exists editorial.issue_articles (
  issue_id   uuid not null references editorial.issues (id) on delete cascade,
  article_id uuid not null references editorial.articles (id),
  position   int  not null check (position >= 0),
  primary key (issue_id, article_id)
);
create index if not exists issue_articles_pos on editorial.issue_articles (issue_id, position);

create or replace function editorial.issue_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'A published issue cannot be deleted. Retract it instead.'; end if;
    return old;
  end if;
  if old.status <> 'draft' then
    if new.slug is distinct from old.slug or new.pdf_key is distinct from old.pdf_key
       or new.pdf_bytes is distinct from old.pdf_bytes or new.pdf_sha256 is distinct from old.pdf_sha256
       or new.cover_key is distinct from old.cover_key or new.issue_date is distinct from old.issue_date
       or new.title is distinct from old.title or new.issue_number is distinct from old.issue_number
       or new.rights_attested_by is distinct from old.rights_attested_by then
      raise exception 'A published issue is permanent. Retract it and publish a new issue.';
    end if;
    if old.status = 'retracted' and new.status <> 'retracted' then raise exception 'A retracted issue stays retracted.'; end if;
    if new.status = 'draft' then raise exception 'A published issue cannot go back to draft.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists issues_guard on editorial.issues;
create trigger issues_guard before update or delete on editorial.issues for each row execute function editorial.issue_guard();

create or replace function editorial.issue_contents_guard() returns trigger language plpgsql as $$
declare st text;
begin
  select status into st from editorial.issues where id = coalesce(new.issue_id, old.issue_id);
  if st is not null and st <> 'draft' then raise exception 'The contents of a published issue are fixed.'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists issue_articles_guard on editorial.issue_articles;
create trigger issue_articles_guard before insert or update or delete on editorial.issue_articles for each row execute function editorial.issue_contents_guard();
