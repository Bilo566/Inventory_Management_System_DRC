import type { ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface QueryErrorProps {
  error: unknown;
  onRetry?: () => void;
}

// Same error card on every screen, with the friendly message from the services
export function QueryError({ error, onRetry }: QueryErrorProps) {
  const message = error instanceof Error ? error.message : "Something went wrong. Please try again.";
  return (
    <div className="alert alert--danger" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <span className="stack-sm" style={{ flex: 1 }}>
        <span>{message}</span>
      </span>
      {onRetry && (
        <button className="btn btn--sm" onClick={onRetry}><RefreshCw size={14} aria-hidden="true" /> Try again</button>
      )}
    </div>
  );
}

// Grey placeholder rows while a list loads
export function SkeletonRows({ rows = 4, height = 56 }: { rows?: number; height?: number }) {
  return (
    <div className="stack-sm" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height }} />)}
    </div>
  );
}

interface EmptyProps {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}

export function Empty({ icon, title, children }: EmptyProps) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon">{icon}</span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
