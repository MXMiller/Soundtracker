-- Store item-level soundtrack changes so the contributions page can explain
-- what each collaborator changed.

alter table public.soundtracker_activity
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.soundtracker_activity
  drop constraint if exists soundtracker_activity_activity_type_check;
alter table public.soundtracker_activity
  add constraint soundtracker_activity_activity_type_check
  check (activity_type in ('soundtrack_published', 'soundtrack_updated', 'entity_added', 'entity_edited', 'entity_deleted'));

create or replace function public.soundtracker_track_document_activity()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  item_key text;
  old_entities jsonb;
  new_entities jsonb;
  old_entity jsonb;
  new_entity jsonb;
  entity_kind text;
  event_kind text;
  changed_entities integer := 0;
begin
  if tg_op = 'INSERT' then
    if new.visibility in ('public', 'open') then
      insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
      values (auth.uid(), new.id, 'soundtrack_published', '{}'::jsonb);
    end if;
    return new;
  end if;

  if old.visibility not in ('public', 'open') and new.visibility in ('public', 'open') then
    insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
    values (auth.uid(), new.id, 'soundtrack_published', '{}'::jsonb);
    return new;
  end if;

  if new.payload is not distinct from old.payload then
    return new;
  end if;

  foreach item_key in array array['storyItems', 'leitmotifs', 'tracks'] loop
    old_entities := case when jsonb_typeof(old.payload -> item_key) = 'array' then old.payload -> item_key else '[]'::jsonb end;
    new_entities := case when jsonb_typeof(new.payload -> item_key) = 'array' then new.payload -> item_key else '[]'::jsonb end;

    for new_entity in select entity from jsonb_array_elements(new_entities) as elements(entity) loop
      select entity into old_entity
      from jsonb_array_elements(old_entities) as elements(entity)
      where entity ->> 'id' = new_entity ->> 'id'
      limit 1;

      if old_entity is null then
        event_kind := 'entity_added';
      elsif old_entity is distinct from new_entity then
        event_kind := 'entity_edited';
      else
        continue;
      end if;

      entity_kind := case item_key
        when 'storyItems' then case lower(coalesce(new_entity ->> 'type', 'story item')) when 'other' then 'story item' else lower(coalesce(new_entity ->> 'type', 'story item')) end
        when 'leitmotifs' then 'leitmotif'
        else 'track'
      end;
      insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
      values (
        auth.uid(), new.id, event_kind,
        jsonb_build_object('entity_type', entity_kind, 'entity_name', coalesce(new_entity ->> 'name', 'Untitled'))
      );
      changed_entities := changed_entities + 1;
      old_entity := null;
    end loop;

    for old_entity in select entity from jsonb_array_elements(old_entities) as elements(entity) loop
      if not exists (
        select 1 from jsonb_array_elements(new_entities) as elements(entity)
        where entity ->> 'id' = old_entity ->> 'id'
      ) then
        entity_kind := case item_key
          when 'storyItems' then case lower(coalesce(old_entity ->> 'type', 'story item')) when 'other' then 'story item' else lower(coalesce(old_entity ->> 'type', 'story item')) end
          when 'leitmotifs' then 'leitmotif'
          else 'track'
        end;
        insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
        values (
          auth.uid(), new.id, 'entity_deleted',
          jsonb_build_object('entity_type', entity_kind, 'entity_name', coalesce(old_entity ->> 'name', 'Untitled'))
        );
        changed_entities := changed_entities + 1;
      end if;
    end loop;
  end loop;

  if changed_entities = 0 and not exists (
    select 1 from public.soundtracker_activity activity
    where activity.soundtrack_id = new.id
      and activity.actor_id = auth.uid()
      and activity.created_at > now() - interval '15 minutes'
  ) then
    insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
    values (auth.uid(), new.id, 'soundtrack_updated', '{}'::jsonb);
  end if;

  return new;
end;
$$;
