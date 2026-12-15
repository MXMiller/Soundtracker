import { useEffect, useState } from "react";
import { Bell, Check, Flag, MessageCircle, Plus, Search, Send, ShieldAlert, Trash2, Users, X } from "lucide-react";
import type { Soundtrack, SoundtrackEntity, SoundtrackSection } from "../types";
import type { UserProfile } from "../types/supabase";
import { supabase } from "../lib/supabase";
import { activityAction, activityChangeSummary, activityItemName, activityItemType, activityItemWasDeleted } from "../components/SoundtrackActivity";

export type SocialPageKind = "following" | "notifications" | "messages" | "moderation";
type Notice = { id: string; actor_id: string | null; notification_type: string; soundtrack_id: string | null; metadata?: Record<string, unknown>; created_at: string; read_at: string | null };
type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type Report = { id: string; reporter_id: string; target_type: string; target_id: string; reason: string; details: string; status: string; created_at: string };
type ModerationTerm = { id: string; term: string; created_at: string };
type ReportComment = { id: string; soundtrack_id: string; entity_id: string | null; entity_type: string | null; author_id: string; body: string };
type ReportMessage = { id: string; sender_id: string; recipient_id: string; body: string };
type ReportedTarget = ReportComment | ReportMessage;
type Activity = { id: string; actor_id: string | null; soundtrack_id: string; activity_type: string; metadata: Record<string, string> | null; created_at: string };
const FEED_ACTIVITY_TYPES = ["soundtrack_published", "soundtrack_updated", "entity_added", "entity_deleted"];

export default function SocialPage({
  kind, userId, profiles, followedIds, soundtracks, favoriteIds, initialContactId, isModerator = false, onOpenSoundtrack, onOpenEntity, onOpenProfile, onReport, onRespondFollowRequest, onNotify,
}: {
  kind: SocialPageKind;
  userId: string;
  profiles: UserProfile[];
  followedIds: string[];
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  onReport: (targetType: "user" | "soundtrack" | "comment" | "message", targetId: string) => void;
  initialContactId?: string;
  isModerator?: boolean;
  onOpenSoundtrack: (soundtrack: Soundtrack, section?: SoundtrackSection) => void;
  onOpenEntity: (soundtrack: Soundtrack, entity: SoundtrackEntity) => void;
  onNotify: (message: string) => void;
  onOpenProfile: (userId: string) => void;
  onRespondFollowRequest: (actorId: string, accept: boolean) => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [moderationTerms, setModerationTerms] = useState<ModerationTerm[]>([]);
  const [reportedTargets, setReportedTargets] = useState<Record<string, ReportedTarget | null>>({});
  const [blockedTermsExpanded, setBlockedTermsExpanded] = useState(false);
  const [revealedModerationTermIds, setRevealedModerationTermIds] = useState<Set<string>>(() => new Set());
  const [newModerationTerm, setNewModerationTerm] = useState("");
  const [activities, setActivities] = useState<Activity[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const followedActivity = activities.filter((activity) =>
    ((activity.actor_id && followedIds.includes(activity.actor_id)) || favoriteIds.includes(activity.soundtrack_id))
      && FEED_ACTIVITY_TYPES.includes(activity.activity_type),
  ).filter((activity) => soundtracks.some((soundtrack) => soundtrack.id === activity.soundtrack_id));
  const conversationIds = [...new Set(messages.flatMap((message) => [message.sender_id, message.recipient_id]).filter((id) => id !== userId))];
  const conversations = conversationIds.map((id) => profiles.find((profile) => profile.id === id)).filter((profile): profile is UserProfile => Boolean(profile));
  const searchResults = search.trim().length >= 2
    ? profiles.filter((profile) => profile.id !== userId && profile.username.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 20)
    : [];

  useEffect(() => { window.scrollTo(0, 0); }, [kind]);

  useEffect(() => {
    if (kind === "following") {
      if (!followedIds.length && !favoriteIds.length) {
        setActivities([]);
      } else {
        void supabase.from("soundtracker_activity").select("id, actor_id, soundtrack_id, activity_type, metadata, created_at")
          .in("activity_type", FEED_ACTIVITY_TYPES)
          .order("created_at", { ascending: false }).limit(500)
          .then(({ data }) => setActivities((data || []) as Activity[]));
      }
    }
    if (kind === "notifications") {
      void supabase.from("soundtracker_notifications").select("id, actor_id, notification_type, soundtrack_id, metadata, created_at, read_at")
        .order("created_at", { ascending: false }).limit(100).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          setNotices((data || []) as Notice[]);
        });
    }
    if (kind === "messages") {
      void supabase.from("soundtracker_direct_messages").select("id, sender_id, recipient_id, body, created_at, read_at")
        .order("created_at", { ascending: true }).limit(500).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          const rows = (data || []) as Message[];
          setMessages(rows);
          const unreadIncoming = rows.filter((row) => row.recipient_id === userId && !row.read_at).map((row) => row.id);
          if (unreadIncoming.length) {
            const readAt = new Date().toISOString();
            void supabase.from("soundtracker_direct_messages").update({ read_at: readAt }).in("id", unreadIncoming);
            setMessages(rows.map((row) => unreadIncoming.includes(row.id) ? { ...row, read_at: readAt } : row));
          }
          setSelectedUserId(initialContactId || "");
        });
    }
    if (kind === "moderation" && isModerator) {
      void supabase.from("soundtracker_content_reports").select("id, reporter_id, target_type, target_id, reason, details, status, created_at")
        .order("created_at", { ascending: false }).limit(250).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          const rows = (data || []) as Report[];
          setReports(rows);
          const commentIds = [...new Set(rows.filter((row) => row.target_type === "comment").map((row) => row.target_id))];
          const messageIds = [...new Set(rows.filter((row) => row.target_type === "message").map((row) => row.target_id))];
          void Promise.all([
            commentIds.length ? supabase.from("soundtracker_comments").select("id, soundtrack_id, entity_id, entity_type, author_id, body").in("id", commentIds) : Promise.resolve({ data: [] }),
            messageIds.length ? supabase.from("soundtracker_direct_messages").select("id, sender_id, recipient_id, body").in("id", messageIds) : Promise.resolve({ data: [] }),
          ]).then(([comments, messages]) => {
            const targets: Record<string, ReportedTarget | null> = {};
            for (const id of commentIds) targets[`comment:${id}`] = ((comments.data || []) as ReportComment[]).find((item) => item.id === id) || null;
            for (const id of messageIds) targets[`message:${id}`] = ((messages.data || []) as ReportMessage[]).find((item) => item.id === id) || null;
            setReportedTargets(targets);
          });
        });
      void supabase.from("soundtracker_moderation_terms").select("id, term, created_at")
        .order("term", { ascending: true }).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          setModerationTerms((data || []) as ModerationTerm[]);
        });
    }
  }, [kind, userId, initialContactId, isModerator, followedIds.join(","), favoriteIds.join(",")]);

  useEffect(() => {
    if (kind === "messages") setSelectedUserId(initialContactId || "");
  }, [kind, initialContactId]);

  useEffect(() => {
    if (kind !== "notifications") return;
    const unread = notices.filter((notice) => !notice.read_at).map((notice) => notice.id);
    if (!unread.length) return;
    void supabase.from("soundtracker_notifications").update({ read_at: new Date().toISOString() }).in("id", unread);
    setNotices((all) => all.map((notice) => ({ ...notice, read_at: notice.read_at || new Date().toISOString() })));
  }, [kind, notices.length]);

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedUserId || !draft.trim()) return;
    setBusy(true); setError("");
    const { data, error: insertError } = await supabase.from("soundtracker_direct_messages")
      .insert({ sender_id: userId, recipient_id: selectedUserId, body: draft.trim() })
      .select("id, sender_id, recipient_id, body, created_at, read_at").single();
    if (insertError) setError(insertError.message);
    else { setMessages((all) => [...all, data as Message]); setDraft(""); }
    setBusy(false);
  }

  async function updateReportStatus(report: Report, status: "reviewing" | "resolved" | "dismissed") {
    const { error: updateError } = await supabase.from("soundtracker_content_reports").update({ status }).eq("id", report.id);
    if (updateError) setError(updateError.message);
    else setReports((all) => all.map((row) => row.id === report.id ? { ...row, status } : row));
  }

  async function removeReportedContent(report: Report) {
    const table = report.target_type === "message" ? "soundtracker_direct_messages" : "soundtracker_comments";
    const { error: removeError } = await supabase.from(table).delete().eq("id", report.target_id);
    if (removeError) setError(removeError.message);
    else await updateReportStatus(report, "resolved");
  }

  async function addModerationTerm(event: React.FormEvent) {
    event.preventDefault();
    const term = newModerationTerm.trim();
    if (!term) return;
    setBusy(true);
    setError("");
    const { data, error: insertError } = await supabase.from("soundtracker_moderation_terms")
      .insert({ term, created_by: userId })
      .select("id, term, created_at")
      .single();
    if (insertError) setError(insertError.message.includes("duplicate") ? "That word or phrase is already on the list." : insertError.message);
    else {
      setModerationTerms((all) => [...all, data as ModerationTerm].sort((a, b) => a.term.localeCompare(b.term)));
      setNewModerationTerm("");
    }
    setBusy(false);
  }

  async function removeModerationTerm(term: ModerationTerm) {
    const { error: deleteError } = await supabase.from("soundtracker_moderation_terms").delete().eq("id", term.id);
    if (deleteError) setError(deleteError.message);
    else {
      setModerationTerms((all) => all.filter((item) => item.id !== term.id));
      setRevealedModerationTermIds((all) => { const next = new Set(all); next.delete(term.id); return next; });
    }
  }

  const title = kind === "following" ? "Following" : kind === "notifications" ? "Notifications" : kind === "messages" ? "Messages" : "Moderation";
  const icon = kind === "following" ? <Users size={19} /> : kind === "notifications" ? <Bell size={19} /> : kind === "messages" ? <MessageCircle size={19} /> : <Flag size={19} />;
  return <div className="content library-page social-page">
    <div className="welcome-row"><div><h1>{title}</h1><p>{kind === "following" ? "Updates from people and soundtracks you follow." : kind === "notifications" ? "Follows, comments, soundtrack shares, and messages." : kind === "moderation" ? "Review reports and manage blocked words and phrases." : "Private conversations with other Soundtracker users."}</p></div></div>
    {kind === "following" && <section className="following-feed-section">
      <div className="section-toolbar"><div className="list-title"><h2>Following feed</h2></div><span>{followedActivity.length} updates</span></div>
      {followedActivity.length ? <div className="social-list">{followedActivity.map((activity) => {
        const soundtrack = soundtracks.find((item) => item.id === activity.soundtrack_id);
        if (!soundtrack) return null;
        const actor = profiles.find((profile) => profile.id === activity.actor_id)?.username || soundtrack.ownerName;
        const itemType = activityItemType(activity);
        const itemName = activityItemName(activity, soundtrack.name);
        const fallbackSection: SoundtrackSection = itemType === "leitmotif" ? "motifs" : itemType === "track" ? "tracks" : itemType === "soundtrack" ? "tracks" : "story";
        const entity = itemType === "soundtrack" ? null : [...soundtrack.storyItems, ...soundtrack.leitmotifs, ...soundtrack.tracks].find((item) =>
          activity.metadata?.entity_id ? item.id === activity.metadata.entity_id : item.name === activity.metadata?.entity_name,
        );
        const itemLabel = <button className="social-notice-target inline" onClick={() => {
          if (activityItemWasDeleted(activity, activities) || (itemType !== "soundtrack" && !entity)) onNotify("That item was deleted.");
          else if (entity) onOpenEntity(soundtrack, entity);
          else onOpenSoundtrack(soundtrack, fallbackSection);
        }}>{itemName}</button>;
        return <div className="social-notice" key={activity.id}><Users size={17}/><div><button onClick={() => activity.actor_id && onOpenProfile(activity.actor_id)}>{actor}</button> {activityAction(activity.activity_type)} the {itemType} {itemLabel}{activityChangeSummary(activity)}<small>{new Date(activity.created_at).toLocaleString()}</small></div></div>;
      })}</div> : <p className="social-empty">Updates from people you follow and soundtracks you’ve favorited will appear here.</p>}
    </section>}
    {kind === "notifications" && <div className="social-list">{notices.length ? notices.map((notice) => {
      const actor = profiles.find((profile) => profile.id === notice.actor_id)?.username || "A Soundtracker user";
      const soundtrack = soundtracks.find((item) => item.id === notice.soundtrack_id);
      const message = notice.notification_type === "follow" ? "started following you" : notice.notification_type === "follow_request" ? "requested to follow you" : notice.notification_type === "follow_accepted" ? "accepted your follow request" : notice.notification_type === "follow_request_closed" ? "follow request was declined" : notice.notification_type === "comment" ? `commented on ${soundtrack?.name || "your soundtrack"}` : notice.notification_type === "mention" ? `mentioned you in ${soundtrack?.name || "a soundtrack"}` : notice.notification_type === "share" ? `shared ${soundtrack?.name || "a soundtrack"} with you` : "sent you a message";
      const canRespond = notice.notification_type === "follow_request" && notice.actor_id;
      return <div className="social-notice" key={notice.id}>{icon}<div><button onClick={() => notice.actor_id && onOpenProfile(notice.actor_id)}>{actor}</button> {message}{soundtrack && <button className="social-notice-target" onClick={() => onOpenSoundtrack(soundtrack)}>Open soundtrack</button>}{canRespond && <div className="follow-request-actions"><button className="button button-primary" onClick={() => { onRespondFollowRequest(notice.actor_id!, true); setNotices((all) => all.map((row) => row.id === notice.id ? { ...row, notification_type: "follow_accepted" } : row)); }}><Check size={14}/> Accept</button><button className="button button-outline" onClick={() => { onRespondFollowRequest(notice.actor_id!, false); setNotices((all) => all.map((row) => row.id === notice.id ? { ...row, notification_type: "follow_request_closed" } : row)); }}><X size={14}/> Decline</button></div>}<small>{new Date(notice.created_at).toLocaleString()}</small></div></div>;
    }) : <p className="social-empty">You’re all caught up. Notifications will appear here.</p>}</div>}
    {kind === "messages" && <div className="messages-layout">
      <aside className="messages-contacts"><button className="button button-outline start-conversation-button" onClick={() => { setSearchOpen((open) => !open); setSearch(""); }}><Plus size={15}/>{searchOpen ? "Close search" : "Start a conversation"}</button>{searchOpen && <div className="message-user-search"><label className="field"><span>Search for a user</span><div className="search-input-wrap"><Search size={15}/><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Enter a username" /></div></label>{search.trim().length >= 2 ? searchResults.length ? searchResults.map((profile) => <button key={profile.id} className="message-search-result" onClick={() => { setSelectedUserId(profile.id); setSearchOpen(false); setSearch(""); }}><span className="social-avatar">{profile.username.slice(0, 2).toUpperCase()}</span>{profile.username}</button>) : <p className="social-empty">No users match that search.</p> : <p className="social-empty"></p>}</div>}<div className="message-conversation-list">{conversations.map((profile) => <button key={profile.id} className={selectedUserId === profile.id ? "selected" : ""} onClick={() => setSelectedUserId(profile.id)}><span className="social-avatar">{profile.username.slice(0, 2).toUpperCase()}</span>{profile.username}</button>)}</div></aside>
      <section className="message-thread">{selectedUserId ? <><h2>{profiles.find((profile) => profile.id === selectedUserId)?.username || "Conversation"}</h2><div className="message-list">{messages.filter((message) => message.sender_id === selectedUserId || message.recipient_id === selectedUserId).map((message) => <p className={message.sender_id === userId ? "mine" : ""} key={message.id}>{message.body}<small>{new Date(message.created_at).toLocaleString()}</small>{message.sender_id !== userId && <button className="message-report" onClick={() => onReport("message", message.id)}>Report</button>}</p>)}</div><form onSubmit={sendMessage}><input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message" /><button className="button button-primary" disabled={busy || !draft.trim()}><Send size={15} /> Send</button></form></> : <div className="messages-empty-state"><MessageCircle size={28}/><h2>{conversations.length ? "Choose a conversation" : "No conversations yet"}</h2><p>{conversations.length ? "Select a conversation or start a new one." : "Start a conversation by searching for a Soundtracker user."}</p><button className="button button-primary" onClick={() => { setSearchOpen(true); setSearch(""); }}><Plus size={15}/> Start a conversation</button></div>}</section>
    </div>}
    {kind === "moderation" && (isModerator ? <>
      <section className="blocked-terms-panel">
        <div className="section-toolbar"><div className="list-title"><h2><ShieldAlert size={18}/> Blocked words and phrases</h2></div><span>{moderationTerms.length} terms</span></div>
        <p className="blocked-terms-help">New comments, messages, profile names and descriptions, and soundtrack text containing a listed term will be rejected, even inside a longer word. Matching catches spaced or repeated letters, symbol masking, and common lookalike substitutions such as 5 for s, 1 for l, and v for u.</p>
        <form className="blocked-term-form" onSubmit={(event) => void addModerationTerm(event)}>
          <input value={newModerationTerm} onChange={(event) => setNewModerationTerm(event.target.value)} minLength={2} maxLength={100} placeholder="Add a blocked word or phrase" aria-label="Blocked word or phrase" />
          <button className="button button-primary" type="submit" disabled={busy || !newModerationTerm.trim()}><Plus size={15}/> Add term</button>
        </form>
        {moderationTerms.length ? <>
          <button type="button" className="blocked-term-toggle" aria-expanded={blockedTermsExpanded} onClick={() => setBlockedTermsExpanded((expanded) => !expanded)}>
            {blockedTermsExpanded ? "Hide blocked words" : "Show blocked words"} ({moderationTerms.length})
          </button>
          {blockedTermsExpanded && <ul className="blocked-term-list">{moderationTerms.map((term) => {
            const revealed = revealedModerationTermIds.has(term.id);
            return <li key={term.id}>
              <button type="button" className="blocked-term-reveal" aria-label={revealed ? "Hide blocked term" : "Reveal blocked term"} onClick={() => setRevealedModerationTermIds((all) => { const next = new Set(all); revealed ? next.delete(term.id) : next.add(term.id); return next; })}>
                {revealed ? term.term : "••••••"}
              </button>
              <button type="button" className="icon-button" aria-label="Remove blocked term" title="Remove blocked term" onClick={() => void removeModerationTerm(term)}><Trash2 size={15}/></button>
            </li>;
          })}</ul>}
        </> : <p className="social-empty">No blocked terms have been added yet. Add terms above to start filtering content.</p>}
      </section>
      <section className="moderation-queue">
        <div className="section-toolbar"><div className="list-title"><h2>Reports</h2></div><span>{reports.length} reports</span></div>
        {reports.length ? reports.map((report) => {
          const target = reportedTargets[`${report.target_type}:${report.target_id}`];
          const soundtrack = report.target_type === "soundtrack"
            ? soundtracks.find((item) => item.id === report.target_id)
            : report.target_type === "comment" && target && "soundtrack_id" in target
              ? soundtracks.find((item) => item.id === target.soundtrack_id)
              : undefined;
          const profile = report.target_type === "user" ? profiles.find((item) => item.id === report.target_id) : undefined;
          const targetEntity = target && "entity_id" in target && target.entity_id && soundtrack
            ? [...soundtrack.storyItems, ...soundtrack.leitmotifs, ...soundtrack.tracks].find((item) => item.id === target.entity_id)
            : undefined;
          const messageSender = target && "sender_id" in target ? profiles.find((item) => item.id === target.sender_id) : undefined;
          const messageRecipient = target && "recipient_id" in target ? profiles.find((item) => item.id === target.recipient_id) : undefined;
          return <article className="moderation-report" key={report.id}>
            <div className="moderation-report-heading"><strong>{report.target_type} report</strong><span>{report.status}</span><small>{new Date(report.created_at).toLocaleString()}</small></div>
            <p><b>Reason:</b> {report.reason}</p>
            {report.details && <p><b>Details:</b> {report.details}</p>}
            {report.target_type === "user" && <p className="moderation-reported-target"><b>Reported user:</b> {profile ? <button className="social-notice-target inline" onClick={() => onOpenProfile(profile.id)}>{profile.username} · Open profile</button> : "User profile unavailable"}</p>}
            {report.target_type === "soundtrack" && <p className="moderation-reported-target"><b>Reported soundtrack:</b> {soundtrack ? <button className="social-notice-target inline" onClick={() => onOpenSoundtrack(soundtrack)}>{soundtrack.name} · Open soundtrack</button> : "Soundtrack unavailable"}</p>}
            {report.target_type === "comment" && <div className="moderation-target-content"><b>Reported comment:</b><blockquote>{target && "body" in target ? target.body : "Comment unavailable or deleted"}</blockquote>{target && "author_id" in target && <small>By {profiles.find((item) => item.id === target.author_id)?.username || "a user"}</small>}{soundtrack && <button className="social-notice-target inline" onClick={() => targetEntity ? onOpenEntity(soundtrack, targetEntity) : onOpenSoundtrack(soundtrack)}>{targetEntity ? `Open ${targetEntity.name}` : `Open ${soundtrack.name}`}</button>}</div>}
            {report.target_type === "message" && <div className="moderation-target-content"><b>Reported message:</b><blockquote>{target && "body" in target ? target.body : "Message unavailable or deleted"}</blockquote>{target && "sender_id" in target && <small>From {messageSender?.username || "a user"} to {messageRecipient?.username || "a user"}</small>}</div>}
            <small>Submitted by {profiles.find((item) => item.id === report.reporter_id)?.username || "a user"}</small>
            <div className="moderation-actions">{(report.target_type === "comment" || report.target_type === "message") && <button onClick={() => void removeReportedContent(report)}>Remove {report.target_type}</button>}<button onClick={() => void updateReportStatus(report, "reviewing")}>Mark reviewing</button><button onClick={() => void updateReportStatus(report, "resolved")}>Resolve</button><button onClick={() => void updateReportStatus(report, "dismissed")}>Dismiss</button></div>
          </article>;
        }) : <p className="social-empty">No reports have been submitted.</p>}
      </section>
    </> : <p className="social-empty">This page is available to Soundtracker moderators.</p>)}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
