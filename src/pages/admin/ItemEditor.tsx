import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Archive, ArchiveRestore, ArrowLeft, CircleCheck, Cpu, ImagePlus, Package, Plus, Save, Trash2, X } from "lucide-react";
import type { ComponentItem, DeviceUnit, TrackingMode, UnitStatus } from "../../types/inventory";
import { isAdmin, useAuth } from "../../auth/AuthProvider";
import { useAction, useCategories, useItem, useMovements, useUnits } from "../../hooks/queries";
import {
  AppError, adjustStock, archiveItem, deleteItem, newRequestId, saveItem, saveUnit, setUnitStatus, uploadItemImage,
} from "../../services";
import Dialog from "../../components/Dialog";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { NotFound } from "../Placeholder";
import { formatDateTime } from "../../lib/format";

interface FormState {
  name: string; categoryId: string; location: string; partNumber: string; specs: string; notes: string;
  minimumStock: number; requiresApproval: boolean; tracking: TrackingMode; initialQuantity: number; imagePath: string;
}

const blank: FormState = {
  name: "", categoryId: "", location: "", partNumber: "", specs: "", notes: "",
  minimumStock: 0, requiresApproval: false, tracking: "count", initialQuantity: 0, imagePath: "",
};

const fromItem = (i: ComponentItem): FormState => ({
  name: i.name, categoryId: i.categoryId ?? "", location: i.location, partNumber: i.partNumber ?? "", specs: i.specs ?? "",
  notes: i.notes ?? "", minimumStock: i.minimumStock, requiresApproval: !!i.requiresApproval, tracking: i.tracking ?? "count",
  initialQuantity: 0, imagePath: i.imagePath ?? "",
});

export default function ItemEditor() {
  const { code } = useParams();
  const isNew = !code;
  const navigate = useNavigate();
  const { member } = useAuth();
  const details = useItem(code ?? "");
  const categories = useCategories();
  const save = useAction(saveItem);
  const [form, setForm] = useState<FormState>(blank);
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const item = details.data?.item;

  useEffect(() => { if (item) { setForm(fromItem(item)); setImagePreview(item.imageUrl ?? null); } }, [item]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm(f => ({ ...f, [k]: v }));
  const errors = {
    name: !form.name.trim() ? "Give the item a name." : null,
    categoryId: !form.categoryId ? "Choose a category." : null,
    location: !form.location.trim() ? "Say where it's stored, e.g. Cabinet B · Bin 1." : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  async function pickImage(file?: File) {
    if (!file) return;
    setUploading(true); setError(null);
    try {
      const path = await uploadItemImage(file);
      set("imagePath", path);
      setImagePreview(URL.createObjectURL(file));
    } catch (err) {
      setError(err instanceof AppError && err.code === "invalid_input" ? "Use a JPG, PNG or WebP picture up to 2 MB." : err instanceof Error ? err.message : "Upload failed.");
    } finally { setUploading(false); }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalid || save.isPending) return;
    setError(null); setMessage(null);
    try {
      const saved = await save.mutateAsync({
        code: code, name: form.name, categoryId: form.categoryId, location: form.location, partNumber: form.partNumber,
        specs: form.specs, notes: form.notes, minimumStock: form.minimumStock, requiresApproval: form.requiresApproval,
        imagePath: form.imagePath, ...(isNew ? { tracking: form.tracking, initialQuantity: form.tracking === "count" ? form.initialQuantity : 0 } : {}),
      });
      if (isNew) navigate(`/admin/items/${saved.id}`, { replace: true, state: { created: true } });
      else setMessage("Saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
  }

  if (!isNew && details.isLoading) return <SkeletonRows rows={4} height={90} />;
  if (!isNew && details.error) {
    if (details.error instanceof AppError && details.error.code === "not_found") return <NotFound />;
    return <QueryError error={details.error} onRetry={() => void details.refetch()} />;
  }

  const fieldClass = (k: keyof typeof errors) => (touched && errors[k] ? "field has-error" : "field");

  return (
    <>
      <Link className="back-link" to="/admin/items"><ArrowLeft size={16} aria-hidden="true" /> Items</Link>
      <header className="page-header">
        <div className="page-header__text">
          {item && <p className="eyebrow">{item.id}{item.archived ? " · archived" : ""}</p>}
          <h1>{isNew ? "Add an item" : item?.name}</h1>
          {item && <p>{item.quantity} available of {item.totalQuantity} owned{item.onLoan ? ` · ${item.onLoan} on loan` : ""}{item.held ? ` · ${item.held} held for checks` : ""}</p>}
        </div>
        {item && <Link className="btn" to={`/items/${item.id}`}>See the member page</Link>}
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <form className="panel form" onSubmit={submit} noValidate>
        <div className="panel__title"><span className="panel__icon"><Package size={20} aria-hidden="true" /></span><div><h2>Details</h2><p>What members see on the item page.</p></div></div>

        <div className="editor-grid">
          <div className="form">
            <div className={fieldClass("name")}>
              <label htmlFor="item-name" className="required">Name</label>
              <input id="item-name" value={form.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Ultrasonic distance sensor" />
              {touched && errors.name && <p className="field__error">{errors.name}</p>}
            </div>
            <div className="form__row">
              <div className={fieldClass("categoryId")}>
                <label htmlFor="item-category" className="required">Category</label>
                <select id="item-category" value={form.categoryId} onChange={e => set("categoryId", e.target.value)}>
                  <option value="">Choose…</option>
                  {(categories.data ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {touched && errors.categoryId ? <p className="field__error">{errors.categoryId}</p> : <p className="field__hint"><Link to="/admin/categories">Manage categories</Link></p>}
              </div>
              <div className="field">
                <label htmlFor="item-part">Part number</label>
                <input id="item-part" value={form.partNumber} onChange={e => set("partNumber", e.target.value)} placeholder="e.g. HC-SR04" />
              </div>
            </div>
            <div className={fieldClass("location")}>
              <label htmlFor="item-location" className="required">Storage location</label>
              <input id="item-location" value={form.location} onChange={e => set("location", e.target.value)} placeholder="Cabinet B · Bin 1" />
              {touched && errors.location ? <p className="field__error">{errors.location}</p> : <p className="field__hint">The most important detail: members use it to find the part.</p>}
            </div>
          </div>

          <div className="field">
            <span className="field__label">Picture</span>
            <label className={imagePreview ? "dropzone dropzone--image" : "dropzone"}>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => void pickImage(e.target.files?.[0])} />
              {imagePreview ? <img src={imagePreview} alt="" /> : <><ImagePlus size={28} aria-hidden="true" /><span><b>{uploading ? "Uploading…" : "Add a picture"}</b></span><span className="text-xs">JPG, PNG or WebP, up to 2 MB</span></>}
            </label>
            {imagePreview && <button type="button" className="btn btn--sm btn--ghost" onClick={() => { set("imagePath", ""); setImagePreview(null); }}><X size={14} aria-hidden="true" /> Remove picture</button>}
          </div>
        </div>

        <div className="form__row">
          {isNew && (
            <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="field__label required">How is it tracked?</legend>
              <div className="chips mt-2">
                <label className="chip"><input type="radio" checked={form.tracking === "count"} onChange={() => set("tracking", "count")} /><span>Counted parts</span></label>
                <label className="chip"><input type="radio" checked={form.tracking === "unit"} onChange={() => set("tracking", "unit")} /><span>Individual devices</span></label>
              </div>
              <p className="field__hint">{form.tracking === "count" ? "Like resistors or propellers: only how many." : "Like cameras: each one has its own label. Add the units after saving."}</p>
            </fieldset>
          )}
          {isNew && form.tracking === "count" && (
            <div className="field">
              <label htmlFor="item-initial">How many does the club have?</label>
              <input id="item-initial" type="number" min={0} step={1} value={form.initialQuantity} onChange={e => set("initialQuantity", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            </div>
          )}
          <div className="field">
            <label htmlFor="item-min">Low-stock warning at</label>
            <input id="item-min" type="number" min={0} step={1} value={form.minimumStock} onChange={e => set("minimumStock", Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            <p className="field__hint">Shows "Low stock" at or below this many.</p>
          </div>
          <div className="field">
            <span className="field__label">Borrowing</span>
            <label className="check">
              <input type="checkbox" checked={form.requiresApproval} onChange={e => set("requiresApproval", e.target.checked)} />
              <span>Needs a committee member's approval</span>
            </label>
            <p className="field__hint">For expensive or risky items like LiPo batteries.</p>
          </div>
        </div>

        <div className="form__row">
          <div className="field">
            <label htmlFor="item-specs">Specifications</label>
            <textarea id="item-specs" value={form.specs} onChange={e => set("specs", e.target.value)} placeholder="e.g. 5 V, range 2 to 400 cm" />
          </div>
          <div className="field">
            <label htmlFor="item-notes">Notes for members</label>
            <textarea id="item-notes" value={form.notes} onChange={e => set("notes", e.target.value)} placeholder="e.g. Use a voltage divider on the echo pin with ESP32 boards" />
          </div>
        </div>

        <div className="dialog__actions">
          <Link className="btn btn--ghost" to="/admin/items">Cancel</Link>
          <button type="submit" className="btn btn--primary" disabled={save.isPending || uploading}>
            <Save size={16} aria-hidden="true" /> {save.isPending ? "Saving…" : isNew ? "Add item" : "Save changes"}
          </button>
        </div>
      </form>

      {item && item.tracking === "unit" && <UnitsPanel code={item.id} />}
      {item && item.tracking !== "unit" && !item.archived && <AdjustPanel item={item} onDone={setMessage} />}
      {item && <HistoryPanel code={item.id} />}
      {item && <DangerZone item={item} admin={isAdmin(member)} onMessage={setMessage} onError={setError} />}
    </>
  );
}

// Purchases and corrections, a reason is required and both counts move together
function AdjustPanel({ item, onDone }: { item: ComponentItem; onDone: (m: string) => void }) {
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState("");
  const [requestId, setRequestId] = useState(newRequestId);
  const adjust = useAction(() => adjustStock(item.id, delta, reason, requestId));
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="panel">
      <div className="panel__header">
        <div className="panel__title"><span className="panel__icon"><Plus size={20} aria-hidden="true" /></span>
          <div><h2>Add or remove stock</h2><p>New purchases, or a correction. For a full shelf count use <Link to="/admin/stock-count">Stock count</Link>.</p></div></div>
      </div>
      <div className="form__row">
        <div className="field">
          <label htmlFor="adjust-delta" className="required">Change</label>
          <input id="adjust-delta" type="number" step={1} value={delta} onChange={e => setDelta(Math.round(Number(e.target.value) || 0))} />
          <p className="field__hint">{delta > 0 ? `Adds ${delta} to available and total.` : delta < 0 ? `Removes ${-delta} from available and total.` : "Use a minus sign to remove."}</p>
        </div>
        <div className="field">
          <label htmlFor="adjust-reason" className="required">Reason</label>
          <input id="adjust-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Bought 10 from AliExpress" />
        </div>
      </div>
      {error && <div className="alert alert--danger mt-4" role="alert">{error}</div>}
      <div className="dialog__actions">
        <button className="btn" disabled={!delta || !reason.trim() || adjust.isPending} onClick={async () => {
          setError(null);
          try {
            await adjust.mutateAsync(undefined);
            onDone(`${delta > 0 ? "Added" : "Removed"} ${Math.abs(delta)}.`);
            setDelta(0); setReason(""); setRequestId(newRequestId());
          } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
        }}>Apply change</button>
      </div>
    </section>
  );
}

const unitStatusText: Record<UnitStatus, string> = { available: "Available", borrowed: "On loan", repair: "In repair", lost: "Lost", retired: "Retired" };
const unitBadge: Record<UnitStatus, string> = { available: "badge--success", borrowed: "badge--info", repair: "badge--warning", lost: "badge--danger", retired: "badge--neutral" };

function UnitsPanel({ code }: { code: string }) {
  const units = useUnits(code);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DeviceUnit | null>(null);
  const setStatus = useAction((a: { id: string; status: Exclude<UnitStatus, "borrowed"> }) => setUnitStatus(a.id, a.status));
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="panel">
      <div className="panel__header">
        <div className="panel__title"><span className="panel__icon"><Cpu size={20} aria-hidden="true" /></span>
          <div><h2>Devices</h2><p>Each physical unit with the label printed on it. Loans pick the first available one.</p></div></div>
        <button className="btn btn--sm" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" /> Add unit</button>
      </div>
      {error && <div className="alert alert--danger" role="alert">{error}</div>}
      {units.error ? <QueryError error={units.error} onRetry={() => void units.refetch()} />
        : units.isLoading ? <SkeletonRows rows={2} height={48} />
        : units.data!.length ? (
          <ul className="list">
            {units.data!.map(u => (
              <li className="list__item" key={u.id}>
                <div className="stack-sm" style={{ minWidth: 0 }}>
                  <span className="text-strong">{u.assetTag}{u.serialNumber && <span className="text-xs text-muted"> · S/N {u.serialNumber}</span>}</span>
                  <span className="text-sm text-muted">{u.status === "borrowed" ? `With ${u.borrowerName ?? "a member"}` : u.notes ?? ""}</span>
                </div>
                <div className="row row--end">
                  {u.status === "borrowed"
                    ? <span className={`badge ${unitBadge[u.status]}`}>{unitStatusText[u.status]}</span>
                    : (
                      <label className="select select--sm"><span className="sr-only">Status of {u.assetTag}</span>
                        <select value={u.status} onChange={async e => {
                          setError(null);
                          try { await setStatus.mutateAsync({ id: u.id, status: e.target.value as Exclude<UnitStatus, "borrowed"> }); }
                          catch (err) { setError(err instanceof Error ? err.message : "Couldn't change the status."); }
                        }}>
                          {(["available", "repair", "lost", "retired"] as const).map(s => <option key={s} value={s}>{unitStatusText[s]}</option>)}
                        </select>
                      </label>
                    )}
                  <button className="btn btn--sm btn--ghost" onClick={() => setEditing(u)}>Edit</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">No units yet. Add one for each physical device.</p>}
      {(adding || editing) && <UnitDialog code={code} unit={editing} onClose={() => { setAdding(false); setEditing(null); }} />}
    </section>
  );
}

function UnitDialog({ code, unit, onClose }: { code: string; unit: DeviceUnit | null; onClose: () => void }) {
  const [tag, setTag] = useState(unit?.assetTag ?? "");
  const [serial, setSerial] = useState(unit?.serialNumber ?? "");
  const [notes, setNotes] = useState(unit?.notes ?? "");
  const save = useAction(() => saveUnit({ id: unit?.id, componentId: code, assetTag: tag, serialNumber: serial || undefined, notes: notes || undefined }));
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={unit ? `Edit ${unit.assetTag}` : "Add a unit"} description="The label printed on the device, e.g. CAM-04." onClose={onClose}>
      <form className="form mt-4" onSubmit={async e => {
        e.preventDefault(); setError(null);
        try { await save.mutateAsync(undefined); onClose(); } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
      }}>
        <div className="field">
          <label htmlFor="unit-tag" className="required">Label</label>
          <input id="unit-tag" value={tag} onChange={e => setTag(e.target.value.toUpperCase())} placeholder="CAM-04" />
        </div>
        <div className="field">
          <label htmlFor="unit-serial">Serial number</label>
          <input id="unit-serial" value={serial} onChange={e => setSerial(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="unit-notes">Notes</label>
          <input id="unit-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. Comes with 2 batteries" />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={!tag.trim() || save.isPending}>{unit ? "Save" : "Add unit"}</button>
        </div>
      </form>
    </Dialog>
  );
}

const moveText: Record<string, string> = {
  create: "Added", borrow: "Borrowed", return: "Returned", hold: "Held after a damaged return", restore: "Put back after a check",
  write_off: "Written off", lost: "Marked lost", count: "Stock count", adjust: "Adjusted", unit_status: "Device status changed",
};

function HistoryPanel({ code }: { code: string }) {
  const moves = useMovements(code);
  return (
    <section className="panel">
      <div className="panel__header"><div className="panel__title"><div><h2>Stock history</h2><p>Every change to this item's counts, newest first.</p></div></div></div>
      {moves.error ? <QueryError error={moves.error} onRetry={() => void moves.refetch()} />
        : moves.isLoading ? <SkeletonRows rows={3} height={40} />
        : moves.data!.length ? (
          <ul className="list">
            {moves.data!.slice(0, 15).map(m => (
              <li className="list__item" key={m.id}>
                <div className="stack-sm" style={{ minWidth: 0 }}>
                  <span className="text-strong">{moveText[m.kind] ?? m.kind}{m.assetTag ? ` · ${m.assetTag}` : ""}</span>
                  <span className="text-sm text-muted">{m.actorName ?? "System"} · {formatDateTime(m.createdAt)}{m.reason ? ` · ${m.reason}` : ""}</span>
                </div>
                <span className="text-sm tabular nowrap">
                  {m.deltaAvailable !== 0 && <>{m.deltaAvailable > 0 ? "+" : ""}{m.deltaAvailable} available</>}
                  {m.deltaAvailable !== 0 && m.deltaTotal !== 0 && " · "}
                  {m.deltaTotal !== 0 && <>{m.deltaTotal > 0 ? "+" : ""}{m.deltaTotal} total</>}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">No changes yet.</p>}
    </section>
  );
}

function DangerZone({ item, admin, onMessage, onError }: { item: ComponentItem; admin: boolean; onMessage: (m: string) => void; onError: (m: string | null) => void }) {
  const navigate = useNavigate();
  const archive = useAction((archived: boolean) => archiveItem(item.id, archived));
  const remove = useAction(() => deleteItem(item.id));
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <section className="panel">
      <div className="panel__header"><div className="panel__title"><div><h2>{item.archived ? "Archived" : "Archive"}</h2>
        <p>{item.archived ? "Members can't see or borrow this item. Its history is kept." : "Hides the item from members but keeps its history. Open loans have to be closed first."}</p></div></div></div>
      <div className="btn-group">
        <button className="btn" disabled={archive.isPending} onClick={async () => {
          onError(null);
          try { await archive.mutateAsync(!item.archived); onMessage(item.archived ? "Back in the catalogue." : "Archived."); }
          catch (err) { onError(err instanceof Error ? err.message : "Couldn't archive."); }
        }}>{item.archived ? <><ArchiveRestore size={16} aria-hidden="true" /> Bring back</> : <><Archive size={16} aria-hidden="true" /> Archive item</>}</button>
        {admin && (confirmDelete ? (
          <>
            <span className="text-sm">Delete for good? Only works if it has no history.</span>
            <button className="btn btn--ghost" onClick={() => setConfirmDelete(false)}>Keep</button>
            <button className="btn btn--danger" onClick={async () => {
              onError(null);
              try { await remove.mutateAsync(undefined); navigate("/admin/items", { replace: true }); }
              catch (err) { setConfirmDelete(false); onError(err instanceof Error ? err.message : "Couldn't delete."); }
            }}>Yes, delete</button>
          </>
        ) : <button className="btn btn--ghost text-danger" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden="true" /> Delete</button>)}
      </div>
    </section>
  );
}
