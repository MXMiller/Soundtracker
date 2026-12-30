-- Only recheck text that changed. Removing or rearranging existing content
-- must remain possible when a blocked term was added after it was saved.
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
begin
  if new_value is not distinct from old_value or new_value is null then
    return;
  end if;

  if jsonb_typeof(new_value) = 'object' then
    for object_key, child_value in select key, value from jsonb_each(new_value) loop
      -- Match the reference fields excluded by the full document check.
      if lower(object_key) ~ '(url|path|file_path|file_data|(^|_)id$|color$)' then
        continue;
      end if;
      perform public.soundtracker_check_document_text_changes(child_value, old_value -> object_key);
    end loop;
  elsif jsonb_typeof(new_value) = 'array' then
    for child_value, item_index in
      select value, ordinality from jsonb_array_elements(new_value) with ordinality
    loop
      old_child := null;
      if jsonb_typeof(old_value) = 'array' then
        if jsonb_typeof(child_value) = 'object' and child_value ? 'id' then
          select value into old_child from jsonb_array_elements(old_value)
          where value ->> 'id' = child_value ->> 'id' limit 1;
        else
          select value into old_child from jsonb_array_elements(old_value)
          where value = child_value limit 1;
          if old_child is null and jsonb_typeof(child_value) = 'object' then
            old_child := old_value -> (item_index::integer - 1);
          end if;
        end if;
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
    perform public.soundtracker_check_document_text(new.payload);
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

revoke all on function public.soundtracker_check_document_text_changes(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.soundtracker_moderate_document_text() from public, anon, authenticated;
