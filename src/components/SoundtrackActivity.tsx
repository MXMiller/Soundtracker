import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/supabase";

type Activity = { id: string; actor_id: string | null; activity_type: string; created_at: string };
export default function SoundtrackActivity({ soundtrackId, profiles, signedIn }:{ soundtrackId:string; profiles:UserProfile[]; signedIn:boolean }) {
  const [events, setEvents] = useState<Activity[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void supabase.from("soundtracker_activity").select("id, actor_id, activity_type, created_at").eq("soundtrack_id", soundtrackId).order("created_at", { ascending: false }).limit(8)
      .then(({ data }) => { if (!cancelled) setEvents((data || []) as Activity[]); });
    return () => { cancelled = true; };
  }, [signedIn, soundtrackId]);
  if (!events.length) return null;
  return <section className="soundtrack-activity">
    <h2>Recent contributions</h2>
    {events.map((event) => <p key={event.id}><Clock3 size={13}/><strong>{profiles.find((profile) => profile.id === event.actor_id)?.username || "A collaborator"}</strong>{event.activity_type === "soundtrack_published" ? " published this soundtrack" : " updated this soundtrack"}<time>{new Date(event.created_at).toLocaleString()}</time></p>)}
  </section>;
}
