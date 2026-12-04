import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CircleCheck, KeyRound, MailCheck, Send } from "lucide-react";
import { sendPasswordReset, signOut, updatePassword } from "../../services";
import { useAuth } from "../../auth/AuthProvider";
import { Splash } from "../../auth/guards";
import AuthShell from "./AuthShell";

// After sign-up, while the confirmation email is on its way
export function CheckEmail() {
  const [params] = useSearchParams();
  const email = params.get("email");
  return (
    <AuthShell
      title="Check your email"
      icon={<MailCheck size={24} aria-hidden="true" />}
      subtitle={<>We sent a confirmation link to {email ? <b>{email}</b> : "your email"}. Open it to finish creating your account.</>}
      footer={<>Confirmed already? <Link to={`/sign-in${email ? `?email=${encodeURIComponent(email)}` : ""}`}>Sign in</Link></>}
    >
      <p className="text-sm text-muted text-center">Can't find it? Check your spam folder, or sign up again in a few minutes.</p>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || !email.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await sendPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the email. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we'll send you a link to choose a new password."
      footer={<>Remembered it? <Link to="/sign-in">Back to sign in</Link></>}
    >
      {sent ? (
        <div className="alert alert--success" role="status">
          <CircleCheck size={18} aria-hidden="true" />
          <span>If <b>{email.trim()}</b> has an account, a reset link is on its way. It works once and expires in an hour.</span>
        </div>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="forgot-email" className="required">Email</label>
            <input id="forgot-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          {error && <div className="alert alert--danger" role="alert">{error}</div>}
          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={!email.trim() || saving}>
            {saving ? <><span className="spinner" aria-hidden="true" /> Sending…</> : <><Send size={18} aria-hidden="true" /> Send reset link</>}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

// The email link signs the person in for this one change
export function ResetPassword() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Splash />;

  if (!session) {
    return (
      <AuthShell
        title="This link has expired"
        icon={<KeyRound size={24} aria-hidden="true" />}
        subtitle="Reset links work once and only for an hour. Ask for a new one."
      >
        <Link className="btn btn--primary btn--lg btn--block" to="/forgot-password">Send a new link</Link>
      </AuthShell>
    );
  }

  const passwordError = password.length < 8 ? "Use at least 8 characters." : null;
  const confirmError = confirm !== password ? "The passwords don't match." : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (passwordError || confirmError || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updatePassword(password);
      await signOut();
      navigate("/sign-in?notice=password-updated", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the password. Please try again.");
      setSaving(false);
    }
  }

  return (
    <AuthShell title="Choose a new password" subtitle="You'll sign in with it from now on.">
      <form className="form" onSubmit={submit} noValidate>
        <div className={touched && passwordError ? "field has-error" : "field"}>
          <label htmlFor="reset-password" className="required">New password</label>
          <input id="reset-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
          {touched && passwordError ? <p className="field__error">{passwordError}</p> : <p className="field__hint">At least 8 characters.</p>}
        </div>
        <div className={touched && confirmError ? "field has-error" : "field"}>
          <label htmlFor="reset-confirm" className="required">Type it again</label>
          <input id="reset-confirm" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          {touched && confirmError && <p className="field__error">{confirmError}</p>}
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={saving}>
          {saving ? <><span className="spinner" aria-hidden="true" /> Saving…</> : "Save new password"}
        </button>
      </form>
    </AuthShell>
  );
}
