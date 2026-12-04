import type { FilamentSpool, SpoolHistoryEntry } from "../types/inventory";
import { call, newRequestId } from "./rpc";

export const listSpools = (opts: { includeArchived?: boolean } = {}) =>
  call<FilamentSpool[]>("list_spools", { p_include_archived: opts.includeArchived ?? false });

export interface SpoolDetails {
  spool: FilamentSpool;
  // Newest first, the last 50 entries
  history: SpoolHistoryEntry[];
}

export const getSpool = (code: string) => call<SpoolDetails>("get_spool", { p_code: code });

// Any member can log what a print used, in grams
export const logUsage = (code: string, grams: number, project?: string, requestId?: string) =>
  call<FilamentSpool>("log_filament_usage", {
    p_code: code,
    p_grams: grams,
    p_project: project,
    p_request_id: requestId ?? newRequestId(),
  });

export interface SpoolInput {
  // Leave out to add a new spool
  code?: string;
  brand: string;
  material: string;
  color: string;
  diameterMm?: 1.75 | 2.85;
  // Filament on a new spool, without the empty spool
  initialWeightGrams: number;
  // Weight of the empty spool
  tareGrams?: number;
  // New spools only: what it weighs now, if it's already been opened
  grossGrams?: number;
  lowThresholdGrams?: number;
  location: string;
  notes?: string;
}

export const saveSpool = (input: SpoolInput) => call<FilamentSpool>("save_spool", { p: { ...input } });

export const archiveSpool = (code: string, archived = true) =>
  call<FilamentSpool>("archive_spool", { p_code: code, p_archived: archived });

// Puts the spool on the scale and records the real weight, a reason is required
export const correctWeight = (code: string, grossGrams: number, reason: string, requestId?: string) =>
  call<FilamentSpool>("correct_spool_weight", {
    p_code: code,
    p_gross_grams: grossGrams,
    p_reason: reason,
    p_request_id: requestId ?? newRequestId(),
  });
