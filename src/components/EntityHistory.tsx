import { useEffect, useState } from "react";
import { ChevronDown, Clock3, History as HistoryIcon } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { SoundtrackEntity } from "../types";
import type { UserProfile } from "../types/supabase";
import { activityAction, activityItemType, activityItemWasDeleted } from "./SoundtrackActivity";

type ActivityRow = {
  id: string;
  actor_id: string | null;
  activity_type: string;
  metadata: Record<string, string> | null;
  created_at: string;
};

function activityEntityType(entity: SoundtrackEntity) {
  if ("type" in entity) return entity.type.toLowerCase() === "other" ? "story item" : entity.type.toLowerCase();
  return "storyItemIds" in entity ? "leitmotif" : "track";
}

export default function EntityHistory({
  soundtrackId,
  entity,
  profiles,
  signedIn,
  offlineMode,
  onSignIn,
  onNavigate,
  onNotify,
}: {
  soundtrackId: string;
  entity: SoundtrackEntity;
  profiles: UserProfile[];
  signedIn: boolean;
  offlineMode: boolean;
  onSignIn: () => void;
  onNavigate: (entity: SoundtrackEntity) => void;
  onNotify: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [events, setEvents] = useState<ActivityRow[]>([]);
  const [error, setError] = useState("");
  const entityType = activityEntityType(entity);

  useEffect(() => {
    if (!open || !signedIn || offlineMode || loaded) return;
    let cancelled = false;
    setError("");
    void supabase.from("soundtracker_activity")
      .select("id, actor_id, activity_type, metadata, created_at")
      .eq("soundtrack_id", soundtrackId)
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error: queryError }) => {
        if (cancelled) return;
        if (queryError) setError(queryError.message);
        const matchingEvents = ((data || []) as ActivityRow[]).filter((event) => {
          const metadata = event.metadata || {};
          if (metadata.entity_id) return metadata.entity_id === entity.id;
          return metadata.entity_name === entity.name && metadata.entity_type === entityType;
        });
        setEvents(matchingEvents);
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [entity.id, entity.name, entityType, loaded, offlineMode, open, signedIn, soundtrackId]);

  function toggleHistory() {
    if (offlineMode) {
      setOpen((value) => !value);
      setLoaded(true);
      setError("History is available for online soundtracks.");
      return;
    }
    if (!signedIn) {
      onSignIn();
      return;
    }
    setOpen((value) => !value);
  }

  return <section className="entity-history">
    <button type="button" className="entity-history-toggle" onClick={toggleHistory} aria-expanded={open}>
      <HistoryIcon size={16}/><span>{open ? "Hide item history" : "View item history"}</span><ChevronDown size={15} className={open ? "is-open" : ""}/>
    </button>
    {open && <div className="entity-history-content">
      {error ? <p className="social-empty" role="status">{error}</p> : !loaded ? <p className="social-empty">Loading history…</p> : events.length ? <div className="entity-history-list">
        {events.map((event) => {
          const username = profiles.find((profile) => profile.id === event.actor_id)?.username || "A collaborator";
          const itemLabel = <button className="social-notice-target inline" onClick={() => {
            if (activityItemWasDeleted(event, events)) onNotify("That item was deleted.");
            else onNavigate(entity);
          }}>{entity.name}</button>;
          return <article className="entity-history-entry" key={event.id}>
            <Clock3 size={14}/><p><strong>{username}</strong> {activityAction(event.activity_type)} the {activityItemType(event)} {itemLabel}<time>{new Date(event.created_at).toLocaleString()}</time></p>
          </article>;
        })}
      </div> : <p className="social-empty">No history is available for this item yet.</p>}
    </div>}
  </section>;
}
