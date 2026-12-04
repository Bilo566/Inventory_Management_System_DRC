import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Inbox, MapPin, SearchX } from "lucide-react";
import type { FilamentSpool } from "../types/inventory";
import { useSpools } from "../hooks/queries";
import SearchBar from "../components/SearchBar";
import { QueryError } from "../components/QueryState";

// Rough swatch colour from the spool's colour name, grey when unknown
const swatches: Record<string, string> = {
  black: "#1f2430", white: "#f4f6f9", grey: "#9aa3ad", gray: "#9aa3ad", silver: "#c4cbd3", red: "#d6303f", orange: "#f08a24",
  yellow: "#f5c518", green: "#2e9e5b", blue: "#2867c9", navy: "#1e3a7a", purple: "#7a4bc4", pink: "#e86aa6", brown: "#8a5a3c",
  gold: "#c9a227", transparent: "#dfe9f3", clear: "#dfe9f3", natural: "#efe6d2",
};
export const swatchOf = (color: string) => swatches[color.trim().toLowerCase().split(/\s+/).pop() ?? ""] ?? "#b8c4d3";

export function SpoolStatus({ spool }: { spool: FilamentSpool }) {
  if (spool.status === "empty") return <span className="badge badge--danger">Empty</span>;
  if (spool.low) return <span className="badge badge--warning">{Math.round(spool.remainingWeightGrams)} g left</span>;
  return <span className="badge badge--success">{Math.round(spool.remainingWeightGrams)} g left</span>;
}

export function SpoolMeter({ spool }: { spool: FilamentSpool }) {
  const pct = Math.max(0, Math.min(100, Math.round((spool.remainingWeightGrams / spool.initialWeightGrams) * 100)));
  const tone = spool.status === "empty" ? " meter--danger" : spool.low ? " meter--warning" : "";
  return (
    <div className={`meter${tone}`} role="img" aria-label={`${pct}% of the spool left`}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function Filament() {
  const spools = useSpools();
  const [query, setQuery] = useState("");
  const [material, setMaterial] = useState("all");
  const [show, setShow] = useState<"usable" | "all">("usable");

  const materials = useMemo(() => [...new Set((spools.data ?? []).map(s => s.material))].sort(), [spools.data]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (spools.data ?? [])
      .filter(s => show === "all" || s.status !== "empty")
      .filter(s => material === "all" || s.material === material)
      .filter(s => [s.brand, s.material, s.color, s.location, s.id].join(" ").toLowerCase().includes(q))
      // Fullest first, so the spool most likely to finish a print sits on top
      .sort((a, b) => b.remainingWeightGrams - a.remainingWeightGrams);
  }, [spools.data, query, material, show]);
  const filtersActive = query.trim() !== "" || material !== "all";

  return (
    <main className="page">
      <header className="page-header">
        <div className="page-header__text">
          <h1>3D printer filament</h1>
          <p>Check what's left on each spool before you print, then log what you used.</p>
        </div>
      </header>

      <div className="toolbar">
        <SearchBar value={query} onChange={setQuery} placeholder="Search colour, brand or material…" />
        <div className="toolbar__filters">
          <label className="select"><span className="sr-only">Material</span>
            <select value={material} onChange={e => setMaterial(e.target.value)}>
              <option value="all">Material: All</option>
              {materials.map(m => <option key={m} value={m}>{m}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" /></label>
          <label className="select"><span className="sr-only">Show</span>
            <select value={show} onChange={e => setShow(e.target.value as "usable" | "all")}>
              <option value="usable">Hide empty spools</option>
              <option value="all">Show empty spools</option>
            </select><ChevronDown size={14} aria-hidden="true" /></label>
        </div>
      </div>

      {spools.error ? <QueryError error={spools.error} onRetry={() => void spools.refetch()} />
        : spools.isLoading ? (
          <div className="grid">{Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton" style={{ height: 190, borderRadius: "var(--radius-md)" }} />)}</div>
        ) : visible.length ? (
          <div className="grid">
            {visible.map(s => (
              <Link key={s.id} className="spool-card" to={`/filament/${s.id}`} aria-label={`${s.color} ${s.material}, ${s.brand}, ${Math.round(s.remainingWeightGrams)} grams left`}>
                <span className="spool-card__swatch" style={{ background: swatchOf(s.color) }} aria-hidden="true" />
                <div className="spool-card__body">
                  <div className="row row--between">
                    <span className="item-card__name">{s.color} {s.material}</span>
                    <SpoolStatus spool={s} />
                  </div>
                  <span className="text-sm text-muted">{s.brand} · {s.diameterMm ?? 1.75} mm · {s.id}</span>
                  <SpoolMeter spool={s} />
                  <span className="location text-xs text-muted"><MapPin size={12} aria-hidden="true" />{s.location}</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card">
            <div className="empty-state">
              <span className="empty-state__icon">{filtersActive ? <SearchX size={24} /> : <Inbox size={24} />}</span>
              {filtersActive
                ? <><h3>No spools match</h3><p>Try another colour or material.</p>
                    <button className="btn mt-2" onClick={() => { setQuery(""); setMaterial("all"); }}>Clear filters</button></>
                : <><h3>No spools yet</h3><p>Spools appear here once the committee adds them.</p></>}
            </div>
          </div>
        )}
    </main>
  );
}
