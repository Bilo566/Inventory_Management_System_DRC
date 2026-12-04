import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, Check, CircleCheck, Inbox, MapPin, X } from "lucide-react";
import type { BorrowRecord } from "../../types/inventory";
import { useAction, useRequests } from "../../hooks/queries";
import { approve, newRequestId, reject } from "../../services";
import { useAuth } from "../../auth/AuthProvider";
import Dialog from "../../components/Dialog";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { formatDate, toDateInput } from "../../lib/format";

/* Borrow requests for items that need approval (expensive parts).
   First built by Member 2 on sample data (member2-phase1), now on the live queue. */

export default function AdminOrders() {
  const { member } = useAuth();
  const requests = useRequests();
  const approveIt = useAction((a: { id: string; dueDate?: string; requestId: string }) => approve(a.id, { dueDate: a.dueDate, requestId: a.requestId }));
  const rejectIt = useAction((a: { id: string; note?: string }) => reject(a.id, a.note));
  const [confirmReject, setConfirmReject] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [approving, setApproving] = useState<BorrowRecord | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Oldest request first — first come, first served (the database already sorts them)
  const pending = requests.data ?? [];

  async function doReject(b: BorrowRecord) {
    setError(null);
    try {
      await rejectIt.mutateAsync({ id: b.id, note: rejectNote.trim() || undefined });
      setConfirmReject(null); setRejectNote("");
      setMessage(`Rejected ${b.borrowerName}'s request for ${b.componentName}.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't reject. Please try again."); }
  }

  return (
    <>
      <header className="page-header">
        <div className="page-header__text">
          <h1>Orders</h1>
          <p>Borrow requests for parts that need approval. Approving takes the parts out of stock.</p>
        </div>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <section className="panel">
        <div className="panel__header">
          <div className="panel__title"><div><h2>Waiting for approval</h2><p>{pending.length} {pending.length === 1 ? "request" : "requests"}, oldest first</p></div></div>
        </div>

        {requests.error ? <QueryError error={requests.error} onRetry={() => void requests.refetch()} />
          : requests.isLoading ? <SkeletonRows rows={3} height={72} />
          : pending.length ? (
          <ul className="list">
            {pending.map(b => {
              const available = b.available ?? 0;
              const enough = available >= b.quantity;
              const own = b.borrowerId === member?.id;
              return (
                <li className="list__item" key={b.id} style={{ flexWrap: "wrap" }}>
                  <div className="stack-sm" style={{ minWidth: 0, flex: "1 1 260px" }}>
                    <Link className="text-strong" to={`/items/${b.componentId}`}>{b.quantity} × {b.componentName}</Link>
                    <span className="text-sm text-muted">{b.borrowerName} · requested {formatDate(b.requestedAt)} · return by {formatDate(b.dueAt)}</span>
                    <span className="location text-sm text-muted"><MapPin size={14} aria-hidden="true" />{b.location} · {available} available</span>
                  </div>

                  {confirmReject === b.id ? (
                    <div className="row row--end reject-confirm">
                      <label className="sr-only" htmlFor={`note-${b.id}`}>Reason (optional)</label>
                      <input id={`note-${b.id}`} className="input-inline" placeholder="Reason (optional)" value={rejectNote} onChange={e => setRejectNote(e.target.value)} />
                      <button className="btn btn--sm btn--ghost" onClick={() => { setConfirmReject(null); setRejectNote(""); }}>Keep</button>
                      <button className="btn btn--sm btn--danger" disabled={rejectIt.isPending} onClick={() => void doReject(b)}>Yes, reject</button>
                    </div>
                  ) : (
                    <div className="row row--end">
                      {!enough && <span className="badge badge--danger">Only {available} in stock</span>}
                      {own && <span className="badge badge--neutral">Your request</span>}
                      <button className="btn btn--sm btn--danger" onClick={() => { setMessage(null); setConfirmReject(b.id); }}>
                        <X size={14} aria-hidden="true" />Reject
                      </button>
                      <button className="btn btn--sm" disabled={!enough || own} title={own ? "Another manager has to approve your own request" : undefined}
                        onClick={() => { setMessage(null); setError(null); setApproving(b); }}>
                        <Check size={14} aria-hidden="true" />Approve
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon"><Inbox size={24} aria-hidden="true" /></span>
            <h3>No requests waiting</h3>
            <p>New requests for parts that need approval show up here.</p>
          </div>
        )}
      </section>

      {approving && (
        <ApproveDialog
          request={approving}
          onClose={() => setApproving(null)}
          onConfirm={async (dueDate, requestId) => {
            await approveIt.mutateAsync({ id: approving.id, dueDate, requestId });
            setMessage(`Approved ${approving.quantity} × ${approving.componentName} for ${approving.borrowerName}.`);
          }}
        />
      )}
    </>
  );
}

// Lets the manager keep the member's date or pick a new one before handing it out
function ApproveDialog({ request, onClose, onConfirm }: {
  request: BorrowRecord; onClose: () => void; onConfirm: (dueDate: string | undefined, requestId: string) => Promise<void>;
}) {
  const asked = request.dueAt ? toDateInput(new Date(request.dueAt)) : "";
  const today = toDateInput(new Date());
  const [dueDate, setDueDate] = useState(asked < today ? today : asked);
  const [requestId] = useState(newRequestId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateError = !dueDate ? "Choose a return date." : dueDate < today ? "The date can't be in the past." : null;

  async function submit() {
    if (dateError || saving) return;
    setSaving(true); setError(null);
    try { await onConfirm(dueDate === asked ? undefined : dueDate, requestId); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't approve. Please try again."); setSaving(false); }
  }

  return (
    <Dialog title={`Approve ${request.quantity} × ${request.componentName}`} description={<>For {request.borrowerName} · pick up from {request.location}</>} onClose={onClose}>
      <div className="form mt-4">
        <div className={dateError ? "field has-error" : "field"}>
          <label htmlFor="approve-due" className="required">Return by</label>
          <input id="approve-due" type="date" min={today} value={dueDate} onChange={e => setDueDate(e.target.value)} />
          {dateError ? <p className="field__error">{dateError}</p>
            : <p className="field__hint">{asked && asked < today ? "The member's date has passed, so it starts from today." : "The date the member asked for. Change it if needed."}</p>}
        </div>
        <div className="alert alert--info"><CalendarClock size={18} aria-hidden="true" /><span>The member gets an email and a notice that it's approved.</span></div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn--primary" disabled={!!dateError || saving} onClick={() => void submit()}>
            {saving ? <><span className="spinner" aria-hidden="true" /> Approving…</> : "Approve"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
