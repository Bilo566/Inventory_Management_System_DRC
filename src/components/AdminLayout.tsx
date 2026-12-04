import { NavLink, Outlet } from "react-router-dom";
import { ArrowLeft, Boxes, ClipboardCheck, ClipboardList, Flag, LayoutDashboard, PackageSearch, Printer, ScrollText, Tags, Users, Warehouse } from "lucide-react";

interface AdminLayoutProps {
  /** Requests waiting for approval, shown as a count next to "Orders". */
  pendingCount: number;
  /** Open problem reports, shown next to "Reports". */
  openReportCount?: number;
  /** Admins also see people and history. */
  isAdmin?: boolean;
}

/** Admin pages: sidebar on the left (a scrolling tab row on phones), page on the right. */
export default function AdminLayout({ pendingCount, openReportCount = 0, isAdmin = false }: AdminLayoutProps) {
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? "nav-link is-active" : "nav-link");
  const count = (n: number, label: string) =>
    n > 0 ? <span className="nav-link__count" aria-label={`${n} ${label}`}>{n}</span> : null;

  return (
    <div className="app-layout">
      <nav className="sidebar" aria-label="Admin">
        <span className="sidebar__label">Overview</span>
        <NavLink className={link} to="/admin" end><LayoutDashboard size={18} aria-hidden="true" />Dashboard</NavLink>
        <NavLink className={link} to="/admin/orders"><ClipboardCheck size={18} aria-hidden="true" />Orders{count(pendingCount, "waiting")}</NavLink>
        <NavLink className={link} to="/admin/loans"><ClipboardList size={18} aria-hidden="true" />Loans</NavLink>
        <NavLink className={link} to="/admin/reports"><Flag size={18} aria-hidden="true" />Reports{count(openReportCount, "open")}</NavLink>

        <span className="sidebar__label">Inventory</span>
        <NavLink className={link} to="/admin/availability"><PackageSearch size={18} aria-hidden="true" />Availability</NavLink>
        <NavLink className={link} to="/admin/items"><Boxes size={18} aria-hidden="true" />Items</NavLink>
        <NavLink className={link} to="/admin/stock-count"><Warehouse size={18} aria-hidden="true" />Stock count</NavLink>
        <NavLink className={link} to="/admin/filament"><Printer size={18} aria-hidden="true" />Filament</NavLink>
        <NavLink className={link} to="/admin/categories"><Tags size={18} aria-hidden="true" />Categories</NavLink>

        {isAdmin && <>
          <span className="sidebar__label">People</span>
          <NavLink className={link} to="/admin/users"><Users size={18} aria-hidden="true" />Users and roles</NavLink>
          <NavLink className={link} to="/admin/audit"><ScrollText size={18} aria-hidden="true" />Audit log</NavLink>
        </>}

        <span className="sidebar__spacer" />
        <NavLink className="nav-link" to="/"><ArrowLeft size={18} aria-hidden="true" />Back to inventory</NavLink>
      </nav>

      <div className="page page--with-sidebar">
        <Outlet />
      </div>
    </div>
  );
}
