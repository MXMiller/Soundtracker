alter table public.soundtracker_content_reports
  drop constraint if exists soundtracker_content_reports_reason_check;
alter table public.soundtracker_content_reports
  add constraint soundtracker_content_reports_reason_check
  check (char_length(reason) >= 2);
alter table public.soundtracker_content_reports
  add column if not exists reported_message_snapshot text;
grant update (reported_message_snapshot) on public.soundtracker_content_reports to authenticated;

create or replace function public.soundtracker_moderator_can_view_reported_message(_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  with reported_targets as (
    select
      target.id as target_id,
      target.sender_id,
      target.recipient_id,
      target.created_at,
      (
        select count(*)
        from public.soundtracker_direct_messages prior
        where (
          (prior.sender_id = target.sender_id and prior.recipient_id = target.recipient_id)
          or (prior.sender_id = target.recipient_id and prior.recipient_id = target.sender_id)
        )
        and (prior.created_at, prior.id) <= (target.created_at, target.id)
      ) as target_position
    from public.soundtracker_content_reports report
    join public.soundtracker_direct_messages target
      on target.id::text = report.target_id
    where report.target_type = 'message'
      and public.soundtracker_is_moderator()
  ), nearby_messages as (
    select message.id
    from reported_targets target
    join public.soundtracker_direct_messages message
      on (
        (message.sender_id = target.sender_id and message.recipient_id = target.recipient_id)
        or (message.sender_id = target.recipient_id and message.recipient_id = target.sender_id)
      )
    where abs(
      (
        select count(*)
        from public.soundtracker_direct_messages prior
        where (
          (prior.sender_id = message.sender_id and prior.recipient_id = message.recipient_id)
          or (prior.sender_id = message.recipient_id and prior.recipient_id = message.sender_id)
        )
        and (prior.created_at, prior.id) <= (message.created_at, message.id)
      ) - target.target_position
    ) <= 2
  )
  select public.soundtracker_is_moderator()
    and exists (select 1 from nearby_messages where id = _message_id);
$$;

revoke all on function public.soundtracker_moderator_can_view_reported_message(uuid) from public, anon;
grant execute on function public.soundtracker_moderator_can_view_reported_message(uuid) to authenticated;

drop policy if exists "moderators can view reported message context" on public.soundtracker_direct_messages;
create policy "moderators can view reported message context"
  on public.soundtracker_direct_messages for select to authenticated
  using (public.soundtracker_moderator_can_view_reported_message(id));
