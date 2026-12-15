import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { Soundtrack, SoundtrackEntity, SoundtrackSection } from "../types";
import type { UserProfile } from "../types/supabase";

type Activity = {
  id: string;
  actor_id: string | null;
  activity_type: string;
  metadata: Record<string, string> | null;
  created_at: string;
};

export function activityAction(activityType: string) {
  if (activityType === "entity_added") return "added";
  if (activityType === "entity_edited") return "edited";
  if (activityType === "entity_deleted") return "deleted";
  if (activityType === "soundtrack_published") return "created";
  return "updated";
}

export function activityItemType(event: Pick<Activity, "activity_type" | "metadata">) {
  if (event.activity_type.startsWith("soundtrack_")) return "soundtrack";
  return event.metadata?.entity_type || "soundtrack item";
}

export function activityItemName(event: Pick<Activity, "activity_type" | "metadata">, soundtrackName: string) {
  const metadata = event.metadata || {};
  return metadata.entity_name || soundtrackName;
}

export function activityChangeSummary(event: Pick<Activity, "activity_type" | "metadata">) {
  if (event.activity_type !== "soundtrack_updated") return "";

  const metadata = event.metadata || {};
  const fields = (metadata.changed_fields || "").split(",").filter(Boolean);
  const playlistChanges = (metadata.playlist_changes || "")
    .split("; ")
    .filter(Boolean);
  const changes: string[] = [];

  if (fields.length) {
    const fieldList = fields.length > 1
      ? `${fields.slice(0, -1).join(", ")}, and ${fields[fields.length - 1]}`
      : fields[0];
    changes.push(`changed ${fieldList}`);
  }
  changes.push(...playlistChanges);

  return changes.length ? ` — ${changes.join("; ")}` : "";
}

export function activityItemWasDeleted(
  event: Pick<Activity, "activity_type" | "metadata">,
  events: Array<Pick<Activity, "activity_type" | "metadata">>,
) {
  if (activityItemType(event) === "soundtrack") return false;
  return events.some((candidate) => {
    if (candidate.activity_type !== "entity_deleted") return false;
    const itemId = event.metadata?.entity_id;
    const deletedId = candidate.metadata?.entity_id;
    if (itemId && deletedId) return itemId === deletedId;
    return Boolean(event.metadata?.entity_name)
      && event.metadata?.entity_name === candidate.metadata?.entity_name
      && event.metadata?.entity_type?.toLowerCase() === candidate.metadata?.entity_type?.toLowerCase();
  });
}

export default function SoundtrackActivity({ soundtrack, profiles, signedIn, offlineMode = false, onOpenEntity, onChangeSection, onNotify }:{ soundtrack:Soundtrack; profiles:UserProfile[]; signedIn:boolean; offlineMode?: boolean; onOpenEntity:(entity:SoundtrackEntity)=>void; onChangeSection:(section:SoundtrackSection)=>void; onNotify:(message:string)=>void }) {
  const [events, setEvents] = useState<Activity[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!signedIn) { setEvents([]); setLoaded(true); return; }
    let cancelled = false;
    setLoaded(false);
    void supabase.from("soundtracker_activity")
      .select("id, actor_id, activity_type, metadata, created_at")
      .eq("soundtrack_id", soundtrack.id)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => {
        if (cancelled) return;
        setEvents((data || []) as Activity[]);
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [signedIn, soundtrack.id]);

  function openActivityTarget(event: Activity) {
    const metadata = event.metadata || {};
    const itemType = activityItemType(event).toLowerCase();
    if (activityItemWasDeleted(event, events)) {
      onNotify("That item was deleted.");
      return;
    }
    if (itemType === "soundtrack") {
      onChangeSection("tracks");
      return;
    }
    const entity = [...soundtrack.storyItems, ...soundtrack.leitmotifs, ...soundtrack.tracks].find((item) =>
      metadata.entity_id ? item.id === metadata.entity_id : item.name === metadata.entity_name,
    );
    if (entity) onOpenEntity(entity);
    else onNotify("That item was deleted.");
  }

  return <section className="soundtrack-activity-page">
    {offlineMode ? <p className="social-empty">Contribution history is available for online soundtracks.</p> : !signedIn ? <p className="social-empty">Sign in to see soundtrack contributions.</p> : !loaded ? <p className="social-empty">Loading contributions…</p> : events.length ? <div className="social-list">
      {events.map((event) => {
        const username = profiles.find((profile) => profile.id === event.actor_id)?.username || "A collaborator";
        const itemType = activityItemType(event);
        const itemName = activityItemName(event, soundtrack.name);
        const itemLabel = <button className="social-notice-target inline" onClick={() => openActivityTarget(event)}>{itemName}</button>;
        return <article className="social-notice" key={event.id}>
          <Clock3 size={16}/>
          <div><strong>{username}</strong> {activityAction(event.activity_type)} the {itemType} {itemLabel}{activityChangeSummary(event)}<small>{new Date(event.created_at).toLocaleString()}</small></div>
        </article>;
      })}
    </div> : <p className="social-empty">Contributions will appear here as soundtrack items are added or edited.</p>}
  </section>;
}
