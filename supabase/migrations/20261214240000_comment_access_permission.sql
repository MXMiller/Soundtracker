-- Add a comment-only access level for invited soundtrack users.

do $$
declare
  permission_check record;
begin
  for permission_check in
    select constraint_row.conname
    from pg_constraint constraint_row
    where constraint_row.conrelid = 'public.soundtracker_document_access'::regclass
      and constraint_row.contype = 'c'
      and pg_get_constraintdef(constraint_row.oid) ilike '%permission%'
  loop
    execute format(
      'alter table public.soundtracker_document_access drop constraint %I',
      permission_check.conname
    );
  end loop;
end;
$$;

alter table public.soundtracker_document_access
  alter column permission drop default;
alter table public.soundtracker_document_access
  alter column permission type text using permission::text;
alter table public.soundtracker_document_access
  alter column permission set default 'view';
alter table public.soundtracker_document_access
  add constraint soundtracker_document_access_permission_check
  check (permission in ('view', 'comment', 'edit'));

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
          or exists (
            select 1
            from public.soundtracker_document_access access
            where access.soundtrack_id = document.id
              and access.user_id = auth.uid()
              and access.permission in ('comment', 'edit')
          )
        )
    )
    and (
      entity_id is null
      or public.soundtracker_comment_target_exists(soundtrack_id, entity_id, entity_type)
    )
  );
