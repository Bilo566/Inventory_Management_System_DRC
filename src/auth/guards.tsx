import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { LogOut, RefreshCw, UserX } from "lucide-react";
import type { MemberRole } from "../types/inventory";
import { useAuth } from "./AuthProvider";

// Full-page placeholder while the first session check runs
export function Splash() {
  return (
    <div className="splash" role="status" aria-label="Loading">
      <span className="spinner" aria-hidden="true" />
    </div>
  );
}

// Signed-out visitors go to sign-in and come back to the page they wanted
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, member, loading, memberLoading, memberError, refreshMember, signOut } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!session) {
    const next = location.pathname + location.search;
    return <Navigate to={next === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!member && memberError && !memberLoading) {
    return (
      <main className="page">
        <div className="card">
          <div className="empty-state">
            <h3>Couldn't load your account</h3>
            <p>Check your connection and try again.</p>
            <div className="btn-group mt-2">
              <button className="btn btn--primary" onClick={() => void refreshMember()}><RefreshCw size={16} aria-hidden="true" /> Try again</button>
              <button className="btn" onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" /> Sign out</button>
            </div>
          </div>
        </div>
      </main>
    );
  }
  if (!member) return <Splash />;
  if (member.isActive === false) {
    return (
      <main className="page">
        <div className="card">
          <div className="empty-state">
            <span className="empty-state__icon"><UserX size={24} aria-hidden="true" /></span>
            <h3>Your account is turned off</h3>
            <p>Ask a club admin to turn it back on. You can still sign in, but you can't borrow or log anything.</p>
            <button className="btn mt-2" onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" /> Sign out</button>
          </div>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}

const rank: Record<MemberRole, number> = { member: 1, manager: 2, admin: 3 };

// Hides pages from lower roles, the database refuses them anyway
export function RequireRole({ min, children }: { min: MemberRole; children: ReactNode }) {
  const { member } = useAuth();
  if (!member || rank[member.role] < rank[min]) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// Sign-in pages bounce people who are already signed in
export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { session, loading, recovering } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (session && !recovering) {
    const next = new URLSearchParams(location.search).get("next");
    return <Navigate to={next && next.startsWith("/") ? next : "/"} replace />;
  }
  return <>{children}</>;
}
