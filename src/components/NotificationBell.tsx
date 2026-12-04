import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { useNotifications, useAction } from "../hooks/queries";
import { markNotificationsRead } from "../services";
import type { AppNotification } from "../types/inventory";
import { timeAgo } from "../lib/format";
import { notificationIcon } from "./NotificationIcon";

// Bell in the top bar, the dropdown shows the latest few and links to the full page
export default function NotificationBell() {
  const { data } = useNotifications();
  const markRead = useAction((ids?: string[]) => markNotificationsRead(ids), ["notifications"]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const unread = data?.unread ?? 0;

  // Closes on a click outside or Escape, like the dialogs do
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  function openOne(n: AppNotification) {
    setOpen(false);
    if (!n.readAt) markRead.mutate([n.id]);
    if (n.link) navigate(n.link);
  }

  return (
    <div className="bell" ref={ref}>
      <button
        className="icon-btn icon-btn--on-primary"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        title="Notifications"
        onClick={() => setOpen(o => !o)}
      >
        <Bell size={18} aria-hidden="true" />
        {unread > 0 && <span className="bell__count" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="bell__panel" role="dialog" aria-label="Notifications">
          <div className="bell__head">
            <h2>Notifications</h2>
            {unread > 0 && (
              <button className="btn btn--sm btn--ghost" onClick={() => markRead.mutate(undefined)}>
                <CheckCheck size={14} aria-hidden="true" /> Mark all read
              </button>
            )}
          </div>
          {data && data.items.length > 0 ? (
            <ul className="list notice-list">
              {data.items.slice(0, 6).map(n => {
                const Icon = notificationIcon(n.kind);
                return (
                  <li key={n.id}>
                    <button className={n.readAt ? "notice" : "notice is-unread"} onClick={() => openOne(n)}>
                      <span className="notice__icon"><Icon size={16} aria-hidden="true" /></span>
                      <span className="notice__text">
                        <span className="notice__title">{n.title}</span>
                        <span className="notice__body">{n.body}</span>
                        <span className="notice__time">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted bell__empty">You're all caught up.</p>
          )}
          <Link className="bell__all" to="/notifications" onClick={() => setOpen(false)}>See all notifications</Link>
        </div>
      )}
    </div>
  );
}
