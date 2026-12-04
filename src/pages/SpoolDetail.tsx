import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CircleCheck, History, Info, MapPin, Printer, Scale } from "lucide-react";
import type { FilamentSpool } from "../types/inventory";
import { useAction, useSpool } from "../hooks/queries";
import { AppError, logUsage, newRequestId } from "../services";
import Dialog from "../components/Dialog";
import { Empty, QueryError } from "../components/QueryState";
import { NotFound } from "./Placeholder";
import { SpoolMeter, SpoolStatus, swatchOf } from "./Filament";
import { formatDateTime } from "../lib/format";

export default function SpoolDetail() {
  const { code = "" } = useParams();
  const spool = useSpool(code);
  const [logging, setLogging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (spool.isLoading) return <main className="page"><div className="skeleton" style={{ height: 320, borderRadius: "var(--radius-lg)" }} /></main>;
  if (spool.error) {
    if (spool.error instanceof AppError && spool.error.code === "not_found") return <NotFound />;
    return <main className="page"><QueryError error={spool.error} onRetry={() => void spool.refetch()} /></main>;
  }
  const { spool: s, history } = spool.data!;
  const empty = s.status === "empty";

  return (
    <main className="page">
      <Link className="back-link" to="/filament"><ArrowLeft size={16} aria-hidden="true" /> Filament</Link>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <section className="detail">
        <div className="detail__media spool-media">
          <span className="spool-media__reel" style={{ ["--reel" as string]: swatchOf(s.color) }} aria-hidden="true" />
        </div>
        <div className="detail__body">
          <div className="row">
            <span className="badge badge--neutral badge--tag"><Printer size={12} aria-hidden="true" />{s.material}</span>
            <SpoolStatus spool={s} />
          </div>
          <h1>{s.color} {s.material}</h1>
          <p className="text-muted">{s.brand} · {s.diameterMm ?? 1.75} mm · {s.id}</p>

          <dl className="facts">
            <div className="fact fact--highlight fact--wide">
              <dt>Where to find it</dt>
              <dd className="detail__location"><MapPin size={20} aria-hidden="true" />{s.location}</dd>
            </div>
            <div className="fact"><dt>Left on the spool</dt><dd className="detail__number">{Math.round(s.remainingWeightGrams)} g</dd></div>
            <div className="fact fact--wide">
              <dt>Of {Math.round(s.initialWeightGrams)} g when new</dt>
              <dd className="mt-2"><SpoolMeter spool={s} /></dd>
            </div>
          </dl>

          {empty && (
            <div className="alert alert--warning"><Info size={18} aria-hidden="true" /><span>This spool is empty. Pick another one or ask the committee for a new spool.</span></div>
          )}
          {!empty && s.low && (
            <div className="alert alert--warning"><Info size={18} aria-hidden="true" /><span>Running low. Make sure there's enough for your print before you start.</span></div>
          )}

          <div className="btn-group detail__actions">
            <button className="btn btn--primary btn--lg" disabled={empty} onClick={() => { setMessage(null); setLogging(true); }}>
              <Scale size={18} aria-hidden="true" /> Log what I used
            </button>
          </div>

          {s.notes && <section className="card card--soft"><h3>Notes</h3><p className="mt-2">{s.notes}</p></section>}
        </div>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div className="panel__title">
            <span className="panel__icon"><History size={20} aria-hidden="true" /></span>
            <div><h2>Recent use</h2><p>Prints logged on this spool, newest first.</p></div>
          </div>
        </div>
        {history.filter(h => h.kind !== "create").length ? (
          <ul className="list">
            {history.filter(h => h.kind !== "create").map(h => (
              <li className="list__item" key={h.id}>
                <div className="stack-sm" style={{ minWidth: 0 }}>
                  <span className="text-strong">{h.kind === "usage" ? (h.project ?? "Print") : "Weighed on the scale"}</span>
                  <span className="text-sm text-muted">
                    {h.mine ? "You" : h.recordedByName ?? "A member"} · {formatDateTime(h.recordedAt)}{h.reason ? ` · ${h.reason}` : ""}
                  </span>
                </div>
                <span className={`badge ${h.kind === "usage" ? "badge--neutral" : "badge--info"}`}>
                  {h.kind === "usage" ? `−${Math.round(h.gramsUsed)} g` : `${h.gramsUsed >= 0 ? "+" : "−"}${Math.abs(Math.round(h.gramsUsed))} g`}
                </span>
              </li>
            ))}
          </ul>
        ) : <Empty icon={<Printer size={24} />} title="Nothing logged yet"><p>Usage shows up here once someone logs a print.</p></Empty>}
      </section>

      {logging && (
        <LogUsageDialog
          spool={s}
          onClose={() => setLogging(false)}
          onDone={(grams, left) => setMessage(`Logged ${grams} g. ${Math.round(left)} g left on this spool.`)}
        />
      )}
    </main>
  );
}

function LogUsageDialog({ spool, onClose, onDone }: { spool: FilamentSpool; onClose: () => void; onDone: (grams: number, left: number) => void }) {
  const log = useAction((a: { grams: number; project: string; id: string }) => logUsage(spool.id, a.grams, a.project || undefined, a.id), ["spool", "spools"]);
  const [grams, setGrams] = useState("");
  const [project, setProject] = useState("");
  const [requestId] = useState(newRequestId);
  const [error, setError] = useState<string | null>(null);
  const left = spool.remainingWeightGrams;
  const value = Number(grams);
  const gramsError = !grams ? "Enter how many grams the print used." : Number.isNaN(value) || value <= 0 ? "Enter a number above 0."
    : value > left ? `Only ${Math.round(left)} g left on this spool.` : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (gramsError || log.isPending) return;
    setError(null);
    try {
      const updated = await log.mutateAsync({ grams: Math.round(value * 10) / 10, project: project.trim(), id: requestId });
      onDone(Math.round(value * 10) / 10, updated.remainingWeightGrams);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Please try again.");
    }
  }

  return (
    <Dialog title={`Log usage on ${spool.color} ${spool.material}`} description={<span className="location"><MapPin size={14} aria-hidden="true" />{spool.location} · {Math.round(left)} g left</span>} onClose={onClose}>
      <form className="form mt-4" onSubmit={submit} noValidate>
        <div className={grams && gramsError ? "field has-error" : "field"}>
          <label htmlFor="usage-grams" className="required">Grams used</label>
          <input id="usage-grams" type="number" inputMode="decimal" min={0.1} step={0.1} value={grams} onChange={e => setGrams(e.target.value)} placeholder="e.g. 42" />
          {grams && gramsError ? <p className="field__error">{gramsError}</p> : <p className="field__hint">The slicer shows this before you print.</p>}
        </div>
        <div className="field">
          <label htmlFor="usage-project">What did you print? (optional)</label>
          <input id="usage-project" value={project} onChange={e => setProject(e.target.value)} placeholder="e.g. Drone arm v3" />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={!!gramsError || log.isPending}>
            {log.isPending ? <><span className="spinner" aria-hidden="true" /> Saving…</> : "Log usage"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
