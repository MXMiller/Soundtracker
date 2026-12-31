import PasswordInput from "../components/PasswordInput";
import { useState } from "react";
import { AudioLines, Check, KeyRound } from "lucide-react";

export default function PasswordChangePage({
  onSaveNewPassword,
  onComplete,
}: {
  onSaveNewPassword: (password: string) => Promise<string | null>;
  onComplete: () => void;
}) {
  const [step, setStep] = useState<"new" | "done">("new");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveNewPassword(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const message = await onSaveNewPassword(newPassword);
      if (message) {
        setError(message);
        return;
      }
      setStep("done");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="auth-card password-change-card">
        <div className="auth-brand"><AudioLines size={22} /> Soundtracker</div>
        {step === "done" ? (
          <>
            <div className="eyebrow muted-eyebrow">PASSWORD UPDATED</div>
            <h1>Password changed</h1>
            <p>Your password has been updated, and you’re signed in to Soundtracker.</p>
            <button className="button button-primary auth-submit" onClick={onComplete}>
              Continue to Soundtracker <Check size={16} />
            </button>
          </>
        ) : (
          <>
            <div className="eyebrow muted-eyebrow">SECURE YOUR ACCOUNT</div>
            <h1>Choose a new password</h1>
            <p>Enter your new password twice to confirm it.</p>
            <form onSubmit={saveNewPassword}>
              <label className="field">
                <span>New password</span>
                <PasswordInput required minLength={6} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              </label>
              <label className="field">
                <span>Confirm new password</span>
                <PasswordInput required minLength={6} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
              {error && <p className="auth-message" role="alert">{error}</p>}
              <button className="button button-primary auth-submit" disabled={busy}>
                {busy ? "Saving…" : "Update password"} <KeyRound size={16} />
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
