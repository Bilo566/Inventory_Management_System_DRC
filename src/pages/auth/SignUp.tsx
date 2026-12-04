import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { signUp } from "../../services";
import AuthShell from "./AuthShell";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignUp() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameError = !name.trim() ? "Enter your name." : null;
  const emailError = !EMAIL.test(email.trim()) ? "Enter a valid email." : null;
  const passwordError = password.length < 8 ? "Use at least 8 characters." : null;
  const invalid = !!(nameError || emailError || passwordError);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalid || saving) return;
    setSaving(true);
    setError(null);
    try {
      const { needsConfirmation } = await signUp({ name, email, password });
      navigate(needsConfirmation ? `/check-email?email=${encodeURIComponent(email.trim())}` : "/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the account. Please try again.");
      setSaving(false);
    }
  }

  const fieldClass = (err: string | null) => (touched && err ? "field has-error" : "field");

  return (
    <AuthShell
      title="Create an account"
      subtitle="For club members. You'll confirm your email before signing in."
      footer={<>Already have an account? <Link to="/sign-in">Sign in</Link></>}
    >
      <form className="form" onSubmit={submit} noValidate>
        <div className={fieldClass(nameError)}>
          <label htmlFor="signup-name" className="required">Full name</label>
          <input id="signup-name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
          {touched && nameError ? <p className="field__error">{nameError}</p> : <p className="field__hint">Shown to the committee when you borrow.</p>}
        </div>
        <div className={fieldClass(emailError)}>
          <label htmlFor="signup-email" className="required">Email</label>
          <input id="signup-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          {touched && emailError && <p className="field__error">{emailError}</p>}
        </div>
        <div className={fieldClass(passwordError)}>
          <label htmlFor="signup-password" className="required">Password</label>
          <input id="signup-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
          {touched && passwordError ? <p className="field__error">{passwordError}</p> : <p className="field__hint">At least 8 characters.</p>}
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={saving}>
          {saving ? <><span className="spinner" aria-hidden="true" /> Creating…</> : <><UserPlus size={18} aria-hidden="true" /> Create account</>}
        </button>
      </form>
    </AuthShell>
  );
}
