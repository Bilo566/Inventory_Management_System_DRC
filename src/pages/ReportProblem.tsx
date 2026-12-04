import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Camera, CircleCheck, Flag, ImagePlus, MapPin, X } from "lucide-react";
import type { ReportKind } from "../types/inventory";
import { useAction, useItems, useMyLoans } from "../hooks/queries";
import { fileReport, newRequestId } from "../services";
import QuantityInput from "../components/QuantityInput";
import { QueryError } from "../components/QueryState";

const kinds: { value: ReportKind; label: string }[] = [
  { value: "damaged", label: "Damaged" },
  { value: "missing_parts", label: "Missing parts" },
  { value: "lost", label: "Lost" },
  { value: "other", label: "Something else" },
];

const MAX_PHOTO = 5 * 1024 * 1024;

export default function ReportProblem() {
  const [params] = useSearchParams();
  const items = useItems();
  const loans = useMyLoans();
  const send = useAction(fileReport, ["my-reports"]);

  const [code, setCode] = useState(params.get("item") ?? "");
  const [kind, setKind] = useState<ReportKind>("damaged");
  const [quantity, setQuantity] = useState(1);
  const [assetTag, setAssetTag] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(newRequestId);
  const [done, setDone] = useState(false);

  const item = items.data?.find(i => i.id === code);
  // A report about something the member has out gets linked to that loan
  const myLoan = useMemo(() => loans.data?.find(b => b.componentId === code && (b.status === "borrowed" || b.status === "overdue")), [loans.data, code]);
  const isDevice = item?.tracking === "unit";

  useEffect(() => { if (myLoan?.assetTag) setAssetTag(myLoan.assetTag); }, [myLoan]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const grouped = useMemo(() => {
    const map = new Map<string, { id: string; name: string }[]>();
    (items.data ?? []).forEach(i => map.set(i.category, [...(map.get(i.category) ?? []), { id: i.id, name: i.name }]));
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items.data]);

  const itemError = !code ? "Choose the item." : null;
  const descError = !description.trim() ? "Tell the committee what happened." : null;
  const photoError = photo && photo.size > MAX_PHOTO ? "Photos can be up to 5 MB." : null;

  function pickPhoto(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Use a JPG, PNG or WebP photo."); return; }
    setError(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (itemError || descError || photoError || send.isPending) return;
    setError(null);
    try {
      await send.mutateAsync({
        componentId: code, kind, description, quantity: isDevice ? 1 : quantity,
        borrowId: myLoan?.id, assetTag: isDevice && assetTag.trim() ? assetTag.trim() : undefined,
        photo: photo ?? undefined, requestId,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the report. Please try again.");
    }
  }

  function reset() {
    setDone(false); setTouched(false); setDescription(""); setPhoto(null); setPreview(null); setQuantity(1); setRequestId(newRequestId());
  }

  if (done) {
    return (
      <main className="page">
        <section className="panel report-done">
          <span className="empty-state__icon"><CircleCheck size={24} aria-hidden="true" /></span>
          <h1>Thanks, the committee has it</h1>
          <p className="text-muted">They'll check {item?.name ?? "the item"} and decide what happens next. You can follow it on your profile.</p>
          <div className="btn-group">
            <Link className="btn btn--primary" to="/profile">See my reports</Link>
            <button className="btn" onClick={reset}>Report something else</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="page page--narrow">
      {item && <Link className="back-link" to={`/items/${item.id}`}><ArrowLeft size={16} aria-hidden="true" /> {item.name}</Link>}
      <header className="page-header">
        <div className="page-header__text">
          <h1>Report a problem</h1>
          <p>Something broken, missing or lost? Tell the committee so it gets fixed or replaced.</p>
        </div>
      </header>

      {items.error && <QueryError error={items.error} onRetry={() => void items.refetch()} />}

      <form className="panel form" onSubmit={submit} noValidate>
        <div className={touched && itemError ? "field has-error" : "field"}>
          <label htmlFor="report-item" className="required">Which item?</label>
          <select id="report-item" value={code} onChange={e => setCode(e.target.value)} disabled={items.isLoading}>
            <option value="">{items.isLoading ? "Loading items…" : "Choose an item"}</option>
            {grouped.map(([cat, list]) => (
              <optgroup key={cat} label={cat}>
                {list.map(i => <option key={i.id} value={i.id}>{i.name} ({i.id})</option>)}
              </optgroup>
            ))}
          </select>
          {touched && itemError ? <p className="field__error">{itemError}</p>
            : item ? <p className="field__hint location"><MapPin size={12} aria-hidden="true" />{item.location}{myLoan ? " · linked to your loan" : ""}</p> : null}
        </div>

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field__label required">What's wrong?</legend>
          <div className="chips mt-2">
            {kinds.map(k => (
              <label className="chip" key={k.value}>
                <input type="radio" name="kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} />
                <span>{k.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {isDevice ? (
          <div className="field">
            <label htmlFor="report-tag">Device label</label>
            <input id="report-tag" value={assetTag} onChange={e => setAssetTag(e.target.value)} placeholder="e.g. CAM-02, printed on the device" />
            <p className="field__hint">Leave empty if you're not sure which one.</p>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="report-qty" className="required">How many?</label>
            <QuantityInput id="report-qty" value={quantity} onChange={setQuantity} max={99} />
          </div>
        )}

        <div className={touched && descError ? "field has-error" : "field"}>
          <label htmlFor="report-desc" className="required">What happened?</label>
          <textarea id="report-desc" value={description} onChange={e => setDescription(e.target.value)}
            placeholder="e.g. Two propellers have cracked blades, found on the shelf like that" />
          {touched && descError && <p className="field__error">{descError}</p>}
        </div>

        <div className={photoError ? "field has-error" : "field"}>
          <span className="field__label">Photo (optional)</span>
          {preview ? (
            <div className="photo-preview">
              <img src={preview} alt="Photo to attach" />
              <button type="button" className="icon-btn" aria-label="Remove photo" onClick={() => { setPhoto(null); setPreview(null); }}><X size={16} /></button>
            </div>
          ) : (
            <label className="dropzone">
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e => pickPhoto(e.target.files?.[0])} />
              <ImagePlus size={28} aria-hidden="true" />
              <span><b>Add a photo</b> of the damage</span>
              <span className="text-xs">JPG, PNG or WebP, up to 5 MB</span>
            </label>
          )}
          {photoError && <p className="field__error">{photoError}</p>}
        </div>

        {error && <div className="alert alert--danger" role="alert">{error}</div>}

        <div className="dialog__actions">
          <Link className="btn btn--ghost" to={item ? `/items/${item.id}` : "/"}>Cancel</Link>
          <button type="submit" className="btn btn--primary" disabled={send.isPending}>
            {send.isPending ? <><span className="spinner" aria-hidden="true" /> Sending…</> : <><Flag size={16} aria-hidden="true" /> Send report</>}
          </button>
        </div>
      </form>

      <p className="text-sm text-muted row"><Camera size={14} aria-hidden="true" /> Only you and the committee can see the photo.</p>
    </main>
  );
}
