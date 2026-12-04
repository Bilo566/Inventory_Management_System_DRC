import type { DashboardStats, StockCount, StockMovement, ComponentItem } from "../types/inventory";
import { call, newRequestId } from "./rpc";

export const dashboardStats = (days = 30) => call<DashboardStats>("dashboard_stats", { p_days: days });

export interface CountResult extends StockCount {
  // The item after the count was applied
  item: ComponentItem;
}

// Counted parts only, a gap moves available and total together
export const recordCount = (code: string, counted: number, note?: string, requestId?: string) =>
  call<CountResult>("record_stock_count", {
    p_code: code,
    p_counted: counted,
    p_note: note,
    p_request_id: requestId ?? newRequestId(),
  });

// New purchases (positive) or a correction (negative), a reason is required
export const adjustStock = (code: string, delta: number, reason: string, requestId?: string) =>
  call<ComponentItem>("adjust_stock", {
    p_code: code,
    p_delta: delta,
    p_reason: reason,
    p_request_id: requestId ?? newRequestId(),
  });

export const listStockCounts = (code?: string, limit = 100) =>
  call<StockCount[]>("list_stock_counts", { p_code: code, p_limit: limit });

// The stock ledger, newest first
export const listMovements = (code?: string, limit = 100) =>
  call<StockMovement[]>("list_movements", { p_code: code, p_limit: limit });
