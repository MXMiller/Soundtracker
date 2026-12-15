create or replace function public.soundtracker_can_view_document(document_id text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.soundtracker_soundtrack_documents d
    where d.id = document_id
      and (
        (
          (
            d.owner_id = auth.uid()
            or d.visibility in ('open', 'public')
            or exists (
              select 1 from public.soundtracker_document_access a
              where a.soundtrack_id = d.id and a.user_id = auth.uid()
            )
          )
          and not public.soundtracker_is_blocked_between(auth.uid(), d.owner_id)
        )
        or (
          public.soundtracker_is_moderator()
          and (
            exists (
              select 1 from public.soundtracker_content_reports report
              where report.target_type = 'soundtrack'
                and report.target_id = d.id
            )
            or exists (
              select 1
              from public.soundtracker_content_reports report
              join public.soundtracker_comments comment
                on comment.id::text = report.target_id
              where report.target_type = 'comment'
                and comment.soundtrack_id = d.id
            )
          )
        )
      )
  );
$$;

create or replace function public.soundtracker_moderator_can_view_reported_comment(_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.soundtracker_is_moderator()
    and exists (
      select 1 from public.soundtracker_content_reports report
      where report.target_type = 'comment'
        and report.target_id = _comment_id::text
    );
$$;

revoke all on function public.soundtracker_moderator_can_view_reported_comment(uuid) from public, anon;
grant execute on function public.soundtracker_moderator_can_view_reported_comment(uuid) to authenticated;

drop policy if exists "moderators can view reported comments" on public.soundtracker_comments;
create policy "moderators can view reported comments"
  on public.soundtracker_comments for select to authenticated
  using (public.soundtracker_moderator_can_view_reported_comment(id));
