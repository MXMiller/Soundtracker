import { useEffect, useState } from "react";
import { MessageCircle, Send, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/supabase";

type CommentRow = { id: string; soundtrack_id: string; author_id: string; parent_comment_id: string | null; body: string; created_at: string };
export default function SoundtrackDiscussion({ soundtrackId, soundtrackName, ownerId, ownerName, userId, signedIn, profiles, commentsEnabled, offlineMode = false, onSignIn, onOpenProfile, onReport }:{
  soundtrackId:string; soundtrackName:string; ownerId:string; ownerName:string; userId:string; signedIn:boolean; profiles:UserProfile[]; commentsEnabled:boolean; offlineMode?:boolean; onSignIn:()=>void; onOpenProfile:(id:string)=>void; onReport:(targetId:string)=>void;
}) {
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (offlineMode || !commentsEnabled) return;
    let cancelled = false;
    void supabase.from("soundtracker_comments").select("id, soundtrack_id, author_id, parent_comment_id, body, created_at")
      .eq("soundtrack_id", soundtrackId).order("created_at", { ascending: true }).limit(300)
      .then(({ data, error: queryError }) => { if (cancelled) return; if (queryError) setError(queryError.message); setComments((data || []) as CommentRow[]); });
    return () => { cancelled = true; };
  }, [soundtrackId, offlineMode, commentsEnabled]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!signedIn) { onSignIn(); return; }
    if (!body.trim()) return;
    setBusy(true); setError("");
    const { data, error: insertError } = await supabase.from("soundtracker_comments").insert({ soundtrack_id:soundtrackId, author_id:userId, parent_comment_id:replyTo?.id || null, body:body.trim() }).select("id, soundtrack_id, author_id, parent_comment_id, body, created_at").single();
    if (insertError) setError(insertError.message);
    else { setComments((all) => [...all, data as CommentRow]); setBody(""); setReplyTo(null); }
    setBusy(false);
  }
  async function remove(comment:CommentRow) {
    const { error: deleteError } = await supabase.from("soundtracker_comments").delete().eq("id", comment.id);
    if (deleteError) setError(deleteError.message); else setComments((all) => all.filter((item) => item.id !== comment.id));
  }
  const authorName = (id:string) => profiles.find((profile) => profile.id === id)?.username || (id === ownerId ? ownerName : "Soundtracker user");
  if (!commentsEnabled || offlineMode) return null;
  return <section className="soundtrack-discussion">
    <div className="discussion-heading"><div><div className="eyebrow muted-eyebrow">COMMUNITY</div><h2>Discussion</h2><p>Talk about this soundtrack with its creator and listeners.</p></div><span><MessageCircle size={15} /> {comments.length}</span></div>
    <form className="discussion-form" onSubmit={submit}>
      {replyTo && <div className="reply-context">Replying to {authorName(replyTo.author_id)} <button type="button" onClick={() => setReplyTo(null)}>Cancel</button></div>}
      <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} rows={3} placeholder={signedIn ? `Comment on ${soundtrackName}… Use @username to mention someone.` : "Sign in to join the discussion."} />
      <button className="button button-primary" disabled={busy || !body.trim()} type="submit">{signedIn ? <><Send size={15}/> Post comment</> : "Sign in to comment"}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="discussion-comments">{comments.map((comment) => <article className="discussion-comment" key={comment.id}>
      <div className="comment-meta"><button onClick={() => onOpenProfile(comment.author_id)}>{authorName(comment.author_id)}</button><time>{new Date(comment.created_at).toLocaleString()}</time></div>
      {comment.parent_comment_id && <small className="comment-reply-tag">Reply</small>}
      <p>{comment.body.split(/(@[\w.-]+)/g).map((part,index) => {
        if (!part.startsWith("@")) return part;
        const mentioned = profiles.find((profile) => profile.username.toLowerCase() === part.slice(1).toLowerCase());
        return mentioned ? <button className="comment-mention" key={index} onClick={() => onOpenProfile(mentioned.id)}>{part}</button> : <span className="comment-mention" key={index}>{part}</span>;
      })}</p>
      <div className="comment-actions"><button type="button" onClick={() => setReplyTo(comment)}>Reply</button>{signedIn && comment.author_id !== userId && <button type="button" onClick={() => onReport(comment.id)}>Report</button>}{comment.author_id === userId && <button type="button" aria-label="Delete comment" onClick={() => void remove(comment)}><Trash2 size={14}/> Delete</button>}</div>
    </article>)}</div>
  </section>;
}
