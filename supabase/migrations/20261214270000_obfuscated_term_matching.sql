-- Expand blocked-term checks to catch separated letters and elongated
-- spellings while preserving whole-token matching.

create or replace function public.soundtracker_compact_moderation_text(input_text text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    regexp_replace(lower(coalesce(input_text, '')), '[^[:alnum:]]', '', 'g'),
    '([[:alnum:]])\1+',
    '\1',
    'g'
  );
$$;

create or replace function public.soundtracker_assert_text_allowed(input_text text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_text text;
  blocked_term record;
  tokens text[];
  start_index integer;
  end_index integer;
  last_index integer;
  raw_term text;
  compact_term text;
  raw_candidate text;
begin
  if input_text is null or btrim(input_text) = '' then
    return;
  end if;

  normalized_text := public.soundtracker_normalize_moderation_text(input_text);
  tokens := regexp_split_to_array(lower(input_text), '[[:space:]]+');
  last_index := coalesce(array_length(tokens, 1), 0);

  for blocked_term in
    select term, normalized_term
    from public.soundtracker_moderation_terms
  loop
    -- First match whole words and phrases, ignoring capitalization and
    -- punctuation used as separators.
    if position(' ' || blocked_term.normalized_term || ' ' in ' ' || normalized_text || ' ') > 0 then
      raise exception using
        errcode = 'P0001',
        message = 'This text contains a word or phrase that is not allowed.';
    end if;

    -- Then compact adjacent whitespace-delimited pieces and reduce repeated
    -- character runs. Requiring at least the original term length prevents a
    -- stretched-term match from also matching a shorter ordinary word.
    raw_term := regexp_replace(lower(blocked_term.term), '[^[:alnum:]]', '', 'g');
    compact_term := public.soundtracker_compact_moderation_text(blocked_term.term);
    if compact_term = '' then
      continue;
    end if;

    for start_index in 1..last_index loop
      for end_index in start_index..least(last_index, start_index + char_length(raw_term) - 1) loop
        raw_candidate := regexp_replace(array_to_string(tokens[start_index:end_index], ''), '[^[:alnum:]]', '', 'g');
        if char_length(raw_candidate) >= char_length(raw_term)
          and public.soundtracker_compact_moderation_text(raw_candidate) = compact_term then
          raise exception using
            errcode = 'P0001',
            message = 'This text contains a word or phrase that is not allowed.';
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

revoke all on function public.soundtracker_compact_moderation_text(text) from public, anon, authenticated;
revoke all on function public.soundtracker_assert_text_allowed(text) from public, anon, authenticated;
