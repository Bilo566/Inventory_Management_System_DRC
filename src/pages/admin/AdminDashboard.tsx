import { Link } from "react-router-dom";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Flag, PackageX, SearchCheck, TriangleAlert } from "lucide-react";
import StockBadge from "../../components/StockBadge";
import { QueryError, SkeletonRows } from "../../components/QueryState";
import { useDashboard } from "../../hooks/queries";
import { formatDate } from "../../lib/format";

/* Admin dashboard, first built by Member 2 on sample data (member2-phase1), now on live numbers.
   Definitions (agreed for now):
   Parts used   = units handed out in the last 30 days (approved borrows only).
   Returns      = return events in the last 30 days.
   Unaccounted  = gaps found in stock counts + loans marked lost + devices marked lost. */

const PERIOD_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const daysLate = (iso: string) => Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / DAY));

export default function AdminDashboard() {
  const stats = useDashboard(PERIOD_DAYS);

  if (stats.error) return <QueryError error={stats.error} onRetry={() => void stats.refetch()} />;
  if (stats.isLoading || !stats.data) {
    return <>
      <header className="page-header"><div className="page-header__text"><p className="eyebrow">Last {PERIOD_DAYS} days</p><h1>Admin dashboard</h1></div></header>
      <SkeletonRows rows={3} height={120} />
    </>;
  }

  const { partsUsed, borrowCount, returnCount, pendingCount, openReportCount, overdue, lowStock, unaccounted } = stats.data;
  const unaccountedTotal = unaccounted.reduce((s, u) => s + u.missing, 0);

  return (
    <>
      <header className="page-header">
        <div className="page-header__text">
          <p className="eyebrow">Last {PERIOD_DAYS} days</p>
          <h1>Admin dashboard</h1>
        </div>
        <div className="btn-group">
          {openReportCount > 0 && (
            <Link className="btn" to="/admin/reports"><Flag size={16} aria-hidden="true" />{openReportCount} {openReportCount === 1 ? "report" : "reports"} to check</Link>
          )}
          {pendingCount > 0 && (
            <Link className="btn btn--primary" to="/admin/orders"><ClipboardCheck size={16} aria-hidden="true" />{pendingCount} {pendingCount === 1 ? "request" : "requests"} to review</Link>
          )}
        </div>
      </header>

      <section className="stat-grid" aria-label="Summary">
        <article className="stat stat--hero">
          <div className="stat__head"><span className="stat__icon"><ArrowDownToLine size={22} aria-hidden="true" /></span><span className="stat__label">Parts used</span></div>
          <strong className="stat__value">{partsUsed}</strong>
          <small className="stat__note">units handed out in {borrowCount} borrows</small>
        </article>
        <article className="stat">
          <div className="stat__head"><span className="stat__icon"><ArrowUpFromLine size={22} aria-hidden="true" /></span><span className="stat__label">Returns</span></div>
          <strong className="stat__value">{returnCount}</strong>
          <small className="stat__note">{overdue.length ? `${overdue.length} still overdue` : "Nothing overdue"}</small>
        </article>
        <article className={unaccountedTotal ? "stat stat--alert" : "stat"}>
          <div className="stat__head"><span className="stat__icon"><PackageX size={22} aria-hidden="true" /></span><span className="stat__label">Unaccounted</span></div>
          <strong className="stat__value">{unaccountedTotal}</strong>
          <small className="stat__note">{unaccountedTotal ? "Units lost or missing from the shelf" : "Everything is accounted for"}</small>
        </article>
      </section>

      <section className="panel">
        <div className="panel__header">
          <div className="panel__title">
            <span className="panel__icon"><SearchCheck size={20} aria-hidden="true" /></span>
            <div><h2>Unaccounted items</h2><p>Missing in a stock count, loans marked lost, or devices marked lost.</p></div>
          </div>
          <Link className="btn btn--sm" to="/admin/stock-count">Count stock</Link>
        </div>
        {unaccounted.length ? (
          <ul className="list">
            {unaccounted.map(u => (
              <li className="list__item" key={u.key}>
                <div className="stack-sm" style={{ minWidth: 0 }}>
                  <Link className="text-strong" to={`/admin/items/${u.componentId}`}>{u.name}</Link>
                  <span className="text-sm text-muted">
                    {u.source === "count" ? `Missing in the count on ${formatDate(u.at)}`
                      : u.source === "loan" ? `${u.borrowerName ?? "A member"}'s loan, marked lost ${formatDate(u.at)}`
                      : "Device marked lost"}
                  </span>
                </div>
                <span className="badge badge--danger">{u.missing} missing</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Nothing missing in the last {PERIOD_DAYS} days.</p>}
      </section>

      <div className="grid" style={{ ["--grid-min" as string]: "320px" }}>
        <section className="panel">
          <div className="panel__header">
            <div className="panel__title">
              <span className="panel__icon"><TriangleAlert size={20} aria-hidden="true" /></span>
              <div><h2>Overdue</h2><p>Follow up with these members.</p></div>
            </div>
          </div>
          {overdue.length ? (
            <ul className="list">
              {overdue.map(b => (
                <li className="list__item" key={b.id}>
                  <div className="stack-sm" style={{ minWidth: 0 }}>
                    <span className="text-strong">{b.assetTag ? `${b.componentName} (${b.assetTag})` : `${b.quantity} × ${b.componentName}`}</span>
                    <span className="text-sm text-muted">{b.borrowerName} · was due {formatDate(b.dueAt)}</span>
                  </div>
                  {b.dueAt && <span className="badge badge--danger">{daysLate(b.dueAt)} {daysLate(b.dueAt) === 1 ? "day" : "days"} late</span>}
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">No overdue items.</p>}
          {overdue.length > 0 && <Link className="btn btn--sm mt-4" to="/admin/loans?filter=overdue">Open overdue loans</Link>}
        </section>

        <section className="panel">
          <div className="panel__header">
            <div className="panel__title">
              <span className="panel__icon"><PackageX size={20} aria-hidden="true" /></span>
              <div><h2>Low or out of stock</h2><p>Consider restocking.</p></div>
            </div>
          </div>
          {lowStock.length ? (
            <ul className="list">
              {lowStock.map(i => (
                <li className="list__item" key={i.id}>
                  <Link className="text-strong" to={`/admin/items/${i.id}`}>{i.name}</Link>
                  <StockBadge quantity={i.quantity} minimumStock={i.minimumStock} showCount />
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">Everything is well stocked.</p>}
        </section>
      </div>
    </>
  );
}
