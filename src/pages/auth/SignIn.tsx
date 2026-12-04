import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CircleCheck, LogIn } from "lucide-react";
import { signIn } from "../../services";
import AuthShell from "./AuthShell";

export default function SignIn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notice = params.get("notice");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await signIn(email, password);
      const next = params.get("next");
      navigate(next && next.startsWith("/") ? next : "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in. Please try again.");
      setSaving(false);
    }
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Find parts, borrow them and see where they're stored."
      footer={<>New to the club inventory? <Link to="/sign-up">Create an account</Link></>}
    >
      {notice === "password-updated" && (
        <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>Password changed. Sign in with the new one.</span></div>
      )}
      <form className="form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="signin-email" className="required">Email</label>
          <input id="signin-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required />
        </div>
        <div className="field">
          <div className="row row--between">
            <label htmlFor="signin-password" className="field__label required">Password</label>
            <Link className="text-sm" to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`}>Forgot password?</Link>
          </div>
          <input id="signin-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={!email.trim() || !password || saving}>
          {saving ? <><span className="spinner" aria-hidden="true" /> Signing in…</> : <><LogIn size={18} aria-hidden="true" /> Sign in</>}
        </button>
      </form>
    </AuthShell>
  );
}
