import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, CircleCheck, Inbox, MapPin, Pencil, Plus, Scale } from "lucide-react";
import type { FilamentSpool } from "../../types/inventory";
import { useAction, useSpools } from "../../hooks/queries";
import { archiveSpool, correctWeight, newRequestId, saveSpool, type SpoolInput } from "../../services";
import Dialog from "../../components/Dialog";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { SpoolMeter, SpoolStatus, swatchOf } from "../Filament";

export default function AdminFilament() {
  const spools = useSpools({ includeArchived: true });
  const [editing, setEditing] = useState<FilamentSpool | "new" | null>(null);
  const [weighing, setWeighing] = useState<FilamentSpool | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const archive = useAction((a: { code: string; archived: boolean }) => archiveSpool(a.code, a.archived), ["spools", "spool"]);
  const visible = useMemo(() => (spools.data ?? []).filter(s => showArchived || !s.archived), [spools.data, showArchived]);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Filament</h1><p>Add spools, weigh them to correct what's left, and archive empty ones.</p></div>
        <button className="btn btn--primary" onClick={() => { setMessage(null); setEditing("new"); }}><Plus size={16} aria-hidden="true" /> Add spool</button>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <section className="panel">
        <label className="check mb-4"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /><span>Show archived spools</span></label>
        {spools.error ? <QueryError error={spools.error} onRetry={() => void spools.refetch()} />
          : spools.isLoading ? <SkeletonRows rows={3} height={56} />
          : (
          <div className="table-wrap table-wrap--cards"><table className="table">
            <thead><tr><th>Code</th><th>Spool</th><th>Left</th><th>Storage location</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map(s => (
                <tr key={s.id}>
                  <td className="cell-id"><Link className="table__id" to={`/filament/${s.id}`}>{s.id}</Link></td>
                  <td className="cell-title table__primary">
                    <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}><span className="swatch-dot" style={{ background: swatchOf(s.color) }} aria-hidden="true" />{s.color} {s.material}</span>
                    <span className="text-xs text-muted">{s.brand} · {s.diameterMm ?? 1.75} mm</span>
                  </td>
                  <td className="cell-meta" style={{ minWidth: 140 }}><span className="tabular">{Math.round(s.remainingWeightGrams)} / {Math.round(s.initialWeightGrams)} g</span><SpoolMeter spool={s} /></td>
                  <td className="cell-footer"><span className="location"><MapPin size={14} aria-hidden="true" />{s.location}</span></td>
                  <td className="cell-status">{s.archived ? <span className="badge badge--neutral">Archived</span> : <SpoolStatus spool={s} />}</td>
                  <td className="cell-toggle cell-actions">
                    <div className="row row--end table-actions">
                      <button className="btn btn--sm btn--ghost" onClick={() => { setMessage(null); setWeighing(s); }}><Scale size={14} aria-hidden="true" /> Weigh</button>
                      <button className="btn btn--sm btn--ghost" onClick={() => { setMessage(null); setEditing(s); }}><Pencil size={14} aria-hidden="true" /> Edit</button>
                      <button className="btn btn--sm btn--ghost" aria-label={s.archived ? `Bring back ${s.id}` : `Archive ${s.id}`} title={s.archived ? "Bring back" : "Archive"}
                        onClick={async () => { await archive.mutateAsync({ code: s.id, archived: !s.archived }); setMessage(`${s.id} ${s.archived ? "is back" : "archived"}.`); }}>
                        {s.archived ? <ArchiveRestore size={14} aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td className="table__empty" colSpan={6}><div className="empty-state"><span className="empty-state__icon"><Inbox size={24} /></span><h3>No spools yet</h3></div></td></tr>}
            </tbody>
          </table></div>
        )}
      </section>

      {editing && <SpoolDialog spool={editing === "new" ? null : editing} onClose={() => setEditing(null)} onDone={setMessage} />}
      {weighing && <WeighDialog spool={weighing} onClose={() => setWeighing(null)} onDone={setMessage} />}
    </>
  );
}

function SpoolDialog({ spool, onClose, onDone }: { spool: FilamentSpool | null; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({
    brand: spool?.brand ?? "", material: spool?.material ?? "PLA", color: spool?.color ?? "",
    diameterMm: (spool?.diameterMm ?? 1.75) as 1.75 | 2.85, initialWeightGrams: spool?.initialWeightGrams ?? 1000,
    tareGrams: spool?.tareGrams ?? 250, lowThresholdGrams: spool?.lowThresholdGrams ?? 100, location: spool?.location ?? "", notes: spool?.notes ?? "",
  });
  const save = useAction((input: SpoolInput) => saveSpool(input), ["spools", "spool"]);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(x => ({ ...x, [k]: v }));
  const missing = !f.brand.trim() || !f.material.trim() || !f.color.trim() || !f.location.trim() || !(f.initialWeightGrams > 0);

  async function submit(e: FormEvent) {
    e.preventDefault(); setTouched(true);
    if (missing || save.isPending) return;
    setError(null);
    try {
      const s = await save.mutateAsync({ code: spool?.id, ...f, notes: f.notes || undefined });
      onDone(spool ? `${s.id} saved.` : `${s.id} added: ${s.color} ${s.material}, ${Math.round(s.remainingWeightGrams)} g.`);
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
  }

  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Dialog title={spool ? `Edit ${spool.id}` : "Add a spool"} description={spool ? "To change what's left, use Weigh." : "A new spool starts full."} onClose={onClose}>
      <form className="form mt-4" onSubmit={submit} noValidate>
        <div className="form__row">
          <div className={touched && !f.material.trim() ? "field has-error" : "field"}><label htmlFor="sp-mat" className="required">Material</label>
            <input id="sp-mat" list="materials" value={f.material} onChange={e => set("material", e.target.value)} />
            <datalist id="materials"><option value="PLA" /><option value="PETG" /><option value="ABS" /><option value="TPU" /><option value="ASA" /></datalist></div>
          <div className={touched && !f.color.trim() ? "field has-error" : "field"}><label htmlFor="sp-color" className="required">Colour</label>
            <input id="sp-color" value={f.color} onChange={e => set("color", e.target.value)} placeholder="e.g. Black" /></div>
        </div>
        <div className="form__row">
          <div className={touched && !f.brand.trim() ? "field has-error" : "field"}><label htmlFor="sp-brand" className="required">Brand</label>
            <input id="sp-brand" value={f.brand} onChange={e => set("brand", e.target.value)} placeholder="e.g. eSun" /></div>
          <div className="field"><label htmlFor="sp-dia">Diameter</label>
            <select id="sp-dia" value={f.diameterMm} onChange={e => set("diameterMm", Number(e.target.value) as 1.75 | 2.85)}>
              <option value={1.75}>1.75 mm</option><option value={2.85}>2.85 mm</option></select></div>
        </div>
        <div className="form__row">
          <div className="field"><label htmlFor="sp-net" className="required">Filament on a new spool (g)</label>
            <input id="sp-net" type="number" min={1} value={f.initialWeightGrams} onChange={e => set("initialWeightGrams", num(e.target.value))} /></div>
          <div className="field"><label htmlFor="sp-tare">Empty spool weight (g)</label>
            <input id="sp-tare" type="number" min={0} value={f.tareGrams} onChange={e => set("tareGrams", num(e.target.value))} />
            <p className="field__hint">Subtracted from the scale reading.</p></div>
        </div>
        <div className="form__row">
          <div className={touched && !f.location.trim() ? "field has-error" : "field"}><label htmlFor="sp-loc" className="required">Storage location</label>
            <input id="sp-loc" value={f.location} onChange={e => set("location", e.target.value)} placeholder="Printer shelf · Top" /></div>
          <div className="field"><label htmlFor="sp-low">Low warning at (g)</label>
            <input id="sp-low" type="number" min={0} value={f.lowThresholdGrams} onChange={e => set("lowThresholdGrams", num(e.target.value))} /></div>
        </div>
        <div className="field"><label htmlFor="sp-notes">Notes</label>
          <input id="sp-notes" value={f.notes} onChange={e => set("notes", e.target.value)} placeholder="e.g. Dry for 4 hours before printing" /></div>
        {touched && missing && <p className="field__error">Fill in the starred fields.</p>}
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>{spool ? "Save" : "Add spool"}</button>
        </div>
      </form>
    </Dialog>
  );
}

// Put the spool on the scale, type the reading, the database works out what's left
function WeighDialog({ spool, onClose, onDone }: { spool: FilamentSpool; onClose: () => void; onDone: (m: string) => void }) {
  const [gross, setGross] = useState("");
  const [reason, setReason] = useState("Weighed on the scale");
  const [requestId] = useState(newRequestId);
  const weigh = useAction(() => correctWeight(spool.id, Number(gross), reason, requestId), ["spools", "spool"]);
  const [error, setError] = useState<string | null>(null);
  const tare = spool.tareGrams ?? 0;
  const value = Number(gross);
  const left = gross === "" || Number.isNaN(value) ? null : Math.max(0, value - tare);
  return (
    <Dialog title={`Weigh ${spool.id}`} description={<>{spool.color} {spool.material} · the app thinks {Math.round(spool.remainingWeightGrams)} g are left</>} onClose={onClose}>
      <div className="form mt-4">
        <div className="field">
          <label htmlFor="weigh-gross" className="required">Scale reading, with the spool (g)</label>
          <input id="weigh-gross" type="number" min={0} step={1} value={gross} onChange={e => setGross(e.target.value)} placeholder={String(Math.round(spool.grossGrams ?? 0))} />
          <p className="field__hint">{left === null ? `The empty spool (${Math.round(tare)} g) is subtracted for you.` : `That's ${Math.round(left)} g of filament left.`}</p>
        </div>
        <div className="field">
          <label htmlFor="weigh-reason" className="required">Reason</label>
          <input id="weigh-reason" value={reason} onChange={e => setReason(e.target.value)} />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" disabled={left === null || !reason.trim() || weigh.isPending} onClick={async () => {
            setError(null);
            try { const s = await weigh.mutateAsync(undefined); onDone(`${s.id} now shows ${Math.round(s.remainingWeightGrams)} g left.`); onClose(); }
            catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
          }}>Save weight</button>
        </div>
      </div>
    </Dialog>
  );
}
