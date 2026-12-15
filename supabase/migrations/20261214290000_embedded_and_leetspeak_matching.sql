-- Catch blocked terms embedded in larger tokens and common lookalike typing,
-- while keeping ordinary substring matches sensitive to repeated letters.

create or replace function public.soundtracker_compact_moderation_text(input_text text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    regexp_replace(
      translate(lower(coalesce(input_text, '')), '51043789v', 'sloaetbgu'),
      '[^[:alnum:]]', '', 'g'
    ),
    '([[:alnum:]])\1+',
    '\1',
    'g'
  );
$$;

create or replace function public.soundtracker_contains_term_variant(candidate_text text, blocked_text text)
returns boolean
language plpgsql
immutable
parallel safe
as $$
declare
  translated_text text;
  raw_candidate text := '';
  raw_blocked text;
  canonical_candidate text := '';
  canonical_blocked text;
  source_positions integer[] := '{}'::integer[];
  run_starts integer[] := '{}'::integer[];
  run_ends integer[] := '{}'::integer[];
  current_char text;
  previous_char text := null;
  source_index integer;
  run_index integer;
  canonical_start integer;
  canonical_end integer;
  raw_start integer;
  raw_end integer;
  masked_candidate text;
  masked_source text;
begin
  translated_text := translate(lower(coalesce(candidate_text, '')), '51043789v', 'sloaetbgu');
  raw_blocked := regexp_replace(translate(lower(coalesce(blocked_text, '')), '51043789v', 'sloaetbgu'), '[^[:alnum:]]', '', 'g');
  canonical_blocked := public.soundtracker_compact_moderation_text(blocked_text);

  for source_index in 1..char_length(translated_text) loop
    current_char := substring(translated_text from source_index for 1);
    if current_char ~ '[[:alnum:]]' then
      raw_candidate := raw_candidate || current_char;
      source_positions := array_append(source_positions, source_index);
    end if;
  end loop;

  if raw_candidate = '' or canonical_blocked = '' then
    return false;
  end if;

  -- Collapse repeated runs but retain their source spans so a short ordinary
  -- word cannot match just because a blocked term itself has repeated letters.
  for source_index in 1..char_length(raw_candidate) loop
    current_char := substring(raw_candidate from source_index for 1);
    if source_index = 1 or current_char is distinct from previous_char then
      canonical_candidate := canonical_candidate || current_char;
      run_starts := array_append(run_starts, source_index);
      run_ends := array_append(run_ends, source_index);
    else
      run_index := array_upper(run_ends, 1);
      run_ends[run_index] := source_index;
    end if;
    previous_char := current_char;
  end loop;

  -- Direct or elongated term inside a larger token. Check the original span
  -- length to avoid false matches caused by collapsing a term's own repeats.
  if char_length(canonical_candidate) >= char_length(canonical_blocked) then
    for canonical_start in 1..char_length(canonical_candidate) - char_length(canonical_blocked) + 1 loop
      canonical_end := canonical_start + char_length(canonical_blocked) - 1;
      if substring(canonical_candidate from canonical_start for char_length(canonical_blocked)) = canonical_blocked
        and run_ends[canonical_end] - run_starts[canonical_start] + 1 >= char_length(raw_blocked) then
        return true;
      end if;
    end loop;
  end if;

  -- A symbol can stand in for internal letters. Require the visible letters
  -- to remain an ordered subsequence with the original first/last letters,
  -- and require an actual separator/symbol in that source span.
  if char_length(canonical_blocked) >= 3 then
    for canonical_start in 1..char_length(canonical_candidate) loop
      for canonical_end in canonical_start + 1..least(char_length(canonical_candidate), canonical_start + char_length(canonical_blocked) - 2) loop
        masked_candidate := substring(canonical_candidate from canonical_start for canonical_end - canonical_start + 1);
        if public.soundtracker_is_masked_term_variant(masked_candidate, canonical_blocked) then
          raw_start := source_positions[run_starts[canonical_start]];
          raw_end := source_positions[run_ends[canonical_end]];
          masked_source := substring(candidate_text from raw_start for raw_end - raw_start + 1);
          if masked_source ~ '[^[:alnum:]]' then
            return true;
          end if;
        end if;
      end loop;
    end loop;
  end if;

  return false;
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
  candidate_window text;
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
      raise exception using errcode = 'P0001', message = 'This text contains a word or phrase that is not allowed.';
    end if;

    raw_term := regexp_replace(lower(blocked_term.term), '[^[:alnum:]]', '', 'g');
    for start_index in 1..last_index loop
      for end_index in start_index..least(last_index, start_index + char_length(raw_term) - 1) loop
        candidate_window := array_to_string(tokens[start_index:end_index], '');
        if public.soundtracker_contains_term_variant(candidate_window, blocked_term.term) then
          raise exception using errcode = 'P0001', message = 'This text contains a word or phrase that is not allowed.';
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

revoke all on function public.soundtracker_contains_term_variant(text, text) from public, anon, authenticated;
revoke all on function public.soundtracker_assert_text_allowed(text) from public, anon, authenticated;
