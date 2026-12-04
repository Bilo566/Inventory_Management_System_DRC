import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, Inbox, MapPin, Plus } from "lucide-react";
import { useItems } from "../../hooks/queries";
import SearchBar from "../../components/SearchBar";
import StockBadge from "../../components/StockBadge";
import { QueryError, SkeletonRows } from "../../components/QueryState";

// The full catalogue for editing, archived items included
export default function AdminItems() {
  const navigate = useNavigate();
  const items = useItems({ includeArchived: true });
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<"active" | "archived" | "all">("active");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items.data ?? [])
      .filter(i => show === "all" || (show === "archived") === !!i.archived)
      .filter(i => [i.name, i.id, i.category, i.location, i.partNumber ?? ""].join(" ").toLowerCase().includes(q));
  }, [items.data, query, show]);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Items</h1><p>Add parts and devices, fix their details, and archive what the club no longer has.</p></div>
        <Link className="btn btn--primary" to="/admin/items/new"><Plus size={16} aria-hidden="true" /> Add item</Link>
      </header>

      <section className="panel">
        <div className="toolbar">
          <SearchBar value={query} onChange={setQuery} placeholder="Search by name, code or location…" />
          <div className="toolbar__filters">
            <label className="select"><span className="sr-only">Show</span>
              <select value={show} onChange={e => setShow(e.target.value as typeof show)}>
                <option value="active">In use</option>
                <option value="archived">Archived</option>
                <option value="all">All items</option>
              </select><ChevronDown size={14} aria-hidden="true" /></label>
          </div>
        </div>

        {items.error ? <QueryError error={items.error} onRetry={() => void items.refetch()} />
          : items.isLoading ? <SkeletonRows rows={5} height={52} />
          : (
          <div className="table-wrap table-wrap--cards"><table className="table table--clickable">
            <thead><tr><th>Code</th><th>Item</th><th>Category</th><th className="num">Available / total</th><th>Storage location</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map(i => (
                <tr key={i.id} onClick={() => navigate(`/admin/items/${i.id}`)}>
                  <td className="cell-id"><Link className="table__id" to={`/admin/items/${i.id}`} onClick={e => e.stopPropagation()}>{i.id}</Link></td>
                  <td className="cell-title table__primary">{i.name}{i.tracking === "unit" && <span className="text-xs text-muted"> · devices</span>}</td>
                  <td className="cell-meta">{i.category}</td>
                  <td className="num cell-end" data-label="Available">{i.quantity} / {i.totalQuantity ?? i.quantity}</td>
                  <td className="cell-footer"><span className="location"><MapPin size={14} aria-hidden="true" />{i.location}</span></td>
                  <td className="cell-status">{i.archived ? <span className="badge badge--neutral">Archived</span> : <StockBadge quantity={i.quantity} minimumStock={i.minimumStock} />}</td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td className="table__empty" colSpan={6}>
                <div className="empty-state"><span className="empty-state__icon"><Inbox size={24} /></span>
                  <h3>{query ? "No matching items" : show === "archived" ? "Nothing archived" : "No items yet"}</h3></div>
              </td></tr>}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
