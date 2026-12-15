-- Catch blocked terms with internal characters replaced by symbols, such as
-- s*l*r or s$$r. Matching remains token-bound and requires the visible
-- characters to preserve the blocked term's first/last letters and order.

create or replace function public.soundtracker_is_masked_term_variant(candidate_text text, blocked_text text)
returns boolean
language plpgsql
immutable
parallel safe
as $$
declare
  candidate text;
  blocked text;
  search_from integer := 1;
  candidate_index integer;
  matched_position integer;
begin
  candidate := public.soundtracker_compact_moderation_text(candidate_text);
  blocked := public.soundtracker_compact_moderation_text(blocked_text);

  if char_length(candidate) < 2
    or char_length(candidate) >= char_length(blocked)
    or left(candidate, 1) <> left(blocked, 1)
    or right(candidate, 1) <> right(blocked, 1) then
    return false;
  end if;

  for candidate_index in 1..char_length(candidate) loop
    matched_position := strpos(
      substring(blocked from search_from),
      substring(candidate from candidate_index for 1)
    );
    if matched_position = 0 then
      return false;
    end if;
    search_from := search_from + matched_position;
  end loop;

  return true;
end;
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
  compact_candidate text;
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
    if position(' ' || blocked_term.normalized_term || ' ' in ' ' || normalized_text || ' ') > 0 then
      raise exception using
        errcode = 'P0001',
        message = 'This text contains a word or phrase that is not allowed.';
    end if;

    raw_term := regexp_replace(lower(blocked_term.term), '[^[:alnum:]]', '', 'g');
    compact_term := public.soundtracker_compact_moderation_text(blocked_term.term);
    if compact_term = '' then
      continue;
    end if;

    for start_index in 1..last_index loop
      for end_index in start_index..least(last_index, start_index + char_length(raw_term) - 1) loop
        raw_candidate := regexp_replace(array_to_string(tokens[start_index:end_index], ''), '[^[:alnum:]]', '', 'g');
        compact_candidate := public.soundtracker_compact_moderation_text(raw_candidate);

        if (char_length(raw_candidate) >= char_length(raw_term) and compact_candidate = compact_term)
          or public.soundtracker_is_masked_term_variant(compact_candidate, compact_term) then
          raise exception using
            errcode = 'P0001',
            message = 'This text contains a word or phrase that is not allowed.';
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

revoke all on function public.soundtracker_is_masked_term_variant(text, text) from public, anon, authenticated;
revoke all on function public.soundtracker_assert_text_allowed(text) from public, anon, authenticated;
