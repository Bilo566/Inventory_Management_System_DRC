import { useInfiniteQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";
import type { AuditEntry } from "../../types/inventory";
import { listAuditLog } from "../../services";
import { Empty, QueryError, SkeletonRows } from "../../components/QueryState";
import { formatDateTime } from "../../lib/format";

const tableText: Record<string, string> = {
  components: "Item", categories: "Category", device_units: "Device", filament_spools: "Spool", profiles: "Account",
};
const actionText: Record<string, string> = { insert: "Added", update: "Changed", delete: "Deleted" };
const PAGE = 50;

// Names a row in words, whichever table it came from
function subject(e: AuditEntry) {
  const row = (e.after ?? e.before ?? {}) as Record<string, unknown>;
  return String(row.name ?? row.full_name ?? row.code ?? row.asset_tag ?? (row.color ? `${row.color} ${row.material}` : e.rowId ?? ""));
}

// Lists which fields changed, skipping bookkeeping columns
function changes(e: AuditEntry) {
  if (e.action !== "update" || !e.before || !e.after) return null;
  const skip = new Set(["updated_at", "available_quantity", "total_quantity", "gross_grams", "remaining_grams"]);
  return Object.keys(e.after)
    .filter(k => !skip.has(k) && JSON.stringify(e.before![k]) !== JSON.stringify(e.after![k]))
    .map(k => `${k.replace(/_/g, " ")}: ${fmt(e.before![k])} → ${fmt(e.after![k])}`);
}
const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));

export default function AuditLog() {
  const log = useInfiniteQuery({
    queryKey: ["audit"],
    queryFn: ({ pageParam }) => listAuditLog(PAGE, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: last => (last.length === PAGE ? last[last.length - 1].id : undefined),
  });
  const entries = log.data?.pages.flat() ?? [];

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Audit log</h1><p>Who changed items, devices, spools, categories and accounts. Stock movements are on each item's page.</p></div>
      </header>
      <section className="panel">
        {log.error ? <QueryError error={log.error} onRetry={() => void log.refetch()} />
          : log.isLoading ? <SkeletonRows rows={6} height={48} />
          : entries.length ? (<>
            <ul className="list">
              {entries.map(e => {
                const diff = changes(e);
                return (
                  <li className="list__item" key={e.id} style={{ alignItems: "flex-start" }}>
                    <div className="stack-sm" style={{ minWidth: 0 }}>
                      <span className="text-strong">{actionText[e.action]} {tableText[e.table]?.toLowerCase() ?? e.table}: {subject(e)}</span>
                      {diff && diff.length > 0 && <span className="text-sm text-muted audit-diff">{diff.join(" · ")}</span>}
                    </div>
                    <span className="text-sm text-muted nowrap text-end">{e.actorName ?? "System"}<br />{formatDateTime(e.at)}</span>
                  </li>
                );
              })}
            </ul>
            {log.hasNextPage && (
              <div className="row row--end mt-4"><button className="btn" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>{log.isFetchingNextPage ? "Loading…" : "Load older"}</button></div>
            )}
          </>) : <Empty icon={<ScrollText size={24} />} title="Nothing logged yet" />}
      </section>
    </>
  );
}
