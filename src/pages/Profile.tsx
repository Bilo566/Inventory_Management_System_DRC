import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpFromLine, CircleCheck, Flag, History, Hourglass, Inbox, MapPin, Package, Pencil, X } from "lucide-react";
import type { BorrowRecord, ComponentItem, Report } from "../types/inventory";
import { useAuth } from "../auth/AuthProvider";
import { useAction, useMyLoans, useMyReports } from "../hooks/queries";
import { cancelRequest, giveBack, updateMyName } from "../services";
import ReturnDialog from "../components/ReturnDialog";
import { Empty, QueryError, SkeletonRows } from "../components/QueryState";
import { daysUntil, dueLabel, formatDate, initials } from "../lib/format";

type Tab = "loans" | "requests" | "history" | "reports";

const roleLabel = { member: "Member", manager: "Inventory manager", admin: "Admin" } as const;

// What the return dialog needs, built from the loan itself
const itemOf = (b: BorrowRecord): ComponentItem => ({
  id: b.componentId, name: b.componentName ?? "Item", category: "", quantity: 0, minimumStock: 0, location: b.location ?? "",
});

export function DueBadge({ dueAt }: { dueAt?: string }) {
  if (!dueAt) return null;
  const d = daysUntil(dueAt);
  const variant = d < 0 ? "badge--danger" : d <= 1 ? "badge--warning" : "badge--neutral";
  return <span className={`badge ${variant}`}>{dueLabel(dueAt)}</span>;
}

const statusText: Record<string, string> = {
  returned: "Returned", lost: "Marked lost", rejected: "Not approved", cancelled: "Cancelled", pending: "Waiting", borrowed: "Out", overdue: "Overdue",
};

export default function Profile() {
  const { member, refreshMember } = useAuth();
  const loans = useMyLoans();
  const reports = useMyReports();
  const returnIt = useAction(giveBack);
  const cancelIt = useAction((id: string) => cancelRequest(id));
  const [tab, setTab] = useState<Tab>("loans");
  const [returning, setReturning] = useState<BorrowRecord | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(member?.name ?? "");
  const [nameError, setNameError] = useState<string | null>(null);

  const all = loans.data ?? [];
  const active = all.filter(b => b.status === "borrowed" || b.status === "overdue");
  const requests = all.filter(b => b.status === "pending");
  const history = all.filter(b => !["borrowed", "overdue", "pending"].includes(b.status));
  const myReports = reports.data ?? [];
  const dueSoon = active.filter(b => b.dueAt && daysUntil(b.dueAt) <= 1).length;

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setNameError(null);
    try {
      await updateMyName(name);
      await refreshMember();
      setEditing(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Couldn't save. Please try again.");
    }
  }

  if (!member) return null;

  return (
    <main className="page">
      <header className="profile-head">
        <span className="avatar avatar--lg" aria-hidden="true">{initials(member.name)}</span>
        <div className="profile-head__text">
          {editing ? (
            <form className="row" onSubmit={saveName}>
              <div className={nameError ? "field has-error" : "field"} style={{ flex: "1 1 220px" }}>
                <label htmlFor="profile-name" className="sr-only">Your name</label>
                <input id="profile-name" value={name} onChange={e => setName(e.target.value)} autoFocus />
                {nameError && <p className="field__error">{nameError}</p>}
              </div>
              <button type="submit" className="btn btn--primary" disabled={!name.trim()}>Save</button>
              <button type="button" className="btn btn--ghost" onClick={() => { setEditing(false); setName(member.name); }}>Cancel</button>
            </form>
          ) : (
            <div className="row">
              <h1>{member.name}</h1>
              <button className="icon-btn" aria-label="Edit your name" title="Edit name" onClick={() => { setName(member.name); setEditing(true); }}>
                <Pencil size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          <p className="text-muted">{member.email}</p>
          <span className="badge badge--info badge--tag">{roleLabel[member.role]}</span>
        </div>
      </header>

      <dl className="facts">
        <div className="fact"><dt>On loan</dt><dd className="detail__number">{active.reduce((s, b) => s + b.quantity, 0)}</dd></div>
        <div className="fact"><dt>Due today or tomorrow</dt><dd className="detail__number">{dueSoon}</dd></div>
        <div className="fact"><dt>Waiting for approval</dt><dd className="detail__number">{requests.length}</dd></div>
      </dl>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <div className="tabs" role="tablist" aria-label="Your activity">
        {([["loans", `On loan (${active.length})`], ["requests", `Requests (${requests.length})`], ["history", "History"], ["reports", `My reports (${myReports.length})`]] as const)
          .map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "tab is-active" : "tab"} onClick={() => setTab(key)}>{label}</button>
          ))}
      </div>

      <section className="panel" role="tabpanel">
        {loans.error ? <QueryError error={loans.error} onRetry={() => void loans.refetch()} />
          : loans.isLoading ? <SkeletonRows rows={3} height={64} />
          : tab === "loans" ? (
            active.length ? (
              <ul className="list">
                {active.map(b => (
                  <li className="list__item loan-row" key={b.id}>
                    <div className="list__main">
                      <span className="panel__icon"><Package size={18} aria-hidden="true" /></span>
                      <div className="stack-sm" style={{ minWidth: 0 }}>
                        <Link className="text-strong" to={`/items/${b.componentId}`}>{b.assetTag ? `${b.componentName} (${b.assetTag})` : `${b.quantity} × ${b.componentName}`}</Link>
                        <span className="location text-sm text-muted"><MapPin size={14} aria-hidden="true" />Return to {b.location} · by {formatDate(b.dueAt)}</span>
                      </div>
                    </div>
                    <div className="row row--end">
                      <DueBadge dueAt={b.dueAt} />
                      <button className="btn btn--sm" onClick={() => { setMessage(null); setReturning(b); }}>
                        <ArrowUpFromLine size={14} aria-hidden="true" /> Return
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Empty icon={<Inbox size={24} />} title="Nothing on loan"><p>Parts you borrow show up here with their return date.</p><Link className="btn mt-2" to="/">Find a part</Link></Empty>
          ) : tab === "requests" ? (
            requests.length ? (
              <ul className="list">
                {requests.map(b => (
                  <li className="list__item loan-row" key={b.id}>
                    <div className="list__main">
                      <span className="panel__icon"><Hourglass size={18} aria-hidden="true" /></span>
                      <div className="stack-sm" style={{ minWidth: 0 }}>
                        <Link className="text-strong" to={`/items/${b.componentId}`}>{b.quantity} × {b.componentName}</Link>
                        <span className="text-sm text-muted">Asked {formatDate(b.requestedAt)} · return by {formatDate(b.dueAt)}</span>
                      </div>
                    </div>
                    <div className="row row--end">
                      <span className="badge badge--warning">Waiting for approval</span>
                      <button className="btn btn--sm btn--ghost" disabled={cancelIt.isPending} onClick={async () => {
                        await cancelIt.mutateAsync(b.id);
                        setMessage(`Request for ${b.componentName} withdrawn.`);
                      }}>
                        <X size={14} aria-hidden="true" /> Cancel
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Empty icon={<Hourglass size={24} />} title="No requests waiting"><p>Items that need committee approval show up here until they're decided.</p></Empty>
          ) : tab === "history" ? (
            history.length ? (
              <ul className="list">
                {history.map(b => (
                  <li className="list__item loan-row" key={b.id}>
                    <div className="list__main">
                      <span className="panel__icon"><History size={18} aria-hidden="true" /></span>
                      <div className="stack-sm" style={{ minWidth: 0 }}>
                        <Link className="text-strong" to={`/items/${b.componentId}`}>{b.requestedQuantity ?? b.quantity} × {b.componentName}</Link>
                        <span className="text-sm text-muted">
                          {b.status === "returned" ? `Borrowed ${formatDate(b.borrowedAt)} · returned ${formatDate(b.closedAt)}`
                            : `Asked ${formatDate(b.requestedAt)}${b.decisionNote ? ` · “${b.decisionNote}”` : ""}`}
                        </span>
                      </div>
                    </div>
                    <span className={`badge ${b.status === "returned" ? "badge--success" : b.status === "lost" ? "badge--danger" : "badge--neutral"}`}>{statusText[b.status]}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty icon={<History size={24} />} title="No history yet"><p>Returned loans and past requests show up here.</p></Empty>
          ) : (
            reports.isLoading ? <SkeletonRows rows={2} height={64} />
            : myReports.length ? <ReportList reports={myReports} />
            : <Empty icon={<Flag size={24} />} title="No reports"><p>If something you borrowed or found is broken, tell the committee.</p><Link className="btn mt-2" to="/report">Report a problem</Link></Empty>
          )}
      </section>

      {returning && (
        <ReturnDialog
          item={itemOf(returning)}
          borrow={returning}
          onClose={() => setReturning(null)}
          onConfirm={async req => {
            await returnIt.mutateAsync(req);
            setMessage(`Returned ${req.quantity} × ${returning.componentName}. Thanks for putting it back in ${returning.location}!`);
          }}
        />
      )}
    </main>
  );
}

const kindText: Record<string, string> = { damaged: "Damaged", missing_parts: "Missing parts", lost: "Lost", other: "Other" };
const resolutionText: Record<string, string> = { restored: "Back on the shelf", written_off: "Written off", repair: "Sent for repair", no_action: "Closed" };

function ReportList({ reports }: { reports: Report[] }) {
  return (
    <ul className="list">
      {reports.map(r => (
        <li className="list__item loan-row" key={r.id}>
          <div className="list__main">
            <span className="panel__icon"><Flag size={18} aria-hidden="true" /></span>
            <div className="stack-sm" style={{ minWidth: 0 }}>
              <span className="text-strong">{kindText[r.kind]}: {r.assetTag ? `${r.componentName} (${r.assetTag})` : `${r.quantity} × ${r.componentName}`}</span>
              <span className="text-sm text-muted">{formatDate(r.reportedAt)} · {r.description}</span>
              {r.resolutionNote && <span className="text-sm text-muted">Committee: “{r.resolutionNote}”</span>}
            </div>
          </div>
          <span className={`badge ${r.status === "open" ? "badge--warning" : "badge--success"}`}>
            {r.status === "open" ? "Being checked" : resolutionText[r.resolution ?? "no_action"]}
          </span>
        </li>
      ))}
    </ul>
  );
}
