create table if not exists public.soundtracker_moderation_audit_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.soundtracker_content_reports(id) on delete cascade,
  moderation_term_id uuid,
  moderator_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'status_changed', 'content_removed', 'note_added', 'term_added', 'term_edited', 'term_removed'
  )),
  note text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint soundtracker_moderation_audit_target_check
    check (report_id is not null or moderation_term_id is not null)
);

alter table public.soundtracker_content_reports
  add column if not exists moderator_message text;
grant update (moderator_message) on public.soundtracker_content_reports to authenticated;

create index if not exists soundtracker_moderation_audit_report_created_idx
  on public.soundtracker_moderation_audit_events (report_id, created_at desc)
  where report_id is not null;
create index if not exists soundtracker_moderation_audit_term_created_idx
  on public.soundtracker_moderation_audit_events (moderation_term_id, created_at desc)
  where moderation_term_id is not null;

alter table public.soundtracker_moderation_audit_events enable row level security;
drop policy if exists "moderators can view moderation history" on public.soundtracker_moderation_audit_events;
create policy "moderators can view moderation history"
  on public.soundtracker_moderation_audit_events for select to authenticated
  using (public.soundtracker_is_moderator());
drop policy if exists "moderators can add report notes" on public.soundtracker_moderation_audit_events;
create policy "moderators can add report notes"
  on public.soundtracker_moderation_audit_events for insert to authenticated
  with check (
    public.soundtracker_is_moderator()
    and moderator_id = auth.uid()
    and report_id is not null
    and event_type = 'note_added'
    and note is not null
  );
grant select, insert on public.soundtracker_moderation_audit_events to authenticated;

create or replace function public.soundtracker_log_report_status_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if old.status is distinct from new.status then
    insert into public.soundtracker_moderation_audit_events
      (report_id, moderator_id, event_type, details)
    values (
      new.id,
      auth.uid(),
      'status_changed',
      jsonb_build_object('from', old.status, 'to', new.status, 'message', nullif(btrim(new.moderator_message), ''))
    );
  end if;
  return new;
end;
$$;

drop trigger if exists soundtracker_log_report_status_change on public.soundtracker_content_reports;
create trigger soundtracker_log_report_status_change
after update of status on public.soundtracker_content_reports
for each row execute function public.soundtracker_log_report_status_change();

create or replace function public.soundtracker_log_moderation_term_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  action_name text;
  term_id uuid;
  moderator uuid;
  event_details jsonb;
begin
  if tg_op = 'INSERT' then
    action_name := 'term_added';
    term_id := new.id;
    moderator := coalesce(auth.uid(), new.created_by);
    event_details := jsonb_build_object('term', new.term);
  elsif tg_op = 'UPDATE' then
    if old.term is not distinct from new.term then return new; end if;
    action_name := 'term_edited';
    term_id := new.id;
    moderator := auth.uid();
    event_details := jsonb_build_object('from', old.term, 'to', new.term);
  else
    action_name := 'term_removed';
    term_id := old.id;
    moderator := auth.uid();
    event_details := jsonb_build_object('term', old.term);
  end if;

  insert into public.soundtracker_moderation_audit_events
    (moderation_term_id, moderator_id, event_type, details)
  values (term_id, moderator, action_name, event_details);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists soundtracker_log_moderation_term_insert on public.soundtracker_moderation_terms;
create trigger soundtracker_log_moderation_term_insert
after insert on public.soundtracker_moderation_terms
for each row execute function public.soundtracker_log_moderation_term_change();
drop trigger if exists soundtracker_log_moderation_term_update on public.soundtracker_moderation_terms;
create trigger soundtracker_log_moderation_term_update
after update of term on public.soundtracker_moderation_terms
for each row execute function public.soundtracker_log_moderation_term_change();
drop trigger if exists soundtracker_log_moderation_term_delete on public.soundtracker_moderation_terms;
create trigger soundtracker_log_moderation_term_delete
after delete on public.soundtracker_moderation_terms
for each row execute function public.soundtracker_log_moderation_term_change();

drop policy if exists "moderators can edit blocked terms" on public.soundtracker_moderation_terms;
create policy "moderators can edit blocked terms"
  on public.soundtracker_moderation_terms for update to authenticated
  using (public.soundtracker_is_moderator())
  with check (public.soundtracker_is_moderator());
grant update (term) on public.soundtracker_moderation_terms to authenticated;

create or replace function public.soundtracker_log_moderator_content_removal()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  report_row_id uuid;
  report_target_type text;
begin
  if not public.soundtracker_is_moderator() then return old; end if;
  report_target_type := case tg_table_name
    when 'soundtracker_comments' then 'comment'
    else 'message'
  end;
  select id into report_row_id
  from public.soundtracker_content_reports
  where target_type = report_target_type and target_id = old.id::text
  order by created_at desc
  limit 1;
  if report_row_id is not null then
    insert into public.soundtracker_moderation_audit_events
      (report_id, moderator_id, event_type, details)
    values (
      report_row_id,
      auth.uid(),
      'content_removed',
      jsonb_build_object('target_type', report_target_type)
    );
  end if;
  return old;
end;
$$;

drop trigger if exists soundtracker_audit_moderator_comment_removal on public.soundtracker_comments;
create trigger soundtracker_audit_moderator_comment_removal
after delete on public.soundtracker_comments
for each row execute function public.soundtracker_log_moderator_content_removal();
drop trigger if exists soundtracker_audit_moderator_message_removal on public.soundtracker_direct_messages;
create trigger soundtracker_audit_moderator_message_removal
after delete on public.soundtracker_direct_messages
for each row execute function public.soundtracker_log_moderator_content_removal();
