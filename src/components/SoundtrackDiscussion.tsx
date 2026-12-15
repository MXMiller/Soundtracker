import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, MessageCircle, Send, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/supabase";

type CommentRow = { id: string; soundtrack_id: string; entity_id: string | null; entity_type: string | null; author_id: string; parent_comment_id: string | null; body: string; created_at: string };
type DiscussionTarget = { id: string; type: "story_item" | "leitmotif" | "track"; name: string };
export default function SoundtrackDiscussion({ soundtrackId, soundtrackName, ownerId, ownerName, userId, signedIn, profiles, commentsEnabled, canCommentByPermission = false, offlineMode = false, target, onSignIn, onOpenProfile, onReport }:{
  soundtrackId:string; soundtrackName:string; ownerId:string; ownerName:string; userId:string; signedIn:boolean; profiles:UserProfile[]; commentsEnabled:boolean; canCommentByPermission?:boolean; offlineMode?:boolean; target?:DiscussionTarget; onSignIn:()=>void; onOpenProfile:(id:string)=>void; onReport:(targetId:string)=>void;
}) {
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [body, setBody] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (offlineMode) return;
    let cancelled = false;
    let query = supabase.from("soundtracker_comments").select("id, soundtrack_id, entity_id, entity_type, author_id, parent_comment_id, body, created_at")
      .eq("soundtrack_id", soundtrackId);
    query = target ? query.eq("entity_id", target.id).eq("entity_type", target.type) : query.is("entity_id", null).is("entity_type", null);
    void query.order("created_at", { ascending: true }).limit(300)
      .then(({ data, error: queryError }) => { if (cancelled) return; if (queryError) setError(queryError.message); setComments((data || []) as CommentRow[]); });
    return () => { cancelled = true; };
  }, [soundtrackId, offlineMode, commentsEnabled, target?.id, target?.type]);
  useEffect(() => {
    const focusId = window.sessionStorage.getItem("soundtracker-focus-comment");
    if (!focusId || !comments.some((comment) => comment.id === focusId)) return;
    setCollapsed(false);
    const timer = window.setTimeout(() => {
      document.getElementById(`soundtracker-comment-${focusId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.sessionStorage.removeItem("soundtracker-focus-comment");
    }, 80);
    return () => window.clearTimeout(timer);
  }, [comments]);
  async function submit(event: React.FormEvent, parentComment: CommentRow | null = null) {
    event.preventDefault();
    if (!signedIn) { onSignIn(); return; }
    if (!commentsEnabled && userId !== ownerId && !canCommentByPermission) { setError("Only the owner and users with comment access can comment."); return; }
    const content = parentComment ? replyBody : body;
    if (!content.trim()) return;
    setBusy(true); setError("");
    const { data, error: insertError } = await supabase.from("soundtracker_comments").insert({ soundtrack_id:soundtrackId, entity_id:target?.id || null, entity_type:target?.type || null, author_id:userId, parent_comment_id:parentComment?.id || null, body:content.trim() }).select("id, soundtrack_id, entity_id, entity_type, author_id, parent_comment_id, body, created_at").single();
    if (insertError) setError(insertError.message);
    else {
      setComments((all) => [...all, data as CommentRow]);
      if (parentComment) { setReplyBody(""); setReplyTo(null); } else setBody("");
    }
    setBusy(false);
  }
  async function remove(comment:CommentRow) {
    const { error: deleteError } = await supabase.from("soundtracker_comments").delete().eq("id", comment.id);
    if (deleteError) setError(deleteError.message);
    else {
      const removedIds = new Set([comment.id]);
      let foundChild = true;
      while (foundChild) {
        foundChild = false;
        comments.forEach((item) => {
          if (item.parent_comment_id && removedIds.has(item.parent_comment_id) && !removedIds.has(item.id)) {
            removedIds.add(item.id);
            foundChild = true;
          }
        });
      }
      setComments((all) => all.filter((item) => !removedIds.has(item.id)));
      if (replyTo && removedIds.has(replyTo.id)) { setReplyTo(null); setReplyBody(""); }
    }
  }
  const authorName = (id:string) => profiles.find((profile) => profile.id === id)?.username || (id === ownerId ? ownerName : "Soundtracker user");
  function renderComment(comment: CommentRow): ReactNode {
    const children = comments.filter((item) => item.parent_comment_id === comment.id);
    return <article className="discussion-comment" id={`soundtracker-comment-${comment.id}`} key={comment.id}>
      <div className="comment-meta"><button onClick={() => onOpenProfile(comment.author_id)}>{authorName(comment.author_id)}</button><time>{new Date(comment.created_at).toLocaleString()}</time></div>
      {comment.parent_comment_id && <small className="comment-reply-tag">Reply</small>}
      <p>{comment.body.split(/(@[\w.-]+)/g).map((part,index) => {
        if (!part.startsWith("@")) return part;
        const mentioned = profiles.find((profile) => profile.username.toLowerCase() === part.slice(1).toLowerCase());
        return mentioned ? <button className="comment-mention" key={index} onClick={() => onOpenProfile(mentioned.id)}>{part}</button> : <span className="comment-mention" key={index}>{part}</span>;
      })}</p>
      <div className="comment-actions"><button type="button" onClick={() => { setReplyTo(comment); setReplyBody(""); }}>Reply</button>{signedIn && comment.author_id !== userId && <button type="button" onClick={() => onReport(comment.id)}>Report</button>}{comment.author_id === userId && <button type="button" aria-label="Delete comment" onClick={() => void remove(comment)}><Trash2 size={14}/> Delete</button>}</div>
      {replyTo?.id === comment.id && <form className="discussion-reply-form" onSubmit={(event) => void submit(event, comment)}>
        <div className="reply-context">Replying to {authorName(comment.author_id)} <button type="button" onClick={() => { setReplyTo(null); setReplyBody(""); }}>Cancel</button></div>
        <textarea autoFocus value={replyBody} onChange={(event) => setReplyBody(event.target.value)} maxLength={2000} rows={2} placeholder={`Reply to ${authorName(comment.author_id)}…`} />
        <button className="button button-primary" disabled={busy || !replyBody.trim()} type="submit"><Send size={14}/> Post reply</button>
      </form>}
      {children.length > 0 && <div className="discussion-comment-replies">{children.map(renderComment)}</div>}
    </article>;
  }
  if (offlineMode) return null;
  const canComment = signedIn && (commentsEnabled || userId === ownerId || canCommentByPermission);
  const showSignInPrompt = !signedIn && commentsEnabled;
  return <section className="soundtrack-discussion">
    <div className="discussion-heading"><div><div className="eyebrow muted-eyebrow">COMMUNITY</div><h2>Discussion</h2><p>{target ? `Talk about ${target.name}.` : `Talk about ${soundtrackName} with people.`}</p></div><div className="discussion-heading-actions"><span><MessageCircle size={15} /> {comments.length}</span><button type="button" className="discussion-collapse-button" aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}>{collapsed ? "Show comments" : "Hide comments"}<ChevronDown size={15} className={collapsed ? "" : "is-open"}/></button></div></div>
    {!collapsed && <>
      {canComment || showSignInPrompt ? <form className="discussion-form" onSubmit={(event) => void submit(event)}>
          <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} rows={3} placeholder={signedIn ? `Comment on ${target?.name || soundtrackName}… Use @username to mention someone.` : "Sign in to join the discussion."} />
          <button className="button button-primary" disabled={busy || (signedIn && !body.trim())} type="submit">{signedIn ? <><Send size={15}/> Post comment</> : "Sign in to comment"}</button>
        </form> : <p className="discussion-owner-only-note">Only the owner and users with comment access can comment.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="discussion-comments">{comments.filter((comment) => !comment.parent_comment_id).map(renderComment)}</div>
    </>}
  </section>;
}
