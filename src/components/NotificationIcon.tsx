import { AlarmClock, BellRing, CircleCheck, CircleX, ClipboardList, TriangleAlert, type LucideIcon } from "lucide-react";

// Picks an icon per notification kind, unknown kinds get a plain bell
const icons: Record<string, LucideIcon> = {
  due_tomorrow: AlarmClock,
  overdue: TriangleAlert,
  request_approved: CircleCheck,
  request_rejected: CircleX,
  request_new: ClipboardList,
  report_new: TriangleAlert,
};

export const notificationIcon = (kind: string): LucideIcon => icons[kind] ?? BellRing;
