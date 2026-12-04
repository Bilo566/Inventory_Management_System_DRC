import { useNavigate } from "react-router-dom";
import { BellOff, CheckCheck } from "lucide-react";
import { useAction, useNotifications } from "../hooks/queries";
import { markNotificationsRead } from "../services";
import { notificationIcon } from "../components/NotificationIcon";
import { Empty, QueryError, SkeletonRows } from "../components/QueryState";
import { formatDateTime, timeAgo } from "../lib/format";

export default function Notifications() {
  const navigate = useNavigate();
  const list = useNotifications();
  const markRead = useAction((ids?: string[]) => markNotificationsRead(ids), ["notifications"]);
  const unread = list.data?.unread ?? 0;

  return (
    <main className="page">
      <header className="page-header">
        <div className="page-header__text">
          <h1>Notifications</h1>
          <p>Reminders about your loans and replies to your requests.</p>
        </div>
        {unread > 0 && (
          <button className="btn" onClick={() => markRead.mutate(undefined)} disabled={markRead.isPending}>
            <CheckCheck size={16} aria-hidden="true" /> Mark all read
          </button>
        )}
      </header>

      <section className="panel">
        {list.error ? <QueryError error={list.error} onRetry={() => void list.refetch()} />
          : list.isLoading ? <SkeletonRows rows={4} height={64} />
          : list.data!.items.length ? (
            <ul className="list notice-list notice-list--page">
              {list.data!.items.map(n => {
                const Icon = notificationIcon(n.kind);
                return (
                  <li key={n.id}>
                    <button className={n.readAt ? "notice" : "notice is-unread"} onClick={() => {
                      if (!n.readAt) markRead.mutate([n.id]);
                      if (n.link) navigate(n.link);
                    }}>
                      <span className="notice__icon"><Icon size={18} aria-hidden="true" /></span>
                      <span className="notice__text">
                        <span className="notice__title">{n.title}</span>
                        <span className="notice__body">{n.body}</span>
                        <span className="notice__time" title={formatDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</span>
                      </span>
                      {!n.readAt && <span className="notice__dot" aria-label="Unread" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty icon={<BellOff size={24} />} title="No notifications yet">
              <p>You'll get a reminder the day before something is due, and a note when a request is decided.</p>
            </Empty>
          )}
      </section>
    </main>
  );
}
