-- Record user-visible soundtrack field changes separately from item changes.

create or replace function public.soundtracker_track_document_activity()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  item_key text;
  field_key text;
  field_label text;
  old_entities jsonb;
  new_entities jsonb;
  old_entity jsonb;
  new_entity jsonb;
  old_playlist_links jsonb;
  new_playlist_links jsonb;
  entity_kind text;
  event_kind text;
  changed_entities integer := 0;
  added_playlist_count integer := 0;
  removed_playlist_count integer := 0;
  changed_fields text[] := '{}'::text[];
  playlist_changes text[] := '{}'::text[];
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

  if new.payload is not distinct from old.payload and new.visibility is not distinct from old.visibility then
    return new;
  end if;

  if new.payload is distinct from old.payload then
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
          jsonb_build_object('entity_id', new_entity ->> 'id', 'entity_type', entity_kind, 'entity_name', coalesce(new_entity ->> 'name', 'Untitled'))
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
            jsonb_build_object('entity_id', old_entity ->> 'id', 'entity_type', entity_kind, 'entity_name', coalesce(old_entity ->> 'name', 'Untitled'))
          );
          changed_entities := changed_entities + 1;
        end if;
      end loop;
    end loop;

    for field_key, field_label in
      select changed_field.key, changed_field.label
      from (values
        ('name', 'name'),
        ('composers', 'composers'),
        ('description', 'description'),
        ('nameColor', 'name color'),
        ('tags', 'tags'),
        ('genreTags', 'genre tags'),
        ('mediumTags', 'medium tags'),
        ('moodTags', 'mood tags'),
        ('projectStatus', 'project status'),
        ('listeningUrl', 'listening link'),
        ('commentsEnabled', 'comment settings'),
        ('albums', 'album details')
      ) as changed_field(key, label)
    loop
      if old.payload -> field_key is distinct from new.payload -> field_key then
        changed_fields := array_append(changed_fields, field_label);
      end if;
    end loop;
  end if;

  if new.name is distinct from old.name and not ('name' = any(changed_fields)) then
    changed_fields := array_append(changed_fields, 'name');
  end if;
  if new.visibility is distinct from old.visibility then
    changed_fields := array_append(changed_fields, 'visibility');
  end if;

  old_playlist_links := case when jsonb_typeof(old.payload -> 'playlistLinks') = 'array' then old.payload -> 'playlistLinks' else '[]'::jsonb end;
  new_playlist_links := case when jsonb_typeof(new.payload -> 'playlistLinks') = 'array' then new.payload -> 'playlistLinks' else '[]'::jsonb end;

  select count(*) into added_playlist_count
  from (
    select distinct value from jsonb_array_elements_text(new_playlist_links) as link(value)
    except
    select distinct value from jsonb_array_elements_text(old_playlist_links) as link(value)
  ) added;

  select count(*) into removed_playlist_count
  from (
    select distinct value from jsonb_array_elements_text(old_playlist_links) as link(value)
    except
    select distinct value from jsonb_array_elements_text(new_playlist_links) as link(value)
  ) removed;

  if added_playlist_count = 1 then
    playlist_changes := array_append(playlist_changes, 'added a playlist');
  elsif added_playlist_count > 1 then
    playlist_changes := array_append(playlist_changes, 'added ' || added_playlist_count || ' playlists');
  end if;
  if removed_playlist_count = 1 then
    playlist_changes := array_append(playlist_changes, 'removed a playlist');
  elsif removed_playlist_count > 1 then
    playlist_changes := array_append(playlist_changes, 'removed ' || removed_playlist_count || ' playlists');
  end if;

  if cardinality(changed_fields) > 0 or cardinality(playlist_changes) > 0 then
    insert into public.soundtracker_activity (actor_id, soundtrack_id, activity_type, metadata)
    values (
      auth.uid(), new.id, 'soundtrack_updated',
      jsonb_build_object(
        'changed_fields', array_to_string(changed_fields, ','),
        'playlist_changes', array_to_string(playlist_changes, '; ')
      )
    );
  end if;

  return new;
end;
$$;

drop trigger if exists soundtracker_document_activity on public.soundtracker_soundtrack_documents;
create trigger soundtracker_document_activity
after insert or update of name, payload, visibility on public.soundtracker_soundtrack_documents
for each row execute function public.soundtracker_track_document_activity();
