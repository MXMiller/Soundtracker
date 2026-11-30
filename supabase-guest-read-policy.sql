-- Allow signed-out website visitors to browse only public and open soundtracks.
-- Run this once in the Supabase SQL Editor for an existing project.

grant usage on schema public to anon;
grant select on public.soundtracker_soundtrack_documents to anon;

drop policy if exists "Visitors can read open and public soundtracks"
  on public.soundtracker_soundtrack_documents;
create policy "Visitors can read open and public soundtracks"
  on public.soundtracker_soundtrack_documents
  for select to anon
  using (visibility in ('public', 'open'));
