import PasswordInput from "../components/PasswordInput";
import { useState } from "react";
import { ArrowLeft, Ban, Check, Flag, KeyRound, MessageCircle, Moon, Pencil, Save, Sun, Trash2, UserCheck, UserPlus, X } from "lucide-react";
import { SoundtrackCard } from "../components/EntityCards";
import type { Soundtrack } from "../types";
import type { UserProfile } from "../types/supabase";
import { contrastingInk, profileInitials } from "../utils";

export default function ProfilePage({
  profile,
  email,
  isOwnProfile,
  soundtracks,
  favoriteIds,
  offlineMode,
  onOpenSoundtrack,
  onFavorite,
  onOpenProfile,
  onSave,
  onRequestPasswordChange,
  onDeleteAccount,
  followerProfiles,
  followingProfiles,
  isFollowing,
  isBlocked,
  onToggleFollow,
  onToggleBlock,
  onReport,
  onMessage,
  profileIsPublic,
  isFollowRequested,
  isPrivateLocked,
  darkMode,
  onToggleDarkMode,
}: {
  profile: UserProfile;
  email: string;
  isOwnProfile: boolean;
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  offlineMode?: boolean;
  onOpenSoundtrack: (soundtrack: Soundtrack) => void;
  onFavorite: (soundtrack: Soundtrack) => void;
  onOpenProfile: (userId: string) => void;
  onSave: (values: { username: string; description: string; avatarColor: string; profileIsPublic: boolean }) => Promise<void>;
  onRequestPasswordChange: () => Promise<string | null>;
  onDeleteAccount: (email: string, password: string) => Promise<string | null>;
  followerProfiles: UserProfile[];
  followingProfiles: UserProfile[];
  isFollowing: boolean;
  isBlocked: boolean;
  onToggleFollow: () => void;
  onToggleBlock: () => void;
  onReport: () => void;
  onMessage: () => void;
  profileIsPublic: boolean;
  isFollowRequested: boolean;
  isPrivateLocked: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [connectionList, setConnectionList] = useState<"followers" | "following">("followers");
  const [username, setUsername] = useState(profile.username);
  const [description, setDescription] = useState(profile.description || "");
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color || "#c7c7c7");
  const [visibility, setVisibility] = useState(profileIsPublic);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [passwordEmailSent, setPasswordEmailSent] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [deleteUsername, setDeleteUsername] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const profileSoundtracks = soundtracks
    .filter((item) => item.ownerId === profile.id && (isOwnProfile || item.visibility !== "private"))
    .sort((first, second) => {
      const firstOrder = isOwnProfile
        ? first.userLibraryOrder ?? first.libraryOrder ?? Number.MAX_SAFE_INTEGER
        : first.libraryOrder ?? Number.MAX_SAFE_INTEGER;
      const secondOrder = isOwnProfile
        ? second.userLibraryOrder ?? second.libraryOrder ?? Number.MAX_SAFE_INTEGER
        : second.libraryOrder ?? Number.MAX_SAFE_INTEGER;
      return firstOrder - secondOrder;
    });
  function cancelEditing() {
    if (busy) return;
    setUsername(profile.username);
    setDescription(profile.description || "");
    setAvatarColor(profile.avatar_color || "#c7c7c7");
    setVisibility(profileIsPublic);
    setSaveError("");
    setPasswordEmailSent(false);
    setEditing(false);
  }
  function closeDeleteConfirmation() {
    if (deleteBusy) return;
    setDeleteConfirmationOpen(false);
    setDeleteUsername("");
    setDeletePassword("");
    setDeleteError("");
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaveError("");
    try {
      await onSave({ username, description, avatarColor, profileIsPublic: visibility });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save profile.");
      setBusy(false);
      return;
    }
    setBusy(false);
    setEditing(false);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  }

  async function requestPasswordChange() {
    setPasswordBusy(true);
    setSaveError("");
    try {
      const error = await onRequestPasswordChange();
      if (error) {
        setSaveError(error);
        return;
      }
      setPasswordEmailSent(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not send password change email.");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function deleteAccount(event: React.FormEvent) {
    event.preventDefault();
    setDeleteError("");
    if (deleteUsername.trim().toLowerCase() !== profile.username.trim().toLowerCase()) {
      setDeleteError("The username does not match this account.");
      return;
    }
    setDeleteBusy(true);
    try {
      const error = await onDeleteAccount(email, deletePassword);
      if (error) setDeleteError(error);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete this account.");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="content library-page profile-page">
      {connectionsOpen ? (
        <>
          <div className="welcome-row profile-welcome-row">
            <div><button className="button button-ghost profile-back-button" onClick={() => setConnectionsOpen(false)}><ArrowLeft size={16}/> Back to profile</button><h1>{connectionList === "followers" ? "Followers" : "Following"}</h1><p>{connectionList === "followers" ? `People who follow ${isOwnProfile ? "you" : profile.username}.` : `People ${isOwnProfile ? "you follow" : `${profile.username} follows`}.`}</p></div>
          </div>
          <div className="profile-connection-tabs" role="tablist" aria-label="Profile connections">
            <button type="button" role="tab" aria-selected={connectionList === "followers"} className={connectionList === "followers" ? "active" : ""} onClick={() => setConnectionList("followers")}>Followers · {followerProfiles.length}</button>
            <button type="button" role="tab" aria-selected={connectionList === "following"} className={connectionList === "following" ? "active" : ""} onClick={() => setConnectionList("following")}>Following · {followingProfiles.length}</button>
          </div>
          <section className="profile-follow-lists profile-connections-page">
            <div>{(connectionList === "followers" ? followerProfiles : followingProfiles).length ? (connectionList === "followers" ? followerProfiles : followingProfiles).map((person) => <button type="button" key={person.id} onClick={() => { setConnectionsOpen(false); onOpenProfile(person.id); }}>{person.username}</button>) : <p>{connectionList === "followers" ? "No followers yet." : "Not following anyone yet."}</p>}</div>
          </section>
        </>
      ) : editing && isOwnProfile ? (
        <div className="modal-backdrop profile-editor-backdrop" onClick={cancelEditing}>
          <section
            className="modal profile-editor-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-editor-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow muted-eyebrow">SOUNDTRACKER PROFILE</div>
                <h2 id="profile-editor-title">Profile settings</h2>
              </div>
              <button className="icon-button" type="button" onClick={cancelEditing} aria-label="Close profile settings"><X size={20}/></button>
            </div>
            <form className="modal-form profile-edit-form" onSubmit={save}>
              {!offlineMode && <label className="field"><span>Email</span><input type="email" value={email} readOnly autoComplete="email" /></label>}
              <label className="field"><span>Username</span><input required minLength={3} maxLength={50} value={username} onChange={(event) => setUsername(event.target.value)} /></label>
              <label className="field"><span>About</span><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
              <label className="field"><span>Profile icon color</span><input type="color" value={avatarColor || "#d4c2a1"} onChange={(event) => setAvatarColor(event.target.value)} /></label>
              <div className="field profile-appearance-field"><span>Appearance</span><div><button type="button" className="button button-outline" onClick={onToggleDarkMode}>{darkMode ? <Sun size={15}/> : <Moon size={15}/>} {darkMode ? "Switch to light mode" : "Switch to dark mode"}</button></div></div>
              {!offlineMode && <label className="field profile-visibility-field"><span>Profile visibility</span><select value={visibility ? "public" : "private"} onChange={(event) => setVisibility(event.target.value === "public")}><option value="public">Public</option><option value="private">Private</option></select><small>{visibility ? "Anyone can follow you and send you a message." : "Follow requests need your approval. Only accepted followers can message you."}</small></label>}
              {!offlineMode && <div className="field profile-password-field">
                <span>Password</span>
                <div className="profile-password-action">
                  <button type="button" className="button button-outline" onClick={requestPasswordChange} disabled={passwordBusy}>
                    <KeyRound size={15} /> {passwordBusy ? "Sending email…" : "Change password"}
                  </button>
                  {passwordEmailSent && <span className="password-email-sent" role="status">Password change email sent.</span>}
                </div>
                <small>We’ll email you a secure link to update your password.</small>
              </div>}
              {saveError && <p className="form-error">{saveError}</p>}
              <div className="modal-footer">
                <button type="button" className="button button-ghost" onClick={cancelEditing}>Cancel</button>
                <button className="button button-primary" disabled={busy}><Save size={15} /> Save settings</button>
              </div>
            </form>
            {!offlineMode && <section className="profile-danger-zone profile-editor-danger-zone" aria-labelledby="delete-account-title">
              <div>
                <h2 id="delete-account-title">Delete account</h2>
                <p>This permanently deletes your account and its soundtracks. This can’t be undone.</p>
              </div>
              <button
                type="button"
                className="button button-danger"
                onClick={() => { setDeleteConfirmationOpen(true); setDeleteError(""); }}
              >
                Delete account
              </button>
            </section>}
          </section>
        </div>
      ) : (
        <>
          <div className="welcome-row profile-welcome-row">
            <div className="profile-heading">
              <div
                className="avatar profile-avatar"
                style={profile.avatar_color ? {
                  backgroundColor: profile.avatar_color,
                  color: contrastingInk(profile.avatar_color),
                } : undefined}
              >
                {profileInitials(profile.username)}
              </div>
              <div className="profile-heading-copy">
                <div className="eyebrow muted-eyebrow">SOUNDTRACKER PROFILE</div>
                <h1>{profile.username}</h1>
              </div>
            </div>
            {isOwnProfile && <div className="welcome-actions">
              <button className="button button-outline profile-edit-button" onClick={() => { setVisibility(profileIsPublic); setEditing(true); }}><Pencil className="action-edit-icon" size={15} /> Profile settings</button>
            </div>}
            {!isOwnProfile && <div className="welcome-actions profile-social-actions">
              <button className="button button-primary" onClick={onToggleFollow}>{isFollowing ? <><UserCheck size={15}/> Following</> : isFollowRequested ? <><UserCheck size={15}/> Requested</> : <><UserPlus size={15}/> Follow</>}</button>
              <button className="button button-outline" onClick={onMessage} disabled={isPrivateLocked} title={isPrivateLocked ? "Follow this private profile to send a message" : undefined}><MessageCircle size={15}/> {isPrivateLocked ? "Follow to message" : "Message"}</button>
              <button className="button button-outline" onClick={onToggleBlock}><Ban size={15}/>{isBlocked ? "Unblock" : "Block"}</button>
              <button className="icon-button" aria-label="Report profile" title="Report profile" onClick={onReport}><Flag size={17}/></button>
            </div>}
          </div>
          {!isPrivateLocked && <section className="profile-about-section">
            <h2>About</h2>
            <p>{profile.description || "No profile description yet."}</p>
          </section>}
          {!isPrivateLocked && <section className="profile-social-counts" aria-label="Profile connections">
            <button type="button" onClick={() => { setConnectionList("followers"); setConnectionsOpen(true); }}><strong>{followerProfiles.length}</strong><span>Followers</span></button>
            <button type="button" onClick={() => { setConnectionList("following"); setConnectionsOpen(true); }}><strong>{followingProfiles.length}</strong><span>Following</span></button>
          </section>}
          {isPrivateLocked ? <div className="empty-library"><h3>Private profile</h3><p>Follow this profile to see its about section and soundtracks.</p></div> : <>
          <div className="section-toolbar profile-soundtracks-toolbar">
            <div className="list-title">
              <h2>{isOwnProfile ? "Your soundtracks" : `${profile.username}’s soundtracks`}</h2>
            </div>
          </div>
          {profileSoundtracks.length ? (
            <div className="library-grid">
              {profileSoundtracks.map((item) => (
                <SoundtrackCard
                  key={item.id}
                  item={item}
                  isMine={isOwnProfile}
                  isFavorite={favoriteIds.includes(item.id)}
                  onOpen={() => onOpenSoundtrack(item)}
                  onFavorite={() => onFavorite(item)}
                  onOpenProfile={onOpenProfile}
                />
              ))}
            </div>
          ) : (
            <div className="empty-library profile-soundtracks-empty">
              <h3>No soundtracks to show</h3>
              <p>{isOwnProfile ? "Soundtracks you create will appear here." : "This user has no public soundtracks yet."}</p>
            </div>
          )}
          </>}
          {saved && <p className="profile-saved"><Check size={14} /> Profile saved</p>}
        </>
      )}
      {deleteConfirmationOpen && (
        <div className="modal-backdrop profile-delete-backdrop" onClick={closeDeleteConfirmation}>
          <section
            className="modal profile-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-delete-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === "Escape") closeDeleteConfirmation(); }}
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow muted-eyebrow">DELETE ACCOUNT</div>
                <h2 id="profile-delete-title">Delete account?</h2>
              </div>
              <button className="icon-button" type="button" onClick={closeDeleteConfirmation} aria-label="Close"><X size={20}/></button>
            </div>
            <form className="modal-form" onSubmit={deleteAccount}>
              <p className="modal-intro delete-confirmation-copy">Your profile and all its soundtracks will be permanently deleted. This cannot be undone. Enter your username and password to confirm.</p>
              <label className="field">
                <span>Username</span>
                <input required autoComplete="username" value={deleteUsername} onChange={(event) => setDeleteUsername(event.target.value)} />
              </label>
              <label className="field">
                <span>Password</span>
                <PasswordInput required autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} />
              </label>
              {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
              <div className="modal-footer">
                <button type="button" className="button button-outline" disabled={deleteBusy} onClick={closeDeleteConfirmation}>Cancel</button>
                <button className="button button-danger" disabled={deleteBusy}>
                  <Trash2 size={15}/>{deleteBusy ? "Deleting account…" : "Delete account"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      <footer className="page-footer">Soundtracker</footer>
    </div>
  );
}
