-- Check user-facing text only. Playlist URLs, generated IDs, ordering and
-- other application metadata are not prose and can contain random matches.
create or replace function public.soundtracker_check_document_text_changes(new_value jsonb, old_value jsonb)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  object_key text;
  child_value jsonb;
  old_child jsonb;
  item_index bigint;
  old_by_id jsonb;
  child_id text;
  label_key text;
  label_value jsonb;
begin
  if new_value is not distinct from old_value or new_value is null then
    return;
  end if;

  if jsonb_typeof(new_value) = 'object' then
    for object_key, child_value in select key, value from jsonb_each(new_value) loop
      if object_key = 'boardEdgeLabels' and jsonb_typeof(child_value) = 'object' then
        for label_key, label_value in select key, value from jsonb_each(child_value) loop
          perform public.soundtracker_check_document_text_changes(label_value, old_value -> 'boardEdgeLabels' -> label_key);
        end loop;
        continue;
      end if;
      if object_key = any (array[
        'name', 'description', 'composers', 'tags', 'genreTags', 'mediumTags', 'moodTags',
        'instruments', 'musicalKey', 'appearanceInTrack', 'appearanceInStory',
        'storyItems', 'leitmotifs', 'tracks', 'albums', 'motifAppearances', 'appearances'
      ]) then
        perform public.soundtracker_check_document_text_changes(child_value, old_value -> object_key);
      end if;
    end loop;
  elsif jsonb_typeof(new_value) = 'array' then
    if jsonb_typeof(old_value) = 'array' then
      select coalesce(jsonb_object_agg(coalesce(value ->> 'id', value ->> 'leitmotifId'), value)
        filter (where jsonb_typeof(value) = 'object' and coalesce(value ->> 'id', value ->> 'leitmotifId') is not null), '{}'::jsonb)
      into old_by_id from jsonb_array_elements(old_value);
    else
      old_by_id := '{}'::jsonb;
    end if;
    for child_value, item_index in select value, ordinality from jsonb_array_elements(new_value) with ordinality loop
      old_child := null;
      if jsonb_typeof(child_value) = 'object' then
        child_id := coalesce(child_value ->> 'id', child_value ->> 'leitmotifId');
        if child_id is not null then
          old_child := old_by_id -> child_id;
        elsif jsonb_typeof(old_value) = 'array' then
          old_child := old_value -> (item_index::integer - 1);
        end if;
      elsif jsonb_typeof(old_value) = 'array' and old_value @> jsonb_build_array(child_value) then
        old_child := child_value;
      end if;
      perform public.soundtracker_check_document_text_changes(child_value, old_child);
    end loop;
  elsif jsonb_typeof(new_value) = 'string' then
    perform public.soundtracker_assert_text_allowed(new_value #>> '{}');
  end if;
end;
$$;

create or replace function public.soundtracker_moderate_document_text()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if tg_op = 'INSERT' then
    perform public.soundtracker_assert_text_allowed(new.name);
    perform public.soundtracker_assert_text_allowed(new.owner_name);
    perform public.soundtracker_check_document_text_changes(new.payload, null);
  else
    if new.name is distinct from old.name then
      perform public.soundtracker_assert_text_allowed(new.name);
    end if;
    if new.owner_name is distinct from old.owner_name then
      perform public.soundtracker_assert_text_allowed(new.owner_name);
    end if;
    perform public.soundtracker_check_document_text_changes(new.payload, old.payload);
  end if;
  return new;
end;
$$;

drop trigger if exists soundtracker_moderate_document_text on public.soundtracker_soundtrack_documents;
create trigger soundtracker_moderate_document_text
before insert or update of name, owner_name, payload on public.soundtracker_soundtrack_documents
for each row execute function public.soundtracker_moderate_document_text();

revoke all on function public.soundtracker_check_document_text_changes(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_document_text() from public, anon, authenticated;
