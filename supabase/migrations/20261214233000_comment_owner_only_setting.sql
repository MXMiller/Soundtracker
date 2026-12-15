-- Keep existing discussions readable when public commenting is disabled,
-- while allowing only the soundtrack owner to add new comments.

create or replace function public.soundtracker_comments_allowed(document_id text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.soundtracker_can_view_document(document_id);
$$;

drop policy if exists "signed-in users can comment on public soundtracks" on public.soundtracker_comments;
create policy "signed-in users can comment on public soundtracks"
  on public.soundtracker_comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.soundtracker_comments_allowed(soundtrack_id)
    and exists (
      select 1
      from public.soundtracker_soundtrack_documents document
      where document.id = soundtrack_id
        and (
          coalesce((document.payload ->> 'commentsEnabled')::boolean, true)
          or document.owner_id = auth.uid()
        )
    )
    and (
      entity_id is null
      or public.soundtracker_comment_target_exists(soundtrack_id, entity_id, entity_type)
    )
  );
