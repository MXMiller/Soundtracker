import { useEffect, useState, type CSSProperties } from "react";
import { AudioLines, Bell, BookOpen, Check, Flag, MessageCircle, Music2, Pencil, Plus, Search, Send, ShieldAlert, Trash2, Users, X } from "lucide-react";
import type { Soundtrack, SoundtrackEntity, SoundtrackSection } from "../types";
import type { UserProfile } from "../types/supabase";
import { supabase } from "../lib/supabase";
import { activityAction, activityChangeSummary, activityItemName, activityItemType, activityItemWasDeleted } from "../components/SoundtrackActivity";
import { contrastingInk, profileInitials } from "../utils";

export type SocialPageKind = "following" | "notifications" | "messages" | "moderation";
type Notice = { id: string; actor_id: string | null; notification_type: string; soundtrack_id: string | null; metadata?: Record<string, unknown>; created_at: string; read_at: string | null };
type Message = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
type Report = { id: string; reporter_id: string; target_type: string; target_id: string; reason: string; details: string; status: string; moderator_message: string | null; reported_message_snapshot: string | null; created_at: string };
type ModerationTerm = { id: string; term: string; created_at: string };
type ReportComment = { id: string; soundtrack_id: string; entity_id: string | null; entity_type: string | null; author_id: string; parent_comment_id: string | null; body: string; created_at: string };
type ReportMessage = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string };
type ReportedTarget = ReportComment | ReportMessage;
type ModerationAuditEvent = { id: string; report_id: string | null; moderation_term_id: string | null; moderator_id: string | null; event_type: string; note: string | null; details: Record<string, unknown>; created_at: string };
type ReportStatusFilter = "all" | "open" | "reviewing";
type ArchivedStatusFilter = "all" | "resolved" | "dismissed";
type ReportTypeFilter = "all" | "user" | "soundtrack" | "comment" | "message";
type Activity = { id: string; actor_id: string | null; soundtrack_id: string; activity_type: string; metadata: Record<string, string> | null; created_at: string };
const FEED_ACTIVITY_TYPES = ["soundtrack_published", "soundtrack_updated", "entity_added", "entity_deleted"];

export default function SocialPage({
  kind, userId, profiles, followedIds, soundtracks, favoriteIds, initialContactId, ownProfileColor, isModerator = false, onOpenSoundtrack, onOpenEntity, onOpenProfile, onOpenMessageThread, onReport, onRespondFollowRequest, onNotify,
}: {
  kind: SocialPageKind;
  userId: string;
  profiles: UserProfile[];
  followedIds: string[];
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  onReport: (targetType: "user" | "soundtrack" | "comment" | "message", targetId: string) => void;
  initialContactId?: string;
  ownProfileColor?: string | null;
  isModerator?: boolean;
  onOpenSoundtrack: (soundtrack: Soundtrack, section?: SoundtrackSection) => void;
  onOpenEntity: (soundtrack: Soundtrack, entity: SoundtrackEntity) => void;
  onNotify: (message: string) => void;
  onOpenProfile: (userId: string) => void;
  onOpenMessageThread: (userId: string) => void;
  onRespondFollowRequest: (actorId: string, accept: boolean) => void;
}) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [resolvedReports, setResolvedReports] = useState<Report[]>([]);
  const [reportCount, setReportCount] = useState(0);
  const [resolvedReportCount, setResolvedReportCount] = useState(0);
  const [reportStatusCounts, setReportStatusCounts] = useState<Record<string, number>>({});
  const [reportStatusFilter, setReportStatusFilter] = useState<ReportStatusFilter>("all");
  const [archivedStatusFilter, setArchivedStatusFilter] = useState<ArchivedStatusFilter>("all");
  const [reportTypeFilter, setReportTypeFilter] = useState<ReportTypeFilter>("all");
  const [reportSearch, setReportSearch] = useState("");
  const [debouncedReportSearch, setDebouncedReportSearch] = useState("");
  const [reportSort, setReportSort] = useState<"oldest" | "newest">("oldest");
  const [reportPage, setReportPage] = useState(0);
  const [resolvedReportPage, setResolvedReportPage] = useState(0);
  const [resolvedFolderOpen, setResolvedFolderOpen] = useState(false);
  const [reportAuditEvents, setReportAuditEvents] = useState<Record<string, ModerationAuditEvent[]>>({});
  const [termAuditEvents, setTermAuditEvents] = useState<ModerationAuditEvent[]>([]);
  const [termHistoryOpen, setTermHistoryOpen] = useState(false);
  const [editingTermId, setEditingTermId] = useState("");
  const [editingTermValue, setEditingTermValue] = useState("");
  const [reportNoteDrafts, setReportNoteDrafts] = useState<Record<string, string>>({});
  const [moderationTerms, setModerationTerms] = useState<ModerationTerm[]>([]);
  const [reportedTargets, setReportedTargets] = useState<Record<string, ReportedTarget | null>>({});
  const [reportRefreshKey, setReportRefreshKey] = useState(0);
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
  const reportPageSize = 25;
  const followedActivity = activities.filter((activity) =>
    ((activity.actor_id && followedIds.includes(activity.actor_id)) || favoriteIds.includes(activity.soundtrack_id))
      && FEED_ACTIVITY_TYPES.includes(activity.activity_type),
  ).filter((activity) => soundtracks.some((soundtrack) => soundtrack.id === activity.soundtrack_id));
  const conversationIds = [...new Set(messages.flatMap((message) => [message.sender_id, message.recipient_id]).filter((id) => id !== userId))];
  const conversations = conversationIds.map((id) => profiles.find((profile) => profile.id === id)).filter((profile): profile is UserProfile => Boolean(profile));
  const searchResults = search.trim().length >= 2
    ? profiles.filter((profile) => profile.id !== userId && profile.username.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 20)
    : [];
  const ownMessageColor = ownProfileColor || profiles.find((profile) => profile.id === userId)?.avatar_color || "#c7c7c7";
  const socialAvatarStyle = (profile: UserProfile): CSSProperties => {
    if (!profile.avatar_color) return { backgroundColor: "#c7c7c7", color: "#34322d" };
    return { backgroundColor: profile.avatar_color, color: contrastingInk(profile.avatar_color) };
  };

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
      setMessages([]);
      void supabase.from("soundtracker_direct_messages").select("id, sender_id, recipient_id, body, created_at, read_at")
        .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`)
        .order("created_at", { ascending: true }).limit(500).then(({ data, error: queryError }) => {
          if (queryError) setError(queryError.message);
          const rows = ((data || []) as Message[]).filter((row) => row.sender_id === userId || row.recipient_id === userId);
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
  }, [kind, userId, initialContactId, isModerator, followedIds.join(","), favoriteIds.join(",")]);

  useEffect(() => {
    if (kind !== "moderation" || !isModerator) return;
    void supabase.from("soundtracker_moderation_terms").select("id, term, created_at")
      .order("term", { ascending: true }).then(({ data, error: queryError }) => {
        if (queryError) setError(queryError.message);
        setModerationTerms((data || []) as ModerationTerm[]);
      });
    void supabase.from("soundtracker_moderation_audit_events")
      .select("id, report_id, moderation_term_id, moderator_id, event_type, note, details, created_at")
      .not("moderation_term_id", "is", null).order("created_at", { ascending: false }).limit(100)
      .then(({ data, error: queryError }) => {
        if (queryError) setError(queryError.message);
        setTermAuditEvents((data || []) as ModerationAuditEvent[]);
      });
  }, [kind, isModerator, reportRefreshKey]);

  useEffect(() => {
    if (reportPage * reportPageSize >= reportCount && reportPage > 0) setReportPage((page) => page - 1);
  }, [reportPage, reportCount]);

  useEffect(() => {
    if (resolvedReportPage * reportPageSize >= resolvedReportCount && resolvedReportPage > 0) setResolvedReportPage((page) => page - 1);
  }, [resolvedReportPage, resolvedReportCount]);

  useEffect(() => {
    setReportPage(0);
    setResolvedReportPage(0);
  }, [reportStatusFilter, archivedStatusFilter, reportTypeFilter, debouncedReportSearch, reportSort]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedReportSearch(reportSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [reportSearch]);

  useEffect(() => {
    if (kind !== "moderation" || !isModerator) return;
    void loadReportPage(false);
  }, [kind, isModerator, reportStatusFilter, reportTypeFilter, debouncedReportSearch, reportSort, reportPage, reportRefreshKey]);

  useEffect(() => {
    if (kind !== "moderation" || !isModerator || !resolvedFolderOpen) return;
    void loadReportPage(true);
  }, [kind, isModerator, resolvedFolderOpen, archivedStatusFilter, reportTypeFilter, debouncedReportSearch, reportSort, resolvedReportPage, reportRefreshKey]);

  useEffect(() => {
    if (kind !== "moderation" || !isModerator) return;
    void Promise.all(["open", "reviewing", "resolved", "dismissed"].map(async (status) => {
      const { count, error: countError } = await supabase.from("soundtracker_content_reports")
        .select("id", { count: "exact", head: true }).eq("status", status);
      if (countError) setError(countError.message);
      return [status, count || 0] as const;
    })).then((counts) => setReportStatusCounts(Object.fromEntries(counts)));
  }, [kind, isModerator, reportRefreshKey]);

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

  async function loadReportPage(archived: boolean) {
    const statuses = archived
      ? archivedStatusFilter === "all" ? ["resolved", "dismissed"] : [archivedStatusFilter]
      : reportStatusFilter === "all" ? ["open", "reviewing"] : [reportStatusFilter];
    const page = archived ? resolvedReportPage : reportPage;
    let query = supabase.from("soundtracker_content_reports")
      .select("id, reporter_id, target_type, target_id, reason, details, status, moderator_message, reported_message_snapshot, created_at", { count: "exact" })
      .in("status", statuses)
      .order("created_at", { ascending: reportSort === "oldest" })
      .range(page * reportPageSize, (page + 1) * reportPageSize - 1);
    if (reportTypeFilter !== "all") query = query.eq("target_type", reportTypeFilter);
    const safeSearch = debouncedReportSearch.replace(/[%,()_*]/g, " ").replace(/\s+/g, " ").trim();
    if (safeSearch) query = query.or(`reason.ilike.%${safeSearch}%,details.ilike.%${safeSearch}%,target_id.ilike.%${safeSearch}%`);
    const { data, count, error: queryError } = await query;
    if (queryError) { setError(queryError.message); return; }
    const rows = (data || []) as Report[];
    if (archived) {
      setResolvedReports(rows);
      setResolvedReportCount(count || 0);
    } else {
      setReports(rows);
      setReportCount(count || 0);
    }
    const commentIds = [...new Set(rows.filter((row) => row.target_type === "comment").map((row) => row.target_id))];
    const messageIds = [...new Set(rows.filter((row) => row.target_type === "message").map((row) => row.target_id))];
    const [commentResult, messageResult] = await Promise.all([
      commentIds.length ? supabase.from("soundtracker_comments").select("id, soundtrack_id, entity_id, entity_type, author_id, parent_comment_id, body, created_at").in("id", commentIds) : Promise.resolve({ data: [] }),
      messageIds.length ? supabase.from("soundtracker_direct_messages").select("id, sender_id, recipient_id, body, created_at").in("id", messageIds) : Promise.resolve({ data: [] }),
    ]);
    const auditResult = rows.length ? await supabase.from("soundtracker_moderation_audit_events")
      .select("id, report_id, moderation_term_id, moderator_id, event_type, note, details, created_at")
      .in("report_id", rows.map((row) => row.id)).order("created_at", { ascending: true }) : null;
    const commentRows = (commentResult.data || []) as ReportComment[];
    const messageRows = (messageResult.data || []) as ReportMessage[];
    const targets: Record<string, ReportedTarget | null> = {};
    for (const id of commentIds) targets[`comment:${id}`] = commentRows.find((item) => item.id === id) || null;
    for (const id of messageIds) targets[`message:${id}`] = messageRows.find((item) => item.id === id) || null;
    setReportedTargets((all) => ({ ...all, ...targets }));
    if (auditResult?.error) setError(auditResult.error.message);
    const auditRows = (auditResult?.data || []) as ModerationAuditEvent[];
    const auditByReport: Record<string, ModerationAuditEvent[]> = {};
    for (const audit of auditRows) if (audit.report_id) (auditByReport[audit.report_id] ||= []).push(audit);
    setReportAuditEvents((all) => ({ ...all, ...auditByReport }));

  }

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

  async function updateReportStatus(report: Report, status: "open" | "reviewing" | "resolved" | "dismissed", moderatorMessage?: string) {
    const update = moderatorMessage === undefined
      ? { status }
      : { status, moderator_message: moderatorMessage.trim() || null };
    const { error: updateError } = await supabase.from("soundtracker_content_reports").update(update).eq("id", report.id);
    if (updateError) setError(updateError.message);
    else {
      setReports((all) => all.map((row) => row.id === report.id ? { ...row, status, ...(moderatorMessage === undefined ? {} : { moderator_message: moderatorMessage.trim() || null }) } : row));
      setResolvedReports((all) => all.map((row) => row.id === report.id ? { ...row, status, ...(moderatorMessage === undefined ? {} : { moderator_message: moderatorMessage.trim() || null }) } : row));
      if (moderatorMessage !== undefined) setReportNoteDrafts((all) => ({ ...all, [report.id]: "" }));
      setReportRefreshKey((key) => key + 1);
    }
  }

  async function removeReportedContent(report: Report, moderatorMessage: string) {
    const table = report.target_type === "message" ? "soundtracker_direct_messages" : "soundtracker_comments";
    if (report.target_type === "message") {
      const { data: message, error: messageError } = await supabase.from("soundtracker_direct_messages")
        .select("body").eq("id", report.target_id).maybeSingle();
      if (messageError) { setError(messageError.message); return; }
      if (message?.body) {
        const { error: snapshotError } = await supabase.from("soundtracker_content_reports")
          .update({ reported_message_snapshot: message.body }).eq("id", report.id);
        if (snapshotError) { setError(snapshotError.message); return; }
      }
    }
    const { error: removeError } = await supabase.from(table).delete().eq("id", report.target_id);
    if (removeError) setError(removeError.message);
    else await updateReportStatus(report, "resolved", moderatorMessage);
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
      setReportRefreshKey((key) => key + 1);
    }
    setBusy(false);
  }

  async function removeModerationTerm(term: ModerationTerm) {
    const { error: deleteError } = await supabase.from("soundtracker_moderation_terms").delete().eq("id", term.id);
    if (deleteError) setError(deleteError.message);
    else {
      setModerationTerms((all) => all.filter((item) => item.id !== term.id));
      setRevealedModerationTermIds((all) => { const next = new Set(all); next.delete(term.id); return next; });
      setReportRefreshKey((key) => key + 1);
    }
  }

  async function updateModerationTerm(event: React.FormEvent, term: ModerationTerm) {
    event.preventDefault();
    const value = editingTermValue.trim();
    if (!value) return;
    const { data, error: updateError } = await supabase.from("soundtracker_moderation_terms")
      .update({ term: value }).eq("id", term.id).select("id, term, created_at").single();
    if (updateError) setError(updateError.message.includes("duplicate") ? "That word or phrase is already on the list." : updateError.message);
    else {
      setModerationTerms((all) => all.map((item) => item.id === term.id ? data as ModerationTerm : item).sort((a, b) => a.term.localeCompare(b.term)));
      setEditingTermId("");
      setEditingTermValue("");
      setReportRefreshKey((key) => key + 1);
    }
  }

  async function addReportNote(event: React.FormEvent, report: Report) {
    event.preventDefault();
    const note = (reportNoteDrafts[report.id] || "").trim();
    if (!note) return;
    const { data, error: insertError } = await supabase.from("soundtracker_moderation_audit_events")
      .insert({ report_id: report.id, moderator_id: userId, event_type: "note_added", note })
      .select("id, report_id, moderation_term_id, moderator_id, event_type, note, details, created_at").single();
    if (insertError) setError(insertError.message);
    else {
      setReportAuditEvents((all) => ({ ...all, [report.id]: [...(all[report.id] || []), data as ModerationAuditEvent] }));
      setReportNoteDrafts((all) => ({ ...all, [report.id]: "" }));
    }
  }

  const activeReports = reports;
  const renderCensoredTerm = (id: string, value: unknown) => {
    const revealed = revealedModerationTermIds.has(id);
    return <button type="button" className="term-history-reveal" aria-label={revealed ? "Hide blocked term" : "Reveal blocked term"} onClick={() => setRevealedModerationTermIds((all) => { const next = new Set(all); revealed ? next.delete(id) : next.add(id); return next; })}>{revealed ? String(value || "") : "••••••"}</button>;
  };
  const renderReport = (report: Report, archived = false) => {
    const target = reportedTargets[`${report.target_type}:${report.target_id}`];
    const soundtrack = report.target_type === "soundtrack"
      ? soundtracks.find((item) => item.id === report.target_id)
      : report.target_type === "comment" && target && "soundtrack_id" in target
        ? soundtracks.find((item) => item.id === target.soundtrack_id)
        : undefined;
    const profile = report.target_type === "user" ? profiles.find((item) => item.id === report.target_id) : undefined;
    const reporter = profiles.find((item) => item.id === report.reporter_id);
    const targetEntity = target && "entity_id" in target && target.entity_id && soundtrack
      ? [...soundtrack.storyItems, ...soundtrack.leitmotifs, ...soundtrack.tracks].find((item) => item.id === target.entity_id)
      : undefined;
    const messageSender = target && "sender_id" in target ? profiles.find((item) => item.id === target.sender_id) : undefined;
    const messageRecipient = target && "recipient_id" in target ? profiles.find((item) => item.id === target.recipient_id) : undefined;
    const auditEvents = reportAuditEvents[report.id] || [];
    const moderatorNote = reportNoteDrafts[report.id] || "";
    const openReportedComment = () => {
      if (!target || !("parent_comment_id" in target) || !soundtrack) return;
      window.sessionStorage.setItem("soundtracker-focus-comment", target.id);
      if (targetEntity) onOpenEntity(soundtrack, targetEntity);
      else onOpenSoundtrack(soundtrack, "tracks");
    };
    const openReportedMessage = () => {
      if (!target || !("sender_id" in target)) return;
      if (target.sender_id !== userId && target.recipient_id !== userId) return;
      const otherUserId = target.sender_id === userId ? target.recipient_id : target.sender_id;
      onOpenMessageThread(otherUserId);
    };
    return <article className="moderation-report" key={report.id}>
      <div className="moderation-report-heading">
        <strong>{report.target_type} report</strong>
        <span className={`moderation-status moderation-status-${report.status}`}>{report.status}</span>
        <small>{new Date(report.created_at).toLocaleString()}</small>
      </div>
      {report.target_type === "user" && <div className="moderation-target-content"><b>Reported user</b>{profile ? <div className="moderation-profile-preview"><button type="button" className="social-avatar moderation-profile-avatar-link" aria-label={`Open ${profile.username}'s profile`} onClick={() => onOpenProfile(profile.id)} style={socialAvatarStyle(profile)}>{profileInitials(profile.username)}</button><div><button className="moderation-comment-link" onClick={() => onOpenProfile(profile.id)}>{profile.username}</button><p>{profile.description || "No profile description."}</p></div></div> : <p className="moderation-preview-unavailable">User profile unavailable</p>}</div>}
      {report.target_type === "soundtrack" && <div className="moderation-target-content"><b>Reported soundtrack</b>{soundtrack ? <div className="moderation-soundtrack-preview">
        <div className="card-cover music-staff-banner" style={{ "--staff-background": soundtrack.nameColor || "#292929", "--staff-line": contrastingInk(soundtrack.nameColor || "#292929") } as CSSProperties}><AudioLines size={24}/></div>
        <div className="card-main"><button className="card-name" style={{ color: soundtrack.nameColor }} onClick={() => onOpenSoundtrack(soundtrack)}>{soundtrack.name}</button>
          <div className="card-byline">{soundtrack.composers.length ? `Written by: ${soundtrack.composers.join(", ")}` : "Composer not listed"}</div>
          {soundtrack.description && <p className="card-description">{soundtrack.description.split(/\r?\n/)[0]}</p>}
          <div className="card-bottom"><span><AudioLines size={14}/>{soundtrack.tracks.length} tracks</span><span><Music2 size={14}/>{soundtrack.leitmotifs.length} leitmotifs</span><span><BookOpen size={14}/>{soundtrack.storyItems.length} story items</span></div>
        </div>
      </div> : <p className="moderation-preview-unavailable">Soundtrack unavailable or private</p>}</div>}
      {report.target_type === "comment" && <div className="moderation-target-content"><b>Reported comment</b>{target && "parent_comment_id" in target && soundtrack ? <article className="discussion-comment moderation-comment-preview">
        <div className="comment-meta"><button onClick={() => onOpenProfile(target.author_id)}>{profiles.find((item) => item.id === target.author_id)?.username || "Soundtracker user"}</button><time>{new Date(target.created_at).toLocaleString()}</time></div>
        {target.parent_comment_id && <small className="comment-reply-tag">Reply</small>}
        <p><button className="moderation-comment-link" aria-label={`Open reported comment on ${targetEntity?.name || soundtrack.name}`} onClick={openReportedComment}>{target.body}</button></p>
        <button className="moderation-preview-location" onClick={openReportedComment}>On {targetEntity?.name || soundtrack.name} · Open comment</button>
      </article> : <p className="moderation-preview-unavailable">Comment unavailable or deleted</p>}</div>}
      {report.target_type === "message" && <div className="moderation-target-content"><b>Reported message</b>{target && "sender_id" in target ? <div className="message-list moderation-message-preview"><p>{target.sender_id === userId || target.recipient_id === userId ? <button className="moderation-message-link" onClick={openReportedMessage}>{target.body}</button> : <span className="moderation-message-link">{target.body}</span>}<small>{new Date(target.created_at).toLocaleString()}</small></p></div> : report.reported_message_snapshot ? <div className="message-list moderation-message-preview"><p>{report.reported_message_snapshot}</p></div> : <p className="moderation-preview-unavailable">Message unavailable or deleted</p>}{target && "sender_id" in target && <small>From {messageSender?.username || "a user"} to {messageRecipient?.username || "a user"}</small>}</div>}
      {report.details && <p className="moderation-report-text"><b>Details:</b> {report.details}</p>}
      {report.moderator_message && <p className="moderation-resolution-message-saved"><b>Moderator message:</b> {report.moderator_message}</p>}
      <div className="moderation-report-submitter"><b>Submitted by:</b> {reporter ? <button className="moderation-reporter-link" onClick={() => onOpenProfile(reporter.id)}>{reporter.username}</button> : "a user"}</div>
      <div className="moderation-report-text"><b>Reason:</b> {report.reason}</div>
      <form className="moderation-report-note-form" onSubmit={(event) => void addReportNote(event, report)}><label htmlFor={`moderator-note-${report.id}`}>Moderator note</label><textarea id={`moderator-note-${report.id}`} value={moderatorNote} onChange={(event) => setReportNoteDrafts((all) => ({ ...all, [report.id]: event.target.value }))} maxLength={1000} rows={2} placeholder="Add a note or include a message with a resolution"/><button className="button button-outline" disabled={!moderatorNote.trim()}>Add note</button></form>
      <details className="moderation-report-history">
        <summary>Action history ({auditEvents.length})</summary>
        {auditEvents.length ? <ul>{auditEvents.map((event) => {
          const actor = profiles.find((item) => item.id === event.moderator_id)?.username || "a moderator";
          const statusMessage = event.details.message ? ` · ${String(event.details.message)}` : "";
          const message = event.event_type === "status_changed" ? `changed status from ${String(event.details.from || "unknown")} to ${String(event.details.to || "unknown")}${statusMessage}` : event.event_type === "content_removed" ? "removed the reported content" : event.note || event.event_type.replace(/_/g, " ");
          return <li key={event.id}><span>{actor}</span> {message}<time>{new Date(event.created_at).toLocaleString()}</time></li>;
        })}</ul> : <p className="social-empty">No actions recorded yet.</p>}
      </details>
      {!archived && <>
        <div className="moderation-actions">
          {(report.target_type === "comment" || report.target_type === "message") && <button className="moderation-action-remove" onClick={() => void removeReportedContent(report, moderatorNote)}>Remove {report.target_type}</button>}
          <button className="moderation-action-review" onClick={() => void updateReportStatus(report, "reviewing")}>Mark reviewing</button>
          <button className="moderation-action-resolve" onClick={() => void updateReportStatus(report, "resolved", moderatorNote)}>Resolve</button>
          <button className="moderation-action-dismiss" onClick={() => void updateReportStatus(report, "dismissed", moderatorNote)}>Dismiss</button>
        </div>
      </>}
      {archived && <div className="moderation-actions"><button className="moderation-action-reopen" onClick={() => void updateReportStatus(report, "open")}>Reopen report</button></div>}
    </article>;
  };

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
      <aside className="messages-contacts"><button className="button button-outline start-conversation-button" onClick={() => { setSearchOpen((open) => !open); setSearch(""); }}><Plus size={15}/>{searchOpen ? "Close search" : "Start a conversation"}</button>{searchOpen && <div className="message-user-search"><label className="field"><span>Search for a user</span><div className="search-input-wrap"><Search size={15}/><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Enter a username" /></div></label>{search.trim().length >= 2 ? searchResults.length ? searchResults.map((profile) => <button key={profile.id} className="message-search-result" onClick={() => { setSelectedUserId(profile.id); setSearchOpen(false); setSearch(""); }}><span className="social-avatar" style={socialAvatarStyle(profile)}>{profileInitials(profile.username)}</span>{profile.username}</button>) : <p className="social-empty">No users match that search.</p> : <p className="social-empty"></p>}</div>}<div className="message-conversation-list">{conversations.map((profile) => <button key={profile.id} className={selectedUserId === profile.id ? "selected" : ""} onClick={() => setSelectedUserId(profile.id)}><span className="social-avatar" style={socialAvatarStyle(profile)}>{profileInitials(profile.username)}</span>{profile.username}</button>)}</div></aside>
      <section className="message-thread" style={{ "--own-message-color": ownMessageColor, "--own-message-ink": contrastingInk(ownMessageColor) } as CSSProperties}>{selectedUserId ? <><h2><button className="message-profile-link" onClick={() => onOpenProfile(selectedUserId)}>{profiles.find((profile) => profile.id === selectedUserId)?.username || "Conversation"}</button></h2><div className="message-list">{messages.filter((message) => message.sender_id === selectedUserId || message.recipient_id === selectedUserId).map((message) => <p className={message.sender_id === userId ? "mine" : ""} key={message.id}>{message.body}<small>{new Date(message.created_at).toLocaleString()}</small>{message.sender_id !== userId && <button className="message-report" onClick={() => onReport("message", message.id)}>Report</button>}</p>)}</div><form onSubmit={sendMessage}><input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message" /><button className="button button-primary" disabled={busy || !draft.trim()}><Send size={15} /> Send</button></form></> : <div className="messages-empty-state"><MessageCircle size={28}/><h2>{conversations.length ? "Choose a conversation" : "No conversations yet"}</h2><p>{conversations.length ? "Select a conversation or start a new one." : "Start a conversation by searching for a Soundtracker user."}</p><button className="button button-primary" onClick={() => { setSearchOpen(true); setSearch(""); }}><Plus size={15}/> Start a conversation</button></div>}</section>
    </div>}
    {kind === "moderation" && (isModerator ? <>
      <details className="blocked-terms-panel">
        <summary className="blocked-terms-summary"><span><ShieldAlert size={16}/> Blocked words and phrases</span><span>{moderationTerms.length} terms</span></summary>
        <div className="blocked-terms-content">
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
              {editingTermId === term.id
                ? <form className="blocked-term-edit-form" onSubmit={(event) => void updateModerationTerm(event, term)}><input value={editingTermValue} onChange={(event) => setEditingTermValue(event.target.value)} minLength={2} maxLength={100} aria-label="Edit blocked word or phrase"/><button type="submit" disabled={!editingTermValue.trim()}>Save</button><button type="button" onClick={() => { setEditingTermId(""); setEditingTermValue(""); }}>Cancel</button></form>
                : <button type="button" className="blocked-term-reveal" aria-label={revealed ? "Hide blocked term" : "Reveal blocked term"} onClick={() => setRevealedModerationTermIds((all) => { const next = new Set(all); revealed ? next.delete(term.id) : next.add(term.id); return next; })}>{revealed ? term.term : "••••••"}</button>}
              {editingTermId !== term.id && <><button type="button" className="icon-button" aria-label="Edit blocked term" title="Edit blocked term" onClick={() => { setEditingTermId(term.id); setEditingTermValue(term.term); }}><Pencil size={15}/></button><button type="button" className="icon-button" aria-label="Remove blocked term" title="Remove blocked term" onClick={() => void removeModerationTerm(term)}><Trash2 size={15}/></button></>}
            </li>;
          })}</ul>}
        </> : <p className="social-empty">No blocked terms have been added yet. Add terms above to start filtering content.</p>}
        <details className="moderation-term-history" open={termHistoryOpen} onToggle={(event) => setTermHistoryOpen(event.currentTarget.open)}>
          <summary>Blocked word history ({termAuditEvents.length})</summary>
          {termAuditEvents.length ? <ul>{termAuditEvents.map((event) => {
            const actor = profiles.find((item) => item.id === event.moderator_id)?.username || "A moderator";
            const keyId = event.moderation_term_id || event.id;
            const fromTerm = event.details.from;
            const toTerm = event.details.to;
            const term = event.details.term;
          return <li key={event.id}><span>{actor}</span> {event.event_type.replace("term_", "").replace(/_/g, " ")} {fromTerm !== undefined && <>{renderCensoredTerm(keyId, fromTerm)} → </>}{toTerm !== undefined ? renderCensoredTerm(keyId, toTerm) : term !== undefined ? renderCensoredTerm(keyId, term) : null}<time>{new Date(event.created_at).toLocaleString()}</time></li>;
          })}</ul> : <p className="social-empty">No blocked word changes recorded yet.</p>}
        </details>
        </div>
      </details>
      <section className="moderation-queue">
        <div className="section-toolbar"><div className="list-title"><h2>Active reports</h2></div><span>{reportCount} matching</span></div>
        <div className="moderation-controls">
          <label className="moderation-search"><Search size={16}/><input value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Search reason, details, or target ID" aria-label="Search reports"/></label>
          <label><span>Type</span><select value={reportTypeFilter} onChange={(event) => setReportTypeFilter(event.target.value as ReportTypeFilter)}><option value="all">All types</option><option value="user">User</option><option value="soundtrack">Soundtrack</option><option value="comment">Comment</option><option value="message">Message</option></select></label>
          <label><span>Order</span><select value={reportSort} onChange={(event) => setReportSort(event.target.value as "oldest" | "newest")}><option value="oldest">Oldest first</option><option value="newest">Newest first</option></select></label>
        </div>
        <div className="moderation-status-filters" aria-label="Active report status filter">
          <button className={reportStatusFilter === "all" ? "selected" : ""} onClick={() => setReportStatusFilter("all")}>All active ({(reportStatusCounts.open || 0) + (reportStatusCounts.reviewing || 0)})</button>
          <button className={reportStatusFilter === "open" ? "selected" : ""} onClick={() => setReportStatusFilter("open")}>Open ({reportStatusCounts.open || 0})</button>
          <button className={reportStatusFilter === "reviewing" ? "selected" : ""} onClick={() => setReportStatusFilter("reviewing")}>Reviewing ({reportStatusCounts.reviewing || 0})</button>
        </div>
        {activeReports.length ? activeReports.map((report) => renderReport(report)) : <p className="social-empty">No active reports.</p>}
        {reportCount > reportPageSize && <div className="moderation-pagination"><button disabled={reportPage === 0} onClick={() => setReportPage((page) => page - 1)}>Previous</button><span>Page {reportPage + 1} of {Math.ceil(reportCount / reportPageSize)}</span><button disabled={(reportPage + 1) * reportPageSize >= reportCount} onClick={() => setReportPage((page) => page + 1)}>Next</button></div>}
      </section>
      <details className="moderation-resolved-folder" open={resolvedFolderOpen} onToggle={(event) => setResolvedFolderOpen(event.currentTarget.open)}>
        <summary>Resolved reports ({(reportStatusCounts.resolved || 0) + (reportStatusCounts.dismissed || 0)})</summary>
        <div className="moderation-resolved-controls">
          <label><span>Show</span><select value={archivedStatusFilter} onChange={(event) => setArchivedStatusFilter(event.target.value as ArchivedStatusFilter)}><option value="all">Resolved and dismissed</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select></label>
          <span>{resolvedReportCount} matching</span>
        </div>
        <div className="moderation-resolved-list">{resolvedReports.length ? resolvedReports.map((report) => renderReport(report, true)) : <p className="social-empty">No resolved or dismissed reports.</p>}</div>
        {resolvedReportCount > reportPageSize && <div className="moderation-pagination"><button disabled={resolvedReportPage === 0} onClick={() => setResolvedReportPage((page) => page - 1)}>Previous</button><span>Page {resolvedReportPage + 1} of {Math.ceil(resolvedReportCount / reportPageSize)}</span><button disabled={(resolvedReportPage + 1) * reportPageSize >= resolvedReportCount} onClick={() => setResolvedReportPage((page) => page + 1)}>Next</button></div>}
      </details>
    </> : <p className="social-empty">This page is available to Soundtracker moderators.</p>)}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
