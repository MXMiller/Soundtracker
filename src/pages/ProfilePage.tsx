import { useState } from "react";
import { Check, KeyRound, Pencil, Save } from "lucide-react";
import type { Soundtrack } from "../types";
import type { UserProfile } from "../types/supabase";
import { PageSearch, SoundtrackCard } from "../components/EntityCards";
import { contrastingInk, profileInitials } from "../utils";

export default function ProfilePage({
  profile,
  email,
  isOwnProfile,
  offlineMode,
  soundtracks,
  onSave,
  onRequestPasswordChange,
  onDeleteAccount,
  onOpenSoundtrack,
  onFavorite,
  favoriteIds,
  query,
  onQueryChange,
}: {
  profile: UserProfile;
  email: string;
  isOwnProfile: boolean;
  offlineMode?: boolean;
  soundtracks: Soundtrack[];
  onSave: (values: { username: string; description: string; avatarColor: string }) => Promise<void>;
  onRequestPasswordChange: () => Promise<string | null>;
  onDeleteAccount: (email: string, password: string) => Promise<string | null>;
  onOpenSoundtrack: (item: Soundtrack) => void;
  onFavorite: (item: Soundtrack) => void;
  favoriteIds: string[];
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(profile.username);
  const [description, setDescription] = useState(profile.description || "");
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color || "");
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [passwordEmailSent, setPasswordEmailSent] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaveError("");
    try {
      await onSave({ username, description, avatarColor });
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
    if (deleteEmail.trim().toLowerCase() !== email.trim().toLowerCase()) {
      setDeleteError("The email address does not match this account.");
      return;
    }
    setDeleteBusy(true);
    try {
      const error = await onDeleteAccount(deleteEmail, deletePassword);
      if (error) setDeleteError(error);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete this account.");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="content library-page profile-page">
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
            <p>{profile.description || "A little space for all the music in your head."}</p>
          </div>
        </div>
        {isOwnProfile && !editing && (
          <div className="welcome-actions">
            <button className="button button-outline" onClick={() => setEditing(true)}><Pencil size={15} /> Edit profile</button>
          </div>
        )}
      </div>

      {editing && (
        <form className="profile-edit-form" onSubmit={save}>
          {!offlineMode && <label className="field"><span>Email</span><input type="email" value={email} readOnly autoComplete="email" /></label>}
          <label className="field"><span>Username</span><input required minLength={3} maxLength={50} value={username} onChange={(event) => setUsername(event.target.value)} /></label>
          <label className="field"><span>About</span><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
          <label className="field"><span>Profile icon color</span><input type="color" value={avatarColor || "#d4c2a1"} onChange={(event) => setAvatarColor(event.target.value)} /></label>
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
          <div className="profile-actions"><button className="button button-primary" disabled={busy}><Save size={15} /> Save profile</button><button type="button" className="button button-outline" onClick={() => setEditing(false)}>Cancel</button></div>
        </form>
      )}
      {editing && isOwnProfile && !offlineMode && (
        <section className="profile-danger-zone" aria-labelledby="delete-account-title">
          <div>
            <h2 id="delete-account-title">Delete account</h2>
            <p>This permanently deletes your account and its soundtracks. This can’t be undone.</p>
          </div>
          {!deleteConfirmationOpen ? (
            <button
              type="button"
              className="button button-danger"
              onClick={() => { setDeleteConfirmationOpen(true); setDeleteError(""); }}
            >
              Delete account
            </button>
          ) : (
            <form className="delete-account-confirmation" onSubmit={deleteAccount}>
              <label className="field">
                <span>Type your account email: {email}</span>
                <input required type="email" autoComplete="email" value={deleteEmail} onChange={(event) => setDeleteEmail(event.target.value)} />
              </label>
              <label className="field">
                <span>Enter your password</span>
                <input required type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} />
              </label>
              {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
              <div className="profile-actions">
                <button className="button button-danger" disabled={deleteBusy}>
                  {deleteBusy ? "Deleting account…" : "Permanently delete account"}
                </button>
                <button type="button" className="button button-outline" disabled={deleteBusy} onClick={() => { setDeleteConfirmationOpen(false); setDeleteEmail(""); setDeletePassword(""); setDeleteError(""); }}>Cancel</button>
              </div>
            </form>
          )}
        </section>
      )}
      {saved && <p className="profile-saved"><Check size={14} /> Profile saved</p>}

      <div className="section-toolbar">
        <div className="list-title"><h2>{isOwnProfile ? "Your soundtracks" : `${profile.username}’s soundtracks`}</h2></div>
        <PageSearch page="library" query={query} onChange={onQueryChange} />
      </div>
      {(() => {
        const order = (item: Soundtrack) => isOwnProfile
          ? item.userLibraryOrder ?? item.libraryOrder ?? Number.MAX_SAFE_INTEGER
          : item.libraryOrder ?? Number.MAX_SAFE_INTEGER;
        const filtered = [...soundtracks].sort((first, second) => order(first) - order(second)).filter((item) => `${item.name} ${item.composers.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
        return filtered.length ? (
          <div className="library-grid">{filtered.map((item) => <SoundtrackCard key={item.id} item={item} isMine={isOwnProfile} isFavorite={favoriteIds.includes(item.id)} onOpen={() => onOpenSoundtrack(item)} onFavorite={() => onFavorite(item)} />)}</div>
        ) : (
          <div className="empty-library"><h3>{query ? "Nothing matched your search" : "No soundtracks to show"}</h3><p>{query ? "Try another title or composer." : isOwnProfile ? "Soundtracks you create will appear here." : "This user has no public soundtracks yet."}</p></div>
        );
      })()}
      <footer className="page-footer">Soundtracker <span>·</span> Keep the music connected to the story.</footer>
    </div>
  );
}
