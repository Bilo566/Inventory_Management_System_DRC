import { useMemo, useState } from "react";
import { ChevronDown, CircleCheck, Info } from "lucide-react";
import type { Member, MemberRole } from "../../types/inventory";
import { useAuth } from "../../auth/AuthProvider";
import { useAction, useMembers } from "../../hooks/queries";
import { setActive, setRole } from "../../services";
import SearchBar from "../../components/SearchBar";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { formatFullDate, initials } from "../../lib/format";

const roleText: Record<MemberRole, string> = { member: "Member", manager: "Inventory manager", admin: "Admin" };

export default function AdminUsers() {
  const { member: me, refreshMember } = useAuth();
  const members = useMembers();
  const changeRole = useAction((a: { id: string; role: MemberRole }) => setRole(a.id, a.role), ["members", "audit"]);
  const changeActive = useAction((a: { id: string; active: boolean }) => setActive(a.id, a.active), ["members", "audit"]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (members.data ?? []).filter(m => [m.name, m.email, m.role].join(" ").toLowerCase().includes(q));
  }, [members.data, query]);

  async function run(label: string, fn: () => Promise<Member>) {
    setError(null); setMessage(null);
    try { const m = await fn(); setMessage(label.replace("{name}", m.name)); if (m.id === me?.id) await refreshMember(); }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Users and roles</h1><p>Everyone with an account. Promote inventory managers and switch off accounts of people who left.</p></div>
      </header>

      <div className="alert alert--info"><Info size={18} aria-hidden="true" /><span>Anyone with the link can sign up as a member. Switch off accounts you don't recognise: they can still sign in but can't borrow or log anything.</span></div>
      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <section className="panel">
        <div className="toolbar"><SearchBar value={query} onChange={setQuery} placeholder="Search by name or email…" /></div>
        {members.error ? <QueryError error={members.error} onRetry={() => void members.refetch()} />
          : members.isLoading ? <SkeletonRows rows={4} height={56} />
          : (
          <ul className="list mt-2">
            {visible.map(m => (
              <li className="list__item user-row" key={m.id}>
                <div className="list__main">
                  <span className="avatar" aria-hidden="true">{initials(m.name)}</span>
                  <div className="stack-sm" style={{ minWidth: 0 }}>
                    <span className="text-strong">{m.name}{m.id === me?.id && <span className="text-xs text-muted"> · you</span>}</span>
                    <span className="text-sm text-muted">{m.email} · joined {formatFullDate(m.createdAt)}{m.openLoans ? ` · ${m.openLoans} on loan` : ""}</span>
                  </div>
                </div>
                <div className="row row--end">
                  {m.isActive === false && <span className="badge badge--danger">Switched off</span>}
                  <label className="select select--sm"><span className="sr-only">Role for {m.name}</span>
                    <select value={m.role} onChange={e => void run(`{name} is now ${roleText[e.target.value as MemberRole].toLowerCase()}.`, () => changeRole.mutateAsync({ id: m.id, role: e.target.value as MemberRole }))}>
                      {(Object.keys(roleText) as MemberRole[]).map(r => <option key={r} value={r}>{roleText[r]}</option>)}
                    </select><ChevronDown size={14} aria-hidden="true" /></label>
                  <button className={m.isActive === false ? "btn btn--sm" : "btn btn--sm btn--ghost text-danger"}
                    onClick={() => void run(m.isActive === false ? "{name}'s account is back on." : "{name}'s account is switched off.", () => changeActive.mutateAsync({ id: m.id, active: m.isActive === false }))}>
                    {m.isActive === false ? "Switch on" : "Switch off"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
