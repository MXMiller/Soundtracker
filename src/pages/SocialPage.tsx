import { useEffect, useMemo, useState } from "react";
import { Bell, MessageCircle, Send, Users } from "lucide-react";
import type { Soundtrack } from "../types";
import type { UserProfile } from "../types/supabase";
import { supabase } from "../lib/supabase";
import { SoundtrackCard } from "../components/EntityCards";

export type SocialPageKind = "following" | "notifications" | "messages" | "moderation";
type Notice = { id: string; actor_id: string | null; notification_type: string; soundtrack_id: string | null; created_at: string; read_at: string | null };
type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type Report = { id: string; reporter_id: string; target_type: string; target_id: string; reason: string; details: string; status: string; created_at: string };
type Activity = { id: string; actor_id: string | null; soundtrack_id: string; activity_type: string; created_at: string };

export default function SocialPage({
  kind, userId, profiles, followedIds, soundtracks, favoriteIds, onFavorite, initialContactId, isModerator = false, onOpenSoundtrack, onOpenProfile, onReport,
}: {
  kind: SocialPageKind;
  userId: string;
  profiles: UserProfile[];
  followedIds: string[];
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  onFavorite: (soundtrack: Soundtrack) => void;
  onReport: (targetType: "user" | "soundtrack" | "comment" | "message", targetId: string) => void;
  initialContactId?: string;
  isModerator?: boolean;
  onOpenSoundtrack: (soundtrack: Soundtrack) => void;
  onOpenProfile: (userId: string) => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const followedProfiles = profiles.filter((profile) => followedIds.includes(profile.id));
  const feed = useMemo(() => soundtracks.filter((item) => followedIds.includes(item.ownerId) && item.visibility !== "private")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [followedIds, soundtracks]);
  const followedActivity = activities.filter((activity) => activity.actor_id && followedIds.includes(activity.actor_id));
  const contacts = profiles.filter((profile) => profile.id !== userId && !followedIds.includes(profile.id))
    .filter((profile) => profile.username.toLowerCase().includes(search.toLowerCase()));

  useEffect(() => { window.scrollTo(0, 0); }, [kind]);

  useEffect(() => {
    if (kind === "following") {
      void supabase.from("soundtracker_activity").select("id, actor_id, soundtrack_id, activity_type, created_at")
        .order("created_at", { ascending: false }).limit(100)
        .then(({ data }) => setActivities((data || []) as Activity[]));
    }
    if (kind === "notifications") {
      void supabase.from("soundtracker_notifications").select("id, actor_id, notification_type, soundtrack_id, created_at, read_at")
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
          const firstContact = rows.find((row) => row.sender_id !== userId)?.sender_id || rows.find((row) => row.recipient_id !== userId)?.recipient_id;
          setSelectedUserId(initialContactId || firstContact || "");
        });
    }
    if (kind === "moderation" && isModerator) {
      void supabase.from("soundtracker_content_reports").select("id, reporter_id, target_type, target_id, reason, details, status, created_at")
        .order("created_at", { ascending: false }).limit(250).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          setReports((data || []) as Report[]);
        });
    }
  }, [kind, userId, initialContactId, isModerator]);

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

  const title = kind === "following" ? "Following" : kind === "notifications" ? "Notifications" : kind === "messages" ? "Messages" : "Moderation";
  const icon = kind === "following" ? <Users size={19} /> : kind === "notifications" ? <Bell size={19} /> : kind === "messages" ? <MessageCircle size={19} /> : <Bell size={19} />;
  return <div className="content library-page social-page">
    <div className="welcome-row"><div><h1>{title}</h1><p>{kind === "following" ? "New public soundtracks from people you follow." : kind === "notifications" ? "Follows, comments, soundtrack shares, and messages." : "Private conversations with other Soundtracker users."}</p></div></div>
    {kind === "following" && <>
      <div className="section-toolbar"><div className="list-title"><h2>People you follow</h2></div><span>{followedProfiles.length} people</span></div>
      {followedProfiles.length ? <div className="social-people">{followedProfiles.map((profile) => <button key={profile.id} className="social-person" onClick={() => onOpenProfile(profile.id)}><span className="social-avatar">{profile.username.slice(0, 2).toUpperCase()}</span><span><strong>{profile.username}</strong><small>View profile</small></span></button>)}</div> : <p className="social-empty">Follow creators from their profiles to see their updates here.</p>}
      {!!followedActivity.length && <><div className="section-toolbar"><div className="list-title"><h2>Recent activity</h2></div></div><div className="social-list">{followedActivity.map((activity) => {
        const soundtrack = soundtracks.find((item) => item.id === activity.soundtrack_id);
        if (!soundtrack) return null;
        const actor = profiles.find((profile) => profile.id === activity.actor_id)?.username || soundtrack.ownerName;
        return <div className="social-notice" key={activity.id}><Users size={17}/><div><button onClick={() => activity.actor_id && onOpenProfile(activity.actor_id)}>{actor}</button> {activity.activity_type === "soundtrack_published" ? "published" : "updated"} <button className="social-notice-target" onClick={() => onOpenSoundtrack(soundtrack)}>{soundtrack.name}</button><small>{new Date(activity.created_at).toLocaleString()}</small></div></div>;
      })}</div></>}
      <div className="section-toolbar"><div className="list-title"><h2>Recent soundtracks</h2></div></div>
      {feed.length ? <div className="library-grid">{feed.map((item) => <SoundtrackCard key={item.id} item={item} isMine={false} isFavorite={favoriteIds.includes(item.id)} onOpen={() => onOpenSoundtrack(item)} onFavorite={() => onFavorite(item)} onOpenProfile={onOpenProfile} />)}</div> : <p className="social-empty">When people you follow publish public or open soundtracks, they’ll appear here.</p>}
    </>}
    {kind === "notifications" && <div className="social-list">{notices.length ? notices.map((notice) => {
      const actor = profiles.find((profile) => profile.id === notice.actor_id)?.username || "A Soundtracker user";
      const soundtrack = soundtracks.find((item) => item.id === notice.soundtrack_id);
      const message = notice.notification_type === "follow" ? "started following you" : notice.notification_type === "comment" ? `commented on ${soundtrack?.name || "your soundtrack"}` : notice.notification_type === "mention" ? `mentioned you in ${soundtrack?.name || "a soundtrack"}` : notice.notification_type === "share" ? `shared ${soundtrack?.name || "a soundtrack"} with you` : "sent you a message";
      return <div className="social-notice" key={notice.id}>{icon}<div><button onClick={() => notice.actor_id && onOpenProfile(notice.actor_id)}>{actor}</button> {message}{soundtrack && <button className="social-notice-target" onClick={() => onOpenSoundtrack(soundtrack)}>Open soundtrack</button>}<small>{new Date(notice.created_at).toLocaleString()}</small></div></div>;
    }) : <p className="social-empty">You’re all caught up. Notifications will appear here.</p>}</div>}
    {kind === "messages" && <div className="messages-layout">
      <aside className="messages-contacts"><label className="field"><span>Find a person</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search profiles" /></label>{contacts.map((profile) => <button key={profile.id} className={selectedUserId === profile.id ? "selected" : ""} onClick={() => setSelectedUserId(profile.id)}><span className="social-avatar">{profile.username.slice(0, 2).toUpperCase()}</span>{profile.username}</button>)}{followedProfiles.map((profile) => <button key={`following-${profile.id}`} className={selectedUserId === profile.id ? "selected" : ""} onClick={() => setSelectedUserId(profile.id)}><span className="social-avatar">{profile.username.slice(0, 2).toUpperCase()}</span>{profile.username}</button>)}</aside>
      <section className="message-thread"><h2>{profiles.find((profile) => profile.id === selectedUserId)?.username || "Choose someone"}</h2><div className="message-list">{messages.filter((message) => message.sender_id === selectedUserId || message.recipient_id === selectedUserId).map((message) => <p className={message.sender_id === userId ? "mine" : ""} key={message.id}>{message.body}<small>{new Date(message.created_at).toLocaleString()}</small>{message.sender_id !== userId && <button className="message-report" onClick={() => onReport("message", message.id)}>Report</button>}</p>)}</div><form onSubmit={sendMessage}><input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message" disabled={!selectedUserId} /><button className="button button-primary" disabled={busy || !draft.trim() || !selectedUserId}><Send size={15} /> Send</button></form></section>
    </div>}
    {kind === "moderation" && (isModerator ? <div className="moderation-queue">{reports.length ? reports.map((report) => <article className="moderation-report" key={report.id}>
      <div className="moderation-report-heading"><strong>{report.target_type} report</strong><span>{report.status}</span><small>{new Date(report.created_at).toLocaleString()}</small></div>
      <p><b>Reason:</b> {report.reason}</p><p><b>Reported item:</b> {report.target_id}</p><small>Submitted by {profiles.find((profile) => profile.id === report.reporter_id)?.username || "a user"}</small>
      <div className="moderation-actions">{(report.target_type === "comment" || report.target_type === "message") && <button onClick={() => void removeReportedContent(report)}>Remove {report.target_type}</button>}<button onClick={() => void updateReportStatus(report, "reviewing")}>Mark reviewing</button><button onClick={() => void updateReportStatus(report, "resolved")}>Resolve</button><button onClick={() => void updateReportStatus(report, "dismissed")}>Dismiss</button></div>
    </article>) : <p className="social-empty">No reports have been submitted.</p>}</div> : <p className="social-empty">This page is available to Soundtracker moderators.</p>)}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
