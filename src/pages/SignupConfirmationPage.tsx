import { useEffect, useState } from "react";
import { AudioLines, ArrowRight, Mail, RotateCw } from "lucide-react";

const RESEND_DELAY_MS = 60_000;

export default function SignupConfirmationPage({
  email,
  firstSentAt,
  onResend,
  onBackToSignIn,
}: {
  email: string;
  firstSentAt: number;
  onResend: () => Promise<string | null>;
  onBackToSignIn: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const [lastSentAt, setLastSentAt] = useState(firstSentAt);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const remainingSeconds = Math.max(
    0,
    Math.ceil((lastSentAt + RESEND_DELAY_MS - now) / 1000),
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function resendConfirmation() {
    setBusy(true);
    setMessage("");
    const error = await onResend();
    if (error) {
      setMessage(error);
    } else {
      const sentAt = Date.now();
      setLastSentAt(sentAt);
      setNow(sentAt);
      setMessage("A new confirmation email is on its way.");
    }
    setBusy(false);
  }

  return (
    <main className="auth-screen">
      <section className="auth-card confirmation-card" aria-labelledby="signup-confirmation-title">
        <div className="auth-brand"><AudioLines size={22} /> Soundtracker</div>
        <div className="confirmation-icon"><Mail size={25} /></div>
        <div className="eyebrow muted-eyebrow">ONE MORE STEP</div>
        <h1 id="signup-confirmation-title">Check your email to confirm your account</h1>
        <p>
          We sent a confirmation link to <strong>{email}</strong>. Open it to
          finish creating your Soundtracker account.
        </p>
        {message && <p className="auth-message" role="status">{message}</p>}
        <button
          type="button"
          className="button button-primary auth-submit"
          onClick={resendConfirmation}
          disabled={busy || remainingSeconds > 0}
        >
          {busy ? "Sending…" : remainingSeconds > 0
            ? `Send a new email in ${remainingSeconds}s`
            : "Send a new confirmation email"}
          {remainingSeconds > 0 ? <RotateCw size={16} /> : <ArrowRight size={16} />}
        </button>
        <button type="button" className="auth-mode-toggle" onClick={onBackToSignIn}>
          Back to sign in
        </button>
      </section>
    </main>
  );
}
