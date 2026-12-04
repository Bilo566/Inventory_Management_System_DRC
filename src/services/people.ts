import type { AuditEntry, Member, MemberRole } from "../types/inventory";
import { call } from "./rpc";

// Admins only

export const listMembers = () => call<Member[]>("list_members", {});

// The last active admin can't be demoted
export const setRole = (userId: string, role: MemberRole) => call<Member>("set_role", { p_user: userId, p_role: role });

// Switched-off accounts can sign in but can't borrow or log anything
export const setActive = (userId: string, active: boolean) =>
  call<Member>("set_active", { p_user: userId, p_active: active });

// Newest first, pass the last entry's id as `before` to load older ones
export const listAuditLog = (limit = 100, before?: number) =>
  call<AuditEntry[]>("list_audit_log", { p_limit: limit, p_before: before });
