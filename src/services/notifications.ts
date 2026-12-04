import type { AppNotification } from "../types/inventory";
import { call } from "./rpc";

export interface NotificationList {
  unread: number;
  // Newest first
  items: AppNotification[];
}

export const listNotifications = (limit = 50) => call<NotificationList>("list_notifications", { p_limit: limit });

// Leave ids out to mark everything read
export const markNotificationsRead = (ids?: string[]) =>
  call<{ marked: number }>("mark_notifications_read", { p_ids: ids });
