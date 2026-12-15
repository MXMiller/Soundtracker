-- Allow soundtrack discussions to be scoped to an individual story item,
-- leitmotif, or track while keeping soundtrack-wide comments unchanged.

alter table public.soundtracker_comments
  add column if not exists entity_id text,
  add column if not exists entity_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'soundtracker_comments_entity_target_pair_check'
      and conrelid = 'public.soundtracker_comments'::regclass
  ) then
    alter table public.soundtracker_comments
      add constraint soundtracker_comments_entity_target_pair_check
      check (
        (entity_id is null and entity_type is null)
        or (entity_id is not null and entity_type is not null and entity_type in ('story_item', 'leitmotif', 'track'))
      );
  end if;
end;
$$;

create index if not exists soundtracker_comments_entity_created_idx
  on public.soundtracker_comments (soundtrack_id, entity_type, entity_id, created_at);

create or replace function public.soundtracker_comment_target_exists(
  target_soundtrack_id text,
  target_entity_id text,
  target_entity_type text
)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.soundtracker_soundtrack_documents document
    cross join lateral jsonb_array_elements(
      case target_entity_type
        when 'story_item' then coalesce(document.payload -> 'storyItems', '[]'::jsonb)
        when 'leitmotif' then coalesce(document.payload -> 'leitmotifs', '[]'::jsonb)
        when 'track' then coalesce(document.payload -> 'tracks', '[]'::jsonb)
        else '[]'::jsonb
      end
    ) as item(value)
    where document.id = target_soundtrack_id
      and item.value ->> 'id' = target_entity_id
  );
$$;

create or replace function public.soundtracker_validate_comment_target()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  parent_row record;
begin
  if (new.entity_id is null) <> (new.entity_type is null) then
    raise exception 'Both entity_id and entity_type must be provided for item comments.';
  end if;

  if new.entity_id is not null and not public.soundtracker_comment_target_exists(
    new.soundtrack_id,
    new.entity_id,
    new.entity_type
  ) then
    raise exception 'The discussion item does not belong to this soundtrack.';
  end if;

  if new.parent_comment_id is not null then
    select soundtrack_id, entity_id, entity_type
      into parent_row
      from public.soundtracker_comments
      where id = new.parent_comment_id;

    if not found
      or parent_row.soundtrack_id is distinct from new.soundtrack_id
      or parent_row.entity_id is distinct from new.entity_id
      or parent_row.entity_type is distinct from new.entity_type then
      raise exception 'Replies must stay in the same soundtrack discussion.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists soundtracker_validate_comment_target on public.soundtracker_comments;
create trigger soundtracker_validate_comment_target
before insert on public.soundtracker_comments
for each row execute function public.soundtracker_validate_comment_target();

drop policy if exists "signed-in users can comment on public soundtracks" on public.soundtracker_comments;
create policy "signed-in users can comment on public soundtracks"
  on public.soundtracker_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.soundtracker_comments_allowed(soundtrack_id)
    and (
      entity_id is null
      or public.soundtracker_comment_target_exists(soundtrack_id, entity_id, entity_type)
    )
  );

revoke all on function public.soundtracker_comment_target_exists(text, text, text) from public, anon;
grant execute on function public.soundtracker_comment_target_exists(text, text, text) to authenticated;
