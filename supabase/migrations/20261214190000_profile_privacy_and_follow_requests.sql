-- Public profiles accept follows and messages from signed-in users.
-- Private profiles require an accepted follow before sending messages and
-- require the profile owner to approve new follow requests.

create table if not exists public.soundtracker_profile_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_public boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.soundtracker_profile_settings enable row level security;
drop policy if exists "profile visibility is public to read" on public.soundtracker_profile_settings;
create policy "profile visibility is public to read"
  on public.soundtracker_profile_settings for select to anon, authenticated using (true);
drop policy if exists "users can create their profile settings" on public.soundtracker_profile_settings;
create policy "users can create their profile settings"
  on public.soundtracker_profile_settings for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "users can update their profile settings" on public.soundtracker_profile_settings;
create policy "users can update their profile settings"
  on public.soundtracker_profile_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select on public.soundtracker_profile_settings to anon, authenticated;
grant insert, update on public.soundtracker_profile_settings to authenticated;

create or replace function public.soundtracker_profile_is_public(profile_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce((
    select settings.is_public
    from public.soundtracker_profile_settings settings
    where settings.user_id = profile_user_id
  ), true);
$$;

alter table public.soundtracker_user_follows
  add column if not exists status text not null default 'accepted';
alter table public.soundtracker_user_follows
  drop constraint if exists soundtracker_user_follows_status_check;
alter table public.soundtracker_user_follows
  add constraint soundtracker_user_follows_status_check check (status in ('pending', 'accepted'));

drop policy if exists "signed-in users can see unblocked follows" on public.soundtracker_user_follows;
drop policy if exists "users can follow themselves" on public.soundtracker_user_follows;
drop policy if exists "users can unfollow themselves" on public.soundtracker_user_follows;
drop policy if exists "users can read profile follow relationships" on public.soundtracker_user_follows;
create policy "users can read profile follow relationships"
  on public.soundtracker_user_follows for select to authenticated
  using (
    not public.soundtracker_is_blocked_between(auth.uid(), followed_id)
    and (status = 'accepted' or follower_id = auth.uid() or followed_id = auth.uid())
  );
drop policy if exists "users can follow or request to follow" on public.soundtracker_user_follows;
create policy "users can follow or request to follow"
  on public.soundtracker_user_follows for insert to authenticated
  with check (
    follower_id = auth.uid()
    and not public.soundtracker_is_blocked_between(auth.uid(), followed_id)
    and status = case when public.soundtracker_profile_is_public(followed_id) then 'accepted' else 'pending' end
  );
drop policy if exists "users can cancel or remove follows" on public.soundtracker_user_follows;
create policy "users can cancel or remove follows"
  on public.soundtracker_user_follows for delete to authenticated
  using (follower_id = auth.uid() or (followed_id = auth.uid() and status = 'pending'));
drop policy if exists "profile owners can accept follow requests" on public.soundtracker_user_follows;
create policy "profile owners can accept follow requests"
  on public.soundtracker_user_follows for update to authenticated
  using (followed_id = auth.uid() and status = 'pending')
  with check (followed_id = auth.uid() and status = 'accepted');
grant update (status) on public.soundtracker_user_follows to authenticated;

alter table public.soundtracker_notifications
  drop constraint if exists soundtracker_notifications_notification_type_check;
alter table public.soundtracker_notifications
  add constraint soundtracker_notifications_notification_type_check
  check (notification_type in ('follow', 'follow_request', 'follow_accepted', 'comment', 'mention', 'share', 'message'));

create or replace function public.soundtracker_notify_follow()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.status = 'pending' then
    insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, metadata)
    values (new.followed_id, new.follower_id, 'follow_request', jsonb_build_object('followed_id', new.followed_id));
  else
    insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, metadata)
    values (new.followed_id, new.follower_id, 'follow', '{}'::jsonb);
  end if;
  return new;
end;
$$;

create or replace function public.soundtracker_notify_follow_accepted()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if old.status = 'pending' and new.status = 'accepted' then
    insert into public.soundtracker_notifications (recipient_id, actor_id, notification_type, metadata)
    values (new.follower_id, new.followed_id, 'follow_accepted', '{}'::jsonb);
  end if;
  return new;
end;
$$;
drop trigger if exists soundtracker_user_follow_accepted_notify on public.soundtracker_user_follows;
create trigger soundtracker_user_follow_accepted_notify
  after update of status on public.soundtracker_user_follows
  for each row execute function public.soundtracker_notify_follow_accepted();

drop policy if exists "users can message unblocked users" on public.soundtracker_direct_messages;
create policy "users can message permitted profiles"
  on public.soundtracker_direct_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and sender_id <> recipient_id
    and not public.soundtracker_is_blocked_between(sender_id, recipient_id)
    and (
      public.soundtracker_profile_is_public(recipient_id)
      or exists (
        select 1 from public.soundtracker_user_follows f
        where f.follower_id = sender_id and f.followed_id = recipient_id and f.status = 'accepted'
      )
    )
  );
