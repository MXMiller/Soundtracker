-- Social features for the JSONB soundtrack-document model.
-- Apply after the existing Soundtracker document, access, profile, and favorite tables.

create table if not exists public.soundtracker_user_follows (
  follower_id uuid not null references auth.users(id) on delete cascade,
  followed_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  constraint soundtracker_user_follows_not_self check (follower_id <> followed_id)
);
create index if not exists soundtracker_user_follows_followed_idx
  on public.soundtracker_user_follows (followed_id, created_at desc);

-- Aggregate favorite counts for public discovery without exposing the people who favorited items.
create or replace view public.soundtracker_popular_soundtracks as
select d.id as soundtrack_id, count(f.soundtrack_id)::integer as favorite_count
from public.soundtracker_soundtrack_documents d
left join public.soundtracker_favorites f on f.soundtrack_id = d.id
where d.visibility in ('open', 'public')
group by d.id;
grant select on public.soundtracker_popular_soundtracks to anon, authenticated;

create table if not exists public.soundtracker_user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint soundtracker_user_blocks_not_self check (blocker_id <> blocked_id)
);

create table if not exists public.soundtracker_comments (
  id uuid primary key default gen_random_uuid(),
  soundtrack_id text not null references public.soundtracker_soundtrack_documents(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  parent_comment_id uuid references public.soundtracker_comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists soundtracker_comments_soundtrack_created_idx
  on public.soundtracker_comments (soundtrack_id, created_at);
create index if not exists soundtracker_comments_author_created_idx
  on public.soundtracker_comments (author_id, created_at desc);

create table if not exists public.soundtracker_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  notification_type text not null check (notification_type in ('follow', 'comment', 'mention', 'share', 'message')),
  soundtrack_id text references public.soundtracker_soundtrack_documents(id) on delete cascade,
  comment_id uuid references public.soundtracker_comments(id) on delete cascade,
  message_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists soundtracker_notifications_recipient_created_idx
  on public.soundtracker_notifications (recipient_id, created_at desc);
alter table public.soundtracker_notifications
  drop constraint if exists soundtracker_notifications_notification_type_check;
alter table public.soundtracker_notifications
  add constraint soundtracker_notifications_notification_type_check
  check (notification_type in ('follow', 'comment', 'mention', 'share', 'message'));

create table if not exists public.soundtracker_activity (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  soundtrack_id text not null references public.soundtracker_soundtrack_documents(id) on delete cascade,
  activity_type text not null check (activity_type in ('soundtrack_published', 'soundtrack_updated')),
  created_at timestamptz not null default now()
);
create index if not exists soundtracker_activity_soundtrack_created_idx
  on public.soundtracker_activity (soundtrack_id, created_at desc);

create table if not exists public.soundtracker_direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint soundtracker_messages_not_self check (sender_id <> recipient_id)
);
create index if not exists soundtracker_direct_messages_conversation_idx
  on public.soundtracker_direct_messages (sender_id, recipient_id, created_at desc);
create index if not exists soundtracker_direct_messages_inbox_idx
  on public.soundtracker_direct_messages (recipient_id, created_at desc);

create table if not exists public.soundtracker_content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('user', 'soundtrack', 'comment', 'message')),
  target_id text not null,
  reason text not null check (char_length(reason) between 2 and 80),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists soundtracker_content_reports_status_created_idx
  on public.soundtracker_content_reports (status, created_at desc);
alter table public.soundtracker_content_reports
  drop constraint if exists soundtracker_content_reports_target_type_check;
alter table public.soundtracker_content_reports
  add constraint soundtracker_content_reports_target_type_check
  check (target_type in ('user', 'soundtrack', 'comment', 'message'));

create table if not exists public.soundtracker_moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.soundtracker_is_blocked_between(first_user uuid, second_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.soundtracker_user_blocks b
    where (b.blocker_id = first_user and b.blocked_id = second_user)
       or (b.blocker_id = second_user and b.blocked_id = first_user)
  );
$$;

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
        d.owner_id = auth.uid()
        or d.visibility in ('open', 'public')
        or exists (
          select 1 from public.soundtracker_document_access a
          where a.soundtrack_id = d.id and a.user_id = auth.uid()
        )
      )
      and not public.soundtracker_is_blocked_between(auth.uid(), d.owner_id)
  );
$$;

create or replace function public.soundtracker_comments_allowed(document_id text)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.soundtracker_soundtrack_documents d
    where d.id = document_id
      and public.soundtracker_can_view_document(d.id)
      and coalesce((d.payload ->> 'commentsEnabled')::boolean, true)
      and not public.soundtracker_is_blocked_between(auth.uid(), d.owner_id)
  );
$$;

alter table public.soundtracker_user_follows enable row level security;
alter table public.soundtracker_user_blocks enable row level security;
alter table public.soundtracker_comments enable row level security;
alter table public.soundtracker_notifications enable row level security;
alter table public.soundtracker_activity enable row level security;
alter table public.soundtracker_direct_messages enable row level security;
alter table public.soundtracker_content_reports enable row level security;
alter table public.soundtracker_moderators enable row level security;

create or replace function public.soundtracker_is_moderator()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from public.soundtracker_moderators where user_id = auth.uid());
$$;

drop policy if exists "signed-in users can see unblocked follows" on public.soundtracker_user_follows;
create policy "signed-in users can see unblocked follows"
  on public.soundtracker_user_follows for select to authenticated
  using (not public.soundtracker_is_blocked_between(auth.uid(), followed_id));
drop policy if exists "users can follow themselves" on public.soundtracker_user_follows;
create policy "users can follow themselves"
  on public.soundtracker_user_follows for insert to authenticated
  with check (follower_id = auth.uid() and not public.soundtracker_is_blocked_between(auth.uid(), followed_id));
drop policy if exists "users can unfollow themselves" on public.soundtracker_user_follows;
create policy "users can unfollow themselves"
  on public.soundtracker_user_follows for delete to authenticated using (follower_id = auth.uid());

drop policy if exists "users can see their own blocks" on public.soundtracker_user_blocks;
create policy "users can see their own blocks"
  on public.soundtracker_user_blocks for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "users can block others" on public.soundtracker_user_blocks;
create policy "users can block others"
  on public.soundtracker_user_blocks for insert to authenticated with check (blocker_id = auth.uid() and blocker_id <> blocked_id);
drop policy if exists "users can unblock others" on public.soundtracker_user_blocks;
create policy "users can unblock others"
  on public.soundtracker_user_blocks for delete to authenticated using (blocker_id = auth.uid());

drop policy if exists "users can view comments on accessible soundtracks" on public.soundtracker_comments;
create policy "users can view comments on accessible soundtracks"
  on public.soundtracker_comments for select to anon, authenticated
  using (public.soundtracker_can_view_document(soundtrack_id)
    and public.soundtracker_comments_allowed(soundtrack_id)
    and not public.soundtracker_is_blocked_between(auth.uid(), author_id));
drop policy if exists "signed-in users can comment on public soundtracks" on public.soundtracker_comments;
create policy "signed-in users can comment on public soundtracks"
  on public.soundtracker_comments for insert to authenticated
  with check (author_id = auth.uid() and public.soundtracker_comments_allowed(soundtrack_id));
drop policy if exists "authors can edit their comments" on public.soundtracker_comments;
drop policy if exists "authors can delete comments" on public.soundtracker_comments;
create policy "authors can delete comments"
  on public.soundtracker_comments for delete to authenticated using (author_id = auth.uid());

drop policy if exists "users can read their notifications" on public.soundtracker_notifications;
create policy "users can read their notifications"
  on public.soundtracker_notifications for select to authenticated
  using (recipient_id = auth.uid() and (actor_id is null or not public.soundtracker_is_blocked_between(auth.uid(), actor_id)));
drop policy if exists "users can mark their notifications read" on public.soundtracker_notifications;
create policy "users can mark their notifications read"
  on public.soundtracker_notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

drop policy if exists "followers can see activity from followed users" on public.soundtracker_activity;
drop policy if exists "users can see accessible soundtrack activity" on public.soundtracker_activity;
create policy "users can see accessible soundtrack activity"
  on public.soundtracker_activity for select to authenticated
  using (public.soundtracker_can_view_document(soundtrack_id));

drop policy if exists "participants can read their direct messages" on public.soundtracker_direct_messages;
create policy "participants can read their direct messages"
  on public.soundtracker_direct_messages for select to authenticated
  using ((sender_id = auth.uid() or recipient_id = auth.uid())
    and not public.soundtracker_is_blocked_between(auth.uid(), case when sender_id = auth.uid() then recipient_id else sender_id end));
drop policy if exists "users can message unblocked users" on public.soundtracker_direct_messages;
create policy "users can message unblocked users"
  on public.soundtracker_direct_messages for insert to authenticated
  with check (sender_id = auth.uid() and sender_id <> recipient_id
    and not public.soundtracker_is_blocked_between(sender_id, recipient_id));
drop policy if exists "moderators can remove messages" on public.soundtracker_direct_messages;
create policy "moderators can remove messages"
  on public.soundtracker_direct_messages for delete to authenticated using (public.soundtracker_is_moderator());
drop policy if exists "recipients can mark messages read" on public.soundtracker_direct_messages;
create policy "recipients can mark messages read"
  on public.soundtracker_direct_messages for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

drop policy if exists "users can file reports" on public.soundtracker_content_reports;
create policy "users can file reports"
  on public.soundtracker_content_reports for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists "users can see their reports" on public.soundtracker_content_reports;
create policy "users can see their reports"
  on public.soundtracker_content_reports for select to authenticated using (reporter_id = auth.uid());
drop policy if exists "moderators can review reports" on public.soundtracker_content_reports;
create policy "moderators can review reports"
  on public.soundtracker_content_reports for select to authenticated using (public.soundtracker_is_moderator());
drop policy if exists "moderators can update report status" on public.soundtracker_content_reports;
create policy "moderators can update report status"
  on public.soundtracker_content_reports for update to authenticated
  using (public.soundtracker_is_moderator()) with check (public.soundtracker_is_moderator());
drop policy if exists "moderators can remove comments" on public.soundtracker_comments;
create policy "moderators can remove comments"
  on public.soundtracker_comments for delete to authenticated using (public.soundtracker_is_moderator());
drop policy if exists "users can see their moderator status" on public.soundtracker_moderators;
create policy "users can see their moderator status"
  on public.soundtracker_moderators for select to authenticated using (user_id = auth.uid());

grant select, insert, delete on public.soundtracker_user_follows to authenticated;
grant select, insert, delete on public.soundtracker_user_blocks to authenticated;
revoke update on public.soundtracker_comments from authenticated;
grant select, insert, delete on public.soundtracker_comments to authenticated;
revoke update on public.soundtracker_notifications from authenticated;
grant select on public.soundtracker_notifications to authenticated;
grant update (read_at) on public.soundtracker_notifications to authenticated;
grant select on public.soundtracker_activity to authenticated;
revoke update on public.soundtracker_direct_messages from authenticated;
grant select, insert, delete on public.soundtracker_direct_messages to authenticated;
grant update (read_at) on public.soundtracker_direct_messages to authenticated;
grant select, insert on public.soundtracker_content_reports to authenticated;
revoke update on public.soundtracker_content_reports from authenticated;
grant update (status) on public.soundtracker_content_reports to authenticated;
grant select on public.soundtracker_moderators to authenticated;
grant select on public.soundtracker_comments to anon;

create or replace function public.soundtracker_notify_follow()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, metadata)
  values (new.followed_id, new.follower_id, 'follow', '{}'::jsonb);
  return new;
end;
$$;
drop trigger if exists soundtracker_user_follow_notify on public.soundtracker_user_follows;
create trigger soundtracker_user_follow_notify after insert on public.soundtracker_user_follows
for each row execute function public.soundtracker_notify_follow();

create or replace function public.soundtracker_notify_comment()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare soundtrack_owner uuid;
declare reply_author uuid;
declare mentioned_username text;
declare mentioned_user uuid;
begin
  select owner_id into soundtrack_owner from public.soundtracker_soundtrack_documents where id = new.soundtrack_id;
  if soundtrack_owner is not null and soundtrack_owner <> new.author_id then
    insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, soundtrack_id, comment_id)
    values (soundtrack_owner, new.author_id, 'comment', new.soundtrack_id, new.id);
  end if;
  if new.parent_comment_id is not null then
    select author_id into reply_author from public.soundtracker_comments where id = new.parent_comment_id;
    if reply_author is not null and reply_author <> new.author_id and reply_author <> soundtrack_owner then
      insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, soundtrack_id, comment_id)
      values (reply_author, new.author_id, 'comment', new.soundtrack_id, new.id);
    end if;
  end if;
  for mentioned_username in
    select distinct lower((match_parts.parts)[1])
    from regexp_matches(new.body, '@([[:alnum:]_.-]+)', 'g') as match_parts(parts)
  loop
    select id into mentioned_user from public.profiles where lower(username) = mentioned_username limit 1;
    if mentioned_user is not null and mentioned_user <> new.author_id then
      insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, soundtrack_id, comment_id, metadata)
      values (mentioned_user, new.author_id, 'mention', new.soundtrack_id, new.id, jsonb_build_object('username', mentioned_username));
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists soundtracker_comment_notify on public.soundtracker_comments;
create trigger soundtracker_comment_notify after insert on public.soundtracker_comments
for each row execute function public.soundtracker_notify_comment();

create or replace function public.soundtracker_notify_message()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, message_id)
  values (new.recipient_id, new.sender_id, 'message', new.id);
  return new;
end;
$$;
drop trigger if exists soundtracker_message_notify on public.soundtracker_direct_messages;
create trigger soundtracker_message_notify after insert on public.soundtracker_direct_messages
for each row execute function public.soundtracker_notify_message();

create or replace function public.soundtracker_track_document_activity()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare activity_kind text;
begin
  if tg_op = 'INSERT' then
    if new.visibility in ('public', 'open') then activity_kind := 'soundtrack_published'; end if;
  elsif old.visibility not in ('public', 'open') and new.visibility in ('public', 'open') then
    activity_kind := 'soundtrack_published';
  elsif new.payload is distinct from old.payload and new.visibility in ('public', 'open') then
    if not exists (
      select 1 from public.soundtracker_activity a
      where a.soundtrack_id = new.id and a.actor_id = auth.uid()
        and a.created_at > now() - interval '15 minutes'
    ) then activity_kind := 'soundtrack_updated'; end if;
  end if;
  if activity_kind is not null then
    insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type)
    values (auth.uid(), new.id, activity_kind);
  end if;
  return new;
end;
$$;
drop trigger if exists soundtracker_document_activity on public.soundtracker_soundtrack_documents;
create trigger soundtracker_document_activity
after insert or update of payload, visibility on public.soundtracker_soundtrack_documents
for each row execute function public.soundtracker_track_document_activity();

create or replace function public.soundtracker_limit_social_rate()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare recent_count integer;
begin
  if tg_table_name = 'soundtracker_comments' then
    select count(*) into recent_count from public.soundtracker_comments
    where author_id = new.author_id and created_at > now() - interval '1 minute';
    if recent_count >= 12 then raise exception 'Please wait before posting another comment.'; end if;
  elsif tg_table_name = 'soundtracker_direct_messages' then
    select count(*) into recent_count from public.soundtracker_direct_messages
    where sender_id = new.sender_id and created_at > now() - interval '1 minute';
    if recent_count >= 20 then raise exception 'Please wait before sending another message.'; end if;
  elsif tg_table_name = 'soundtracker_user_follows' then
    select count(*) into recent_count from public.soundtracker_user_follows
    where follower_id = new.follower_id and created_at > now() - interval '1 hour';
    if recent_count >= 100 then raise exception 'Please wait before following more users.'; end if;
  elsif tg_table_name = 'soundtracker_content_reports' then
    select count(*) into recent_count from public.soundtracker_content_reports
    where reporter_id = new.reporter_id and created_at > now() - interval '1 hour';
    if recent_count >= 10 then raise exception 'Please wait before submitting another report.'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists soundtracker_comment_rate_limit on public.soundtracker_comments;
create trigger soundtracker_comment_rate_limit before insert on public.soundtracker_comments
for each row execute function public.soundtracker_limit_social_rate();
drop trigger if exists soundtracker_message_rate_limit on public.soundtracker_direct_messages;
create trigger soundtracker_message_rate_limit before insert on public.soundtracker_direct_messages
for each row execute function public.soundtracker_limit_social_rate();
drop trigger if exists soundtracker_follow_rate_limit on public.soundtracker_user_follows;
create trigger soundtracker_follow_rate_limit before insert on public.soundtracker_user_follows
for each row execute function public.soundtracker_limit_social_rate();
drop trigger if exists soundtracker_report_rate_limit on public.soundtracker_content_reports;
create trigger soundtracker_report_rate_limit before insert on public.soundtracker_content_reports
for each row execute function public.soundtracker_limit_social_rate();

-- Existing share grants also create a notification for the invited collaborator.
create or replace function public.soundtracker_notify_share()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, soundtrack_id, metadata)
  values (new.user_id, coalesce(new.granted_by, auth.uid()), 'share', new.soundtrack_id,
    jsonb_build_object('permission', new.permission));
  return new;
end;
$$;
drop trigger if exists soundtracker_access_notify on public.soundtracker_document_access;
create trigger soundtracker_access_notify after insert on public.soundtracker_document_access
for each row execute function public.soundtracker_notify_share();
