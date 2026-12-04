import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import type { Member } from "../types/inventory";
import { getCurrentMember, getSession, onAuthChange, signOut as serviceSignOut } from "../services";

interface AuthState {
  session: Session | null;
  // The signed-in member with their role, null while signed out
  member: Member | null;
  // True until the first session check finishes, so guards don't bounce people to sign-in
  loading: boolean;
  // Set when the reset-password link signs someone in just to change their password
  recovering: boolean;
  // True while the profile loads after a sign-in
  memberLoading: boolean;
  // Set when the profile couldn't be loaded, the guard offers a retry
  memberError: boolean;
  refreshMember: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState(false);

  const loadMember = useCallback(async (s: Session | null) => {
    if (!s) { setMember(null); setMemberError(false); return; }
    setMemberLoading(true);
    try {
      setMember(await getCurrentMember());
      setMemberError(false);
    } catch {
      setMember(null);
      setMemberError(true);
    } finally {
      setMemberLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    getSession().then(async s => {
      if (!alive) return;
      setSession(s);
      await loadMember(s);
      if (alive) setLoading(false);
    });
    const unsubscribe = onAuthChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_OUT") { setRecovering(false); queryClient.clear(); }
      // Token refreshes keep the same person, no need to reload the profile
      if (event !== "TOKEN_REFRESHED") void loadMember(s);
    });
    return () => { alive = false; unsubscribe(); };
  }, [loadMember, queryClient]);

  const value: AuthState = {
    session,
    member,
    loading,
    recovering,
    memberLoading,
    memberError,
    refreshMember: () => loadMember(session),
    signOut: async () => { await serviceSignOut(); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}

// Managers and admins share the admin pages, admins also get people and history
export const canManage = (m: Member | null) => m?.role === "manager" || m?.role === "admin";
export const isAdmin = (m: Member | null) => m?.role === "admin";
