create or replace function public.soundtracker_moderator_can_view_reported_message(_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.soundtracker_is_moderator()
    and exists (
      select 1 from public.soundtracker_content_reports report
      where report.target_type = 'message'
        and report.target_id = _message_id::text
    );
$$;
