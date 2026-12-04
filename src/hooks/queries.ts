import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as api from "../services";

// Every cache key in one place, so a change refreshes everything that shows it
export const keys = {
  items: (archived = false) => ["items", { archived }] as const,
  item: (code: string) => ["item", code] as const,
  categories: (archived = false) => ["categories", { archived }] as const,
  myLoans: ["my-loans"] as const,
  myReports: ["my-reports"] as const,
  notifications: ["notifications"] as const,
  spools: (archived = false) => ["spools", { archived }] as const,
  spool: (code: string) => ["spool", code] as const,
  requests: ["requests"] as const,
  loans: (filter: api.LoanFilter) => ["loans", filter] as const,
  reports: (status: string) => ["reports", status] as const,
  dashboard: (days: number) => ["dashboard", days] as const,
  units: (code: string) => ["units", code] as const,
  counts: ["stock-counts"] as const,
  movements: (code?: string) => ["movements", code ?? "all"] as const,
  members: ["members"] as const,
  audit: ["audit"] as const,
};

// Anything that moves stock can change almost every screen, so refresh them all
const stockKeys = ["items", "item", "my-loans", "my-reports", "requests", "loans", "reports", "dashboard",
  "units", "stock-counts", "movements", "notifications", "categories"];

export function useRefreshAll() {
  const qc = useQueryClient();
  return () => Promise.all(stockKeys.map(k => qc.invalidateQueries({ queryKey: [k] })));
}

// Wraps a service call so every screen gets the same refresh after it succeeds
export function useAction<A, R>(fn: (args: A) => Promise<R>, extraKeys: string[] = []) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([...stockKeys, ...extraKeys].map(k => qc.invalidateQueries({ queryKey: [k] }))),
  });
}

// Members

export const useItems = (opts: { includeArchived?: boolean } = {}) =>
  useQuery({ queryKey: keys.items(!!opts.includeArchived), queryFn: () => api.listItems(opts) });

export const useItem = (code: string) =>
  useQuery({ queryKey: keys.item(code), queryFn: () => api.getItem(code), enabled: !!code });

export const useCategories = (opts: { includeArchived?: boolean } = {}) =>
  useQuery({ queryKey: keys.categories(!!opts.includeArchived), queryFn: () => api.listCategories(opts) });

export const useMyLoans = () => useQuery({ queryKey: keys.myLoans, queryFn: api.listMyLoans });

export const useMyReports = () => useQuery({ queryKey: keys.myReports, queryFn: api.listMyReports });

// The bell checks once a minute while the tab is open
export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: () => api.listNotifications(50), refetchInterval: 60_000 });

export const useSpools = (opts: { includeArchived?: boolean } = {}) =>
  useQuery({ queryKey: keys.spools(!!opts.includeArchived), queryFn: () => api.listSpools(opts) });

export const useSpool = (code: string) =>
  useQuery({ queryKey: keys.spool(code), queryFn: () => api.getSpool(code), enabled: !!code });

// Managers

export const useRequests = () => useQuery({ queryKey: keys.requests, queryFn: api.listRequests });

export const useLoans = (filter: api.LoanFilter) => useQuery({ queryKey: keys.loans(filter), queryFn: () => api.listLoans(filter) });

export const useReports = (status: "open" | "resolved" | "all") =>
  useQuery({ queryKey: keys.reports(status), queryFn: () => api.listReports(status) });

export const useDashboard = (days = 30) => useQuery({ queryKey: keys.dashboard(days), queryFn: () => api.dashboardStats(days) });

export const useUnits = (code: string, enabled = true) =>
  useQuery({ queryKey: keys.units(code), queryFn: () => api.listUnits(code), enabled: enabled && !!code });

export const useStockCounts = () => useQuery({ queryKey: keys.counts, queryFn: () => api.listStockCounts(undefined, 50) });

export const useMovements = (code?: string) =>
  useQuery({ queryKey: keys.movements(code), queryFn: () => api.listMovements(code, 50) });

// Admins

export const useMembers = () => useQuery({ queryKey: keys.members, queryFn: api.listMembers });
