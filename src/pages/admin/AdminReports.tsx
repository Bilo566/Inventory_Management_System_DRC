import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CircleCheck, Flag, ImageOff, MapPin } from "lucide-react";
import type { Report, ReportResolution } from "../../types/inventory";
import { useAction, useReports } from "../../hooks/queries";
import { newRequestId, reportPhotoUrl, resolveReport } from "../../services";
import Dialog from "../../components/Dialog";
import { Empty, QueryError, SkeletonRows } from "../../components/QueryState";
import { formatDate } from "../../lib/format";

const kindText: Record<string, string> = { damaged: "Damaged", missing_parts: "Missing parts", lost: "Lost", other: "Other" };
const resolutionText: Record<ReportResolution, string> = {
  restored: "Back on the shelf", written_off: "Written off", repair: "Sent for repair", no_action: "No action",
};

// Which outcomes fit a report, mirrors the database's rules so the dialog never offers a refused one
function choicesFor(r: Report): { value: ReportResolution; label: string; hint: string }[] {
  if (r.tracking === "unit") return [
    { value: "restored", label: "It's fine", hint: "The device goes back to available." },
    { value: "repair", label: "Send for repair", hint: "Stays out of stock until someone marks it fixed." },
    { value: "written_off", label: "Write off", hint: "The device is retired and leaves the total." },
    { value: "no_action", label: "No action", hint: "Close the report and leave the device as it is." },
  ];
  if (r.heldQuantity > 0) return [
    { value: "restored", label: "Put back on the shelf", hint: `The ${r.heldQuantity} held go back to available.` },
    { value: "written_off", label: "Write off", hint: `The ${r.heldQuantity} held leave the total.` },
  ];
  return [
    { value: "written_off", label: "Write off", hint: `Takes ${r.quantity} off the shelf and out of the total.` },
    { value: "no_action", label: "No action", hint: "Close the report, stock stays as it is." },
  ];
}

export default function AdminReports() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const reports = useReports(status);
  const [resolving, setResolving] = useState<Report | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Reports</h1><p>Damaged returns and problems members found. Decide what happens to each one.</p></div>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <div className="tabs" role="tablist" aria-label="Report status">
        {(["open", "resolved"] as const).map(s => (
          <button key={s} role="tab" aria-selected={status === s} className={status === s ? "tab is-active" : "tab"} onClick={() => { setMessage(null); setStatus(s); }}>
            {s === "open" ? "To check" : "Resolved"}
          </button>
        ))}
      </div>

      {reports.error ? <QueryError error={reports.error} onRetry={() => void reports.refetch()} />
        : reports.isLoading ? <SkeletonRows rows={3} height={120} />
        : reports.data!.length ? (
          <div className="stack">
            {reports.data!.map(r => (
              <article className="panel report-card" key={r.id}>
                <ReportPhoto path={r.photoPath} />
                <div className="stack-sm report-card__body">
                  <div className="row">
                    <span className={`badge ${r.kind === "lost" ? "badge--danger" : "badge--warning"}`}>{kindText[r.kind]}</span>
                    {r.heldQuantity > 0 && <span className="badge badge--info">{r.heldQuantity} held off the shelf</span>}
                    {r.borrowId && <span className="badge badge--neutral">From a return</span>}
                  </div>
                  <h3><Link to={`/admin/items/${r.componentId}`}>{r.assetTag ? `${r.componentName} (${r.assetTag})` : `${r.quantity} × ${r.componentName}`}</Link></h3>
                  <p>{r.description}</p>
                  <span className="text-sm text-muted">{r.reportedByName} · {formatDate(r.reportedAt)} · <span className="location"><MapPin size={12} aria-hidden="true" />{r.location}</span></span>
                  {r.status === "resolved" && (
                    <span className="text-sm"><b>{resolutionText[r.resolution!]}</b> by {r.resolvedByName} on {formatDate(r.resolvedAt)}{r.resolutionNote ? ` · “${r.resolutionNote}”` : ""}</span>
                  )}
                </div>
                {r.status === "open" && (
                  <div className="report-card__actions">
                    <button className="btn btn--primary btn--sm" onClick={() => { setMessage(null); setResolving(r); }}>Decide</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="card">
            <Empty icon={<Flag size={24} />} title={status === "open" ? "Nothing to check" : "No resolved reports yet"}>
              <p>{status === "open" ? "Damaged returns and member reports show up here." : "Decided reports are kept here for reference."}</p>
            </Empty>
          </div>
        )}

      {resolving && <ResolveDialog report={resolving} onClose={() => setResolving(null)} onDone={text => setMessage(text)} />}
    </>
  );
}

// Private bucket, so each photo needs a short-lived link
function ReportPhoto({ path }: { path?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (path) reportPhotoUrl(path).then(u => { if (alive) setUrl(u); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [path]);
  if (!path) return <div className="report-card__photo is-empty"><ImageOff size={28} aria-hidden="true" /><span className="text-xs">No photo</span></div>;
  return (
    <a className="report-card__photo" href={url ?? undefined} target="_blank" rel="noreferrer" aria-label="Open the photo">
      {url && !failed ? <img src={url} alt="Photo from the report" /> : <span className="skeleton" style={{ width: "100%", height: "100%" }} />}
    </a>
  );
}

function ResolveDialog({ report, onClose, onDone }: { report: Report; onClose: () => void; onDone: (text: string) => void }) {
  const choices = choicesFor(report);
  const [choice, setChoice] = useState<ReportResolution>(choices[0].value);
  const [note, setNote] = useState("");
  const [requestId] = useState(newRequestId);
  const resolve = useAction(() => resolveReport(report.id, choice, note.trim() || undefined, requestId));
  const [error, setError] = useState<string | null>(null);
  const picked = choices.find(c => c.value === choice)!;

  return (
    <Dialog title={`Decide: ${report.componentName}`} description={<>{kindText[report.kind]} · reported by {report.reportedByName}</>} onClose={onClose}>
      <div className="form mt-4">
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field__label required">What happens to it?</legend>
          <div className="chips mt-2">
            {choices.map(c => (
              <label className="chip" key={c.value}>
                <input type="radio" name="resolution" checked={choice === c.value} onChange={() => setChoice(c.value)} />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
          <p className="field__hint">{picked.hint}</p>
        </fieldset>
        <div className="field">
          <label htmlFor="resolve-note">Note for the member (optional)</label>
          <textarea id="resolve-note" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Bent pin straightened, works fine" />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button className={choice === "written_off" ? "btn btn--danger" : "btn btn--primary"} disabled={resolve.isPending} onClick={async () => {
            setError(null);
            try { await resolve.mutateAsync(undefined); onDone(`${report.componentName}: ${resolutionText[choice].toLowerCase()}.`); onClose(); }
            catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
          }}>{resolve.isPending ? "Saving…" : `Confirm: ${picked.label.toLowerCase()}`}</button>
        </div>
      </div>
    </Dialog>
  );
}
