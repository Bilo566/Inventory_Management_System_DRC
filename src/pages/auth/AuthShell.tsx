import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface AuthShellProps {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

// Same blue bar as the app, with one centred card for the sign-in forms
export default function AuthShell({ title, subtitle, icon, children, footer }: AuthShellProps) {
  return (
    <div className="app">
      <header className="topbar">
        <Link className="topbar__brand" to="/sign-in">
          <img className="topbar__logo" src="/drc-logo-white.png" alt="Drones and Robotics Club" />
          <span className="topbar__title">Inventory</span>
        </Link>
      </header>

      <main className="page auth-page">
        <section className="auth-card">
          <div className="auth-card__head">
            {icon && <span className="empty-state__icon">{icon}</span>}
            <p className="eyebrow">Drones &amp; Robotics Club</p>
            <h1>{title}</h1>
            {subtitle && <p className="text-muted">{subtitle}</p>}
          </div>
          {children}
        </section>
        {footer && <p className="auth-page__footer text-sm text-muted">{footer}</p>}
      </main>

      <footer className="footer">Drones &amp; Robotics Club · Inventory</footer>
    </div>
  );
}
