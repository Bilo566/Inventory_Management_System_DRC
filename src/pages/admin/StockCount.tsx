import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, CircleCheck, History, MapPin, Warehouse } from "lucide-react";
import type { ComponentItem } from "../../types/inventory";
import { useAction, useItems, useStockCounts } from "../../hooks/queries";
import { newRequestId, recordCount } from "../../services";
import SearchBar from "../../components/SearchBar";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { formatDate } from "../../lib/format";

// Walk the shelves, type what's there, save each row, gaps show up on the dashboard
export default function StockCount() {
  const items = useItems();
  const counts = useStockCounts();
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("all");
  const [message, setMessage] = useState<string | null>(null);

  const countable = useMemo(() => (items.data ?? []).filter(i => i.tracking !== "unit"), [items.data]);
  // Group by the cabinet part of the location so one person can count one cabinet at a time
  const areas = useMemo(() => [...new Set(countable.map(i => i.location.split("·")[0].trim()))].sort(), [countable]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return countable
      .filter(i => location === "all" || i.location.split("·")[0].trim() === location)
      .filter(i => [i.name, i.id, i.location].join(" ").toLowerCase().includes(q))
      .sort((a, b) => a.location.localeCompare(b.location));
  }, [countable, query, location]);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Stock count</h1><p>Count what's physically on the shelf. Any difference updates the stock and shows as unaccounted.</p></div>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}

      <section className="panel">
        <div className="toolbar">
          <SearchBar value={query} onChange={setQuery} placeholder="Search by name or location…" />
          <div className="toolbar__filters">
            <label className="select"><span className="sr-only">Area</span>
              <select value={location} onChange={e => setLocation(e.target.value)}>
                <option value="all">Area: All</option>
                {areas.map(a => <option key={a} value={a}>{a}</option>)}
              </select><ChevronDown size={14} aria-hidden="true" /></label>
          </div>
        </div>
        <p className="text-sm text-muted mt-2">Devices are checked one by one on their item page, so they're not listed here.</p>

        {items.error ? <QueryError error={items.error} onRetry={() => void items.refetch()} />
          : items.isLoading ? <SkeletonRows rows={5} height={56} />
          : (
          <div className="table-wrap table-wrap--cards mt-4"><table className="table">
            <thead><tr><th>Item</th><th>Storage location</th><th className="num">Should be on the shelf</th><th>Counted</th><th><span className="sr-only">Save</span></th></tr></thead>
            <tbody>
              {visible.map(i => <CountRow key={i.id} item={i} onSaved={setMessage} />)}
              {visible.length === 0 && <tr><td className="table__empty" colSpan={5}><div className="empty-state"><h3>No items match</h3></div></td></tr>}
            </tbody>
          </table></div>
        )}
      </section>

      <section className="panel">
        <div className="panel__header"><div className="panel__title"><span className="panel__icon"><History size={20} aria-hidden="true" /></span><div><h2>Recent counts</h2><p>The last 50, newest first.</p></div></div></div>
        {counts.error ? <QueryError error={counts.error} onRetry={() => void counts.refetch()} />
          : counts.isLoading ? <SkeletonRows rows={3} height={40} />
          : counts.data!.length ? (
            <ul className="list">
              {counts.data!.map(c => (
                <li className="list__item" key={c.id}>
                  <div className="stack-sm" style={{ minWidth: 0 }}>
                    <Link className="text-strong" to={`/admin/items/${c.componentId}`}>{c.componentName}</Link>
                    <span className="text-sm text-muted">{c.countedByName} · {formatDate(c.countedAt)}{c.note ? ` · ${c.note}` : ""}</span>
                  </div>
                  <span className={`badge ${c.difference! < 0 ? "badge--danger" : c.difference! > 0 ? "badge--info" : "badge--success"}`}>
                    {c.difference === 0 ? `All ${c.counted} there` : c.difference! < 0 ? `${-c.difference!} missing` : `${c.difference} extra found`}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">No counts yet.</p>}
      </section>
    </>
  );
}

function CountRow({ item, onSaved }: { item: ComponentItem; onSaved: (m: string) => void }) {
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [requestId, setRequestId] = useState(newRequestId);
  const [error, setError] = useState<string | null>(null);
  const save = useAction(() => recordCount(item.id, Number(value), note.trim() || undefined, requestId));
  const counted = value === "" ? null : Number(value);
  const diff = counted === null || Number.isNaN(counted) ? null : counted - item.quantity;
  const valid = counted !== null && Number.isInteger(counted) && counted >= 0;

  return (
    <tr>
      <td className="cell-title table__primary"><Link to={`/admin/items/${item.id}`}>{item.name}</Link></td>
      <td className="cell-meta"><span className="location"><MapPin size={14} aria-hidden="true" />{item.location}</span></td>
      <td className="num cell-end" data-label="Expected">{item.quantity}</td>
      <td className="cell-footer">
        <div className="count-input">
          <label className="sr-only" htmlFor={`count-${item.id}`}>Counted for {item.name}</label>
          <input id={`count-${item.id}`} className="input-inline input-inline--num" type="number" min={0} step={1} inputMode="numeric"
            value={value} onChange={e => setValue(e.target.value)} placeholder={String(item.quantity)} />
          {diff !== null && diff !== 0 && <>
            <span className={`badge ${diff < 0 ? "badge--danger" : "badge--info"}`}>{diff < 0 ? `${-diff} missing` : `+${diff}`}</span>
            <input className="input-inline" value={note} onChange={e => setNote(e.target.value)} placeholder="Note (optional)" aria-label={`Note for ${item.name}`} />
          </>}
        </div>
        {error && <p className="field__error">{error}</p>}
      </td>
      <td className="cell-toggle cell-actions">
        <button className="btn btn--sm" disabled={!valid || save.isPending} onClick={async () => {
          setError(null);
          try {
            await save.mutateAsync(undefined);
            onSaved(diff === 0 ? `${item.name}: all ${counted} there.` : `${item.name}: ${diff! < 0 ? `${-diff!} missing` : `${diff} extra found`}, stock updated.`);
            setValue(""); setNote(""); setRequestId(newRequestId());
          } catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
        }}><Warehouse size={14} aria-hidden="true" /> Save</button>
      </td>
    </tr>
  );
}
