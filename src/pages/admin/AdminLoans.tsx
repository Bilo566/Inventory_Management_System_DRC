import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpFromLine, CalendarPlus, CircleCheck, Inbox, PackageX } from "lucide-react";
import type { BorrowRecord, ComponentItem } from "../../types/inventory";
import { useAction, useLoans } from "../../hooks/queries";
import { extendLoan, giveBack, markLost, newRequestId, type LoanFilter } from "../../services";
import Dialog from "../../components/Dialog";
import ReturnDialog from "../../components/ReturnDialog";
import SearchBar from "../../components/SearchBar";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { DueBadge } from "../Profile";
import { formatDate, toDateInput, addDays } from "../../lib/format";

const tabs: { key: LoanFilter; label: string }[] = [
  { key: "active", label: "Out now" },
  { key: "overdue", label: "Overdue" },
  { key: "closed", label: "Closed" },
];

const closedText: Record<string, string> = { returned: "Returned", lost: "Lost", rejected: "Rejected", cancelled: "Cancelled" };

const itemOf = (b: BorrowRecord): ComponentItem => ({
  id: b.componentId, name: b.componentName ?? "Item", category: "", quantity: 0, minimumStock: 0, location: b.location ?? "",
});

export default function AdminLoans() {
  const [params, setParams] = useSearchParams();
  const filter = (tabs.find(t => t.key === params.get("filter"))?.key ?? "active") as LoanFilter;
  const loans = useLoans(filter);
  const [query, setQuery] = useState("");
  const [extending, setExtending] = useState<BorrowRecord | null>(null);
  const [losing, setLosing] = useState<BorrowRecord | null>(null);
  const [checkingIn, setCheckingIn] = useState<BorrowRecord | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const returnIt = useAction(giveBack);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (loans.data ?? []).filter(b => [b.componentName, b.componentId, b.borrowerName, b.assetTag ?? ""].join(" ").toLowerCase().includes(q));
  }, [loans.data, query]);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Loans</h1><p>Everything that's out, who has it, and when it's due back.</p></div>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <div className="row row--between">
        <div className="tabs" role="tablist" aria-label="Loan status">
          {tabs.map(t => (
            <button key={t.key} role="tab" aria-selected={filter === t.key} className={filter === t.key ? "tab is-active" : "tab"}
              onClick={() => { setMessage(null); setParams(t.key === "active" ? {} : { filter: t.key }); }}>{t.label}</button>
          ))}
        </div>
      </div>

      <section className="panel">
        <div className="toolbar">
          <SearchBar value={query} onChange={setQuery} placeholder="Search item, member or tag…" />
        </div>

        {loans.error ? <QueryError error={loans.error} onRetry={() => void loans.refetch()} />
          : loans.isLoading ? <SkeletonRows rows={4} height={56} />
          : (
          <div className="table-wrap table-wrap--cards"><table className="table">
            <thead><tr><th>Item</th><th>Member</th><th className="num">Qty</th><th>{filter === "closed" ? "Closed" : "Due"}</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map(b => (
                <tr key={b.id}>
                  <td className="cell-title table__primary">
                    <Link to={`/admin/items/${b.componentId}`}>{b.componentName}</Link>
                    {b.assetTag && <span className="text-xs text-muted"> · {b.assetTag}</span>}
                  </td>
                  <td className="cell-meta">{b.borrowerName}</td>
                  <td className="num cell-end" data-label="Qty">{b.quantity}</td>
                  <td className="cell-footer">{filter === "closed" ? formatDate(b.closedAt) : formatDate(b.dueAt)}</td>
                  <td className="cell-status">
                    {filter === "closed"
                      ? <span className={`badge ${b.status === "returned" ? "badge--success" : b.status === "lost" ? "badge--danger" : "badge--neutral"}`}>{closedText[b.status] ?? b.status}</span>
                      : <DueBadge dueAt={b.dueAt} />}
                  </td>
                  <td className="cell-toggle cell-actions">
                    {filter !== "closed" && (
                      <div className="row row--end table-actions">
                        <button className="btn btn--sm btn--ghost" onClick={() => { setMessage(null); setCheckingIn(b); }} title="Check it in for the member">
                          <ArrowUpFromLine size={14} aria-hidden="true" /> Check in
                        </button>
                        <button className="btn btn--sm btn--ghost" onClick={() => { setMessage(null); setExtending(b); }}>
                          <CalendarPlus size={14} aria-hidden="true" /> Extend
                        </button>
                        <button className="btn btn--sm btn--ghost text-danger" onClick={() => { setMessage(null); setLosing(b); }}>
                          <PackageX size={14} aria-hidden="true" /> Lost
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td className="table__empty" colSpan={6}>
                <div className="empty-state">
                  <span className="empty-state__icon"><Inbox size={24} /></span>
                  <h3>{query ? "No matching loans" : filter === "overdue" ? "Nothing overdue" : filter === "closed" ? "No closed loans yet" : "Nothing is out right now"}</h3>
                </div>
              </td></tr>}
            </tbody>
          </table></div>
        )}
      </section>

      {extending && <ExtendDialog loan={extending} onClose={() => setExtending(null)} onDone={d => setMessage(`${extending.borrowerName} now has until ${formatDate(d)}.`)} />}
      {losing && <LostDialog loan={losing} onClose={() => setLosing(null)} onDone={() => setMessage(`${losing.componentName} marked lost. The total went down by ${losing.quantity}.`)} />}
      {checkingIn && (
        <ReturnDialog item={itemOf(checkingIn)} borrow={checkingIn} onClose={() => setCheckingIn(null)}
          onConfirm={async req => {
            await returnIt.mutateAsync(req);
            setMessage(`Checked in ${req.quantity} × ${checkingIn.componentName} for ${checkingIn.borrowerName}.`);
          }} />
      )}
    </>
  );
}

function ExtendDialog({ loan, onClose, onDone }: { loan: BorrowRecord; onClose: () => void; onDone: (iso: string) => void }) {
  const extend = useAction((d: string) => extendLoan(loan.id, d));
  const today = toDateInput(new Date());
  const [dueDate, setDueDate] = useState(toDateInput(addDays(7, loan.dueAt && new Date(loan.dueAt) > new Date() ? new Date(loan.dueAt) : new Date())));
  const [error, setError] = useState<string | null>(null);
  const dateError = !dueDate ? "Choose a date." : dueDate < today ? "The date can't be in the past." : null;
  return (
    <Dialog title={`Extend ${loan.componentName}`} description={<>{loan.borrowerName} · due {formatDate(loan.dueAt)}</>} onClose={onClose}>
      <div className="form mt-4">
        <div className={dateError ? "field has-error" : "field"}>
          <label htmlFor="extend-date" className="required">New return date</label>
          <input id="extend-date" type="date" min={today} value={dueDate} onChange={e => setDueDate(e.target.value)} />
          {dateError && <p className="field__error">{dateError}</p>}
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" disabled={!!dateError || extend.isPending} onClick={async () => {
            setError(null);
            try { const b = await extend.mutateAsync(dueDate); onDone(b.dueAt ?? dueDate); onClose(); }
            catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
          }}>Save date</button>
        </div>
      </div>
    </Dialog>
  );
}

function LostDialog({ loan, onClose, onDone }: { loan: BorrowRecord; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [requestId] = useState(newRequestId);
  const lose = useAction(() => markLost(loan.id, note.trim() || undefined, requestId));
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={`Mark ${loan.componentName} as lost?`} description={<>{loan.borrowerName} still has {loan.assetTag ?? loan.quantity}</>} onClose={onClose}>
      <div className="form mt-4">
        <div className="alert alert--warning">
          <PackageX size={18} aria-hidden="true" />
          <span>This closes the loan and takes {loan.quantity} out of the club's total. It shows on the dashboard as unaccounted. You can't undo it.</span>
        </div>
        <div className="field">
          <label htmlFor="lost-note">What happened? (optional)</label>
          <textarea id="lost-note" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Left at the competition venue" />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button className="btn btn--ghost" onClick={onClose}>Keep the loan</button>
          <button className="btn btn--danger" disabled={lose.isPending} onClick={async () => {
            setError(null);
            try { await lose.mutateAsync(undefined); onDone(); onClose(); }
            catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
          }}>Mark as lost</button>
        </div>
      </div>
    </Dialog>
  );
}
