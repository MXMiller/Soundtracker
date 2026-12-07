import { useState } from "react";
import { AudioLines, ArrowRight, Eye } from "lucide-react";

export interface AuthCredentials {
  email: string;
  password: string;
  username?: string;
}

export default function AuthPage({
  onSignIn,
  onSignUp,
  onRequestPasswordReset,
  promptMessage,
  onCancel,
}: {
  onSignIn: (values: AuthCredentials) => Promise<string | null>;
  onSignUp: (values: AuthCredentials) => Promise<string | null>;
  onRequestPasswordReset: (email: string) => Promise<string | null>;
  promptMessage?: string;
  onCancel?: () => void;
}) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [username, setUsername] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const error = mode === "forgot"
      ? await onRequestPasswordReset(email)
      : await (mode === "login" ? onSignIn : onSignUp)(
        mode === "login"
          ? { email, password }
          : { email, password, username },
      );
    setMessage(error || (mode === "signup"
      ? "Check your email to confirm your account."
      : mode === "forgot"
        ? "If an account exists for this email, a password reset link is on its way."
        : ""));
    setBusy(false);
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand"><AudioLines size={22} /> Soundtracker</div>
        <div className="eyebrow muted-eyebrow">YOUR MUSIC, CONNECTED TO THE STORY</div>
        <h1>{mode === "forgot" ? "Reset your password" : promptMessage ? "Sign in to continue" : mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p>{mode === "forgot" ? "Enter your account email and we’ll send you a secure password reset link." : promptMessage || "Sign in to work on your soundtracks from any device."}</p>
        {mode === "signup" && (
          <label className="field"><span>Username</span><input required minLength={3} maxLength={50} value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label>
        )}
        <label className="field"><span>Email</span><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
        {mode !== "forgot" && <label className="field">
          <span>Password</span>
          <div className="password-input-wrap">
            <input required type={mode === "signup" && passwordVisible ? "text" : "password"} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            {mode === "signup" && (
              <button
                type="button"
                className="password-hold-button"
                aria-label="Hold to show password"
                title="Hold to show password"
                onPointerDown={(event) => { event.preventDefault(); setPasswordVisible(true); }}
                onPointerUp={() => setPasswordVisible(false)}
                onPointerLeave={() => setPasswordVisible(false)}
                onPointerCancel={() => setPasswordVisible(false)}
                onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") setPasswordVisible(true); }}
                onKeyUp={(event) => { if (event.key === " " || event.key === "Enter") setPasswordVisible(false); }}
                onBlur={() => setPasswordVisible(false)}
              >
                <Eye size={16} />
              </button>
            )}
          </div>
        </label>}
        {message && <p className="auth-message" role="status">{message}</p>}
        <button className="button button-primary auth-submit" disabled={busy}>
          {busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}<ArrowRight size={16} />
        </button>
        {mode === "login" && <button type="button" className="auth-mode-toggle" onClick={() => { setMode("forgot"); setMessage(""); }}>
          Forgot password?
        </button>}
        <button type="button" className="auth-mode-toggle" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setMessage(""); }}>
          {mode === "signup" ? "Already have an account? Sign in" : mode === "login" ? "New to Soundtracker? Create an account" : "Back to sign in"}
        </button>
        {onCancel && <button type="button" className="auth-mode-toggle" onClick={onCancel}>Continue browsing</button>}
      </form>
    </main>
  );
}
