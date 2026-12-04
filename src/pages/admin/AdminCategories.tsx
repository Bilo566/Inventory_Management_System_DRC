import { useState, type FormEvent } from "react";
import { Archive, ArchiveRestore, CircleCheck, Pencil, Plus } from "lucide-react";
import type { Category } from "../../types/inventory";
import { useAction, useCategories } from "../../hooks/queries";
import { archiveCategory, saveCategory } from "../../services";
import { categoryIcon } from "../../components/CategoryTile";
import Dialog from "../../components/Dialog";
import { QueryError, SkeletonRows } from "../../components/QueryState";

export default function AdminCategories() {
  const cats = useCategories({ includeArchived: true });
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const archive = useAction((a: { id: string; archived: boolean }) => archiveCategory(a.id, a.archived));

  return (
    <>
      <header className="page-header">
        <div className="page-header__text"><h1>Categories</h1><p>The groups members browse by on the home page. The list is a placeholder until Inventory Logic confirms it.</p></div>
        <button className="btn btn--primary" onClick={() => { setMessage(null); setEditing("new"); }}><Plus size={16} aria-hidden="true" /> Add category</button>
      </header>

      {message && <div className="alert alert--success" role="status"><CircleCheck size={18} aria-hidden="true" /><span>{message}</span></div>}
      {error && <div className="alert alert--danger" role="alert">{error}</div>}

      <section className="panel">
        {cats.error ? <QueryError error={cats.error} onRetry={() => void cats.refetch()} />
          : cats.isLoading ? <SkeletonRows rows={5} height={48} />
          : (
          <ul className="list">
            {cats.data!.map(c => {
              const Icon = categoryIcon(c.name);
              return (
                <li className="list__item list__item--wrap" key={c.id}>
                  <div className="list__main">
                    <span className="panel__icon"><Icon size={18} aria-hidden="true" /></span>
                    <div className="stack-sm">
                      <span className="text-strong">{c.name}</span>
                      <span className="text-sm text-muted">{c.itemCount ?? 0} {c.itemCount === 1 ? "item" : "items"} · order {c.sortOrder}</span>
                    </div>
                  </div>
                  <div className="row row--end">
                    {c.archived && <span className="badge badge--neutral">Archived</span>}
                    <button className="btn btn--sm btn--ghost" onClick={() => { setMessage(null); setEditing(c); }}><Pencil size={14} aria-hidden="true" /> Edit</button>
                    <button className="btn btn--sm btn--ghost" onClick={async () => {
                      setError(null); setMessage(null);
                      try { await archive.mutateAsync({ id: c.id, archived: !c.archived }); setMessage(`${c.name} ${c.archived ? "is back" : "archived"}.`); }
                      catch (err) { setError(err instanceof Error ? err.message : "Couldn't archive."); }
                    }}>{c.archived ? <><ArchiveRestore size={14} aria-hidden="true" /> Bring back</> : <><Archive size={14} aria-hidden="true" /> Archive</>}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editing && <CategoryDialog category={editing === "new" ? null : editing} nextOrder={(cats.data?.length ?? 0) + 1} onClose={() => setEditing(null)} onDone={setMessage} />}
    </>
  );
}

function CategoryDialog({ category, nextOrder, onClose, onDone }: { category: Category | null; nextOrder: number; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [order, setOrder] = useState(category?.sortOrder ?? nextOrder);
  const save = useAction(() => saveCategory({ id: category?.id, name, sortOrder: order }));
  const [error, setError] = useState<string | null>(null);
  const Icon = categoryIcon(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || save.isPending) return;
    setError(null);
    try { const c = await save.mutateAsync(undefined); onDone(`${c.name} saved.`); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : "Couldn't save."); }
  }

  return (
    <Dialog title={category ? `Edit ${category.name}` : "Add a category"} description="The icon comes from the name, e.g. anything with “sensor” gets the sensor icon." onClose={onClose}>
      <form className="form mt-4" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="cat-name" className="required">Name</label>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <span className="panel__icon"><Icon size={18} aria-hidden="true" /></span>
            <input id="cat-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sensors" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cat-order">Order on the home page</label>
          <input id="cat-order" type="number" min={0} value={order} onChange={e => setOrder(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
        </div>
        {error && <div className="alert alert--danger" role="alert">{error}</div>}
        <div className="dialog__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={!name.trim() || save.isPending}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
