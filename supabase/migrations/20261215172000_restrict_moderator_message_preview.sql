drop policy if exists "moderators can view reported message context" on public.soundtracker_direct_messages;
drop policy if exists "moderators can view only reported messages" on public.soundtracker_direct_messages;
create policy "moderators can view only reported messages"
  on public.soundtracker_direct_messages for select to authenticated
  using (public.soundtracker_moderator_can_view_reported_message(id));
