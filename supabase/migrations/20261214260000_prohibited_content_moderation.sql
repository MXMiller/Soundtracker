-- Moderators maintain a blocked-word/phrase list. Database triggers enforce it
-- for every online write, regardless of whether the request came from the UI.

create table if not exists public.soundtracker_moderation_terms (
  id uuid primary key default gen_random_uuid(),
  term text not null check (char_length(btrim(term)) between 2 and 100),
  normalized_term text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.soundtracker_moderation_terms enable row level security;

create or replace function public.soundtracker_normalize_moderation_text(input_text text)
returns text
language sql
immutable
parallel safe
as $$
  select trim(regexp_replace(lower(coalesce(input_text, '')), '[^[:alnum:]]+', ' ', 'g'));
$$;

create or replace function public.soundtracker_prepare_moderation_term()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.term := btrim(new.term);
  new.normalized_term := public.soundtracker_normalize_moderation_text(new.term);
  if new.normalized_term = '' then
    raise exception 'Enter a term containing letters or numbers.';
  end if;
  return new;
end;
$$;

drop trigger if exists soundtracker_prepare_moderation_term on public.soundtracker_moderation_terms;
create trigger soundtracker_prepare_moderation_term
before insert or update of term on public.soundtracker_moderation_terms
for each row execute function public.soundtracker_prepare_moderation_term();

drop policy if exists "moderators can view blocked terms" on public.soundtracker_moderation_terms;
create policy "moderators can view blocked terms"
  on public.soundtracker_moderation_terms for select to authenticated
  using (public.soundtracker_is_moderator());
drop policy if exists "moderators can add blocked terms" on public.soundtracker_moderation_terms;
create policy "moderators can add blocked terms"
  on public.soundtracker_moderation_terms for insert to authenticated
  with check (public.soundtracker_is_moderator() and created_by = auth.uid());
drop policy if exists "moderators can remove blocked terms" on public.soundtracker_moderation_terms;
create policy "moderators can remove blocked terms"
  on public.soundtracker_moderation_terms for delete to authenticated
  using (public.soundtracker_is_moderator());

grant select, insert, delete on public.soundtracker_moderation_terms to authenticated;
revoke update on public.soundtracker_moderation_terms from authenticated;

create or replace function public.soundtracker_assert_text_allowed(input_text text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_text text;
  blocked_term record;
  token text;
  compact_term text;
  compact_token text;
begin
  if input_text is null or btrim(input_text) = '' then
    return;
  end if;

  normalized_text := public.soundtracker_normalize_moderation_text(input_text);
  for blocked_term in
    select term, normalized_term
    from public.soundtracker_moderation_terms
  loop
    if position(' ' || blocked_term.normalized_term || ' ' in ' ' || normalized_text || ' ') > 0 then
      raise exception using
        errcode = 'P0001',
        message = 'This text contains a word or phrase that is not allowed.';
    end if;

    -- Also match punctuation inserted inside a single blocked word, such as
    -- s.l.u.r, while still requiring a whole token to avoid substring hits.
    if position(' ' in blocked_term.normalized_term) = 0 then
      compact_term := regexp_replace(blocked_term.normalized_term, '[^[:alnum:]]', '', 'g');
      for token in select regexp_split_to_table(lower(input_text), '[[:space:]]+') loop
        compact_token := regexp_replace(token, '[^[:alnum:]]', '', 'g');
        if compact_token = compact_term then
          raise exception using
            errcode = 'P0001',
            message = 'This text contains a word or phrase that is not allowed.';
        end if;
      end loop;
    end if;
  end loop;
end;
$$;

create or replace function public.soundtracker_check_document_text(value jsonb)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  object_key text;
  child_value jsonb;
  array_value jsonb;
begin
  if value is null then
    return;
  elsif jsonb_typeof(value) = 'object' then
    for object_key, child_value in select key, val from jsonb_each(value) as object_values(key, val) loop
      -- URLs, file paths, IDs, and color values are references/settings rather
      -- than user prose. All other text in the document is checked recursively.
      if lower(object_key) ~ '(url|path|file_path|file_data|(^|_)id$|color$)' then
        continue;
      end if;
      perform public.soundtracker_check_document_text(child_value);
    end loop;
  elsif jsonb_typeof(value) = 'array' then
    for array_value in select element from jsonb_array_elements(value) as elements(element) loop
      perform public.soundtracker_check_document_text(array_value);
    end loop;
  elsif jsonb_typeof(value) = 'string' then
    perform public.soundtracker_assert_text_allowed(value #>> '{}');
  end if;
end;
$$;

create or replace function public.soundtracker_moderate_comment_text()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.soundtracker_assert_text_allowed(new.body);
  return new;
end;
$$;

drop trigger if exists soundtracker_moderate_comment_text on public.soundtracker_comments;
create trigger soundtracker_moderate_comment_text
before insert or update of body on public.soundtracker_comments
for each row execute function public.soundtracker_moderate_comment_text();

create or replace function public.soundtracker_moderate_profile_text()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.soundtracker_assert_text_allowed(new.username);
  perform public.soundtracker_assert_text_allowed(new.description);
  return new;
end;
$$;

drop trigger if exists soundtracker_moderate_profile_text on public.profiles;
create trigger soundtracker_moderate_profile_text
before insert or update of username, description on public.profiles
for each row execute function public.soundtracker_moderate_profile_text();

create or replace function public.soundtracker_moderate_document_text()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.soundtracker_assert_text_allowed(new.name);
  perform public.soundtracker_assert_text_allowed(new.owner_name);
  perform public.soundtracker_check_document_text(new.payload);
  return new;
end;
$$;

drop trigger if exists soundtracker_moderate_document_text on public.soundtracker_soundtrack_documents;
create trigger soundtracker_moderate_document_text
before insert or update of name, owner_name, payload on public.soundtracker_soundtrack_documents
for each row execute function public.soundtracker_moderate_document_text();

create or replace function public.soundtracker_moderate_message_text()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.soundtracker_assert_text_allowed(new.body);
  return new;
end;
$$;

drop trigger if exists soundtracker_moderate_message_text on public.soundtracker_direct_messages;
create trigger soundtracker_moderate_message_text
before insert or update of body on public.soundtracker_direct_messages
for each row execute function public.soundtracker_moderate_message_text();

revoke all on function public.soundtracker_assert_text_allowed(text) from public, anon, authenticated;
revoke all on function public.soundtracker_check_document_text(jsonb) from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_comment_text() from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_profile_text() from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_document_text() from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_message_text() from public, anon, authenticated;
revoke all on function public.soundtracker_prepare_moderation_term() from public, anon, authenticated;
