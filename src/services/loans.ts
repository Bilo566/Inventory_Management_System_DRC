import type { BorrowRecord, ComponentItem } from "../types/inventory";
import { call, newRequestId, toDateOnly } from "./rpc";

// Same shape as BorrowDialog's BorrowRequest, plus the dialog's request ID
export interface BorrowInput {
  componentId: string;
  quantity: number;
  // Return-by date, YYYY-MM-DD in the club's calendar, the database sets the time
  dueDate: string;
  requestId?: string;
}

// Same shape as ReturnDialog's ReturnRequest, plus the dialog's request ID
export interface ReturnInput {
  borrowId: string;
  quantity: number;
  condition: "good" | "damaged" | "missing_parts";
  note?: string;
  requestId?: string;
}

export interface ReturnResult {
  loan: BorrowRecord;
  // Set when the return was damaged or incomplete and a report was opened
  reportId: string | null;
}

// Member side

// Borrows straight away, or sends a request when the item needs approval
export const borrow = (item: ComponentItem, req: BorrowInput) =>
  call<BorrowRecord>("borrow_item", {
    p_code: item.id,
    p_quantity: req.quantity,
    p_due_date: toDateOnly(req.dueDate),
    p_request_id: req.requestId ?? newRequestId(),
  });

// Good returns go back on the shelf, damaged or incomplete ones wait for a manager
export const giveBack = (req: ReturnInput) =>
  call<ReturnResult>("return_item", {
    p_borrow_id: req.borrowId,
    p_quantity: req.quantity,
    p_condition: req.condition,
    p_note: req.note,
    p_request_id: req.requestId ?? newRequestId(),
  });

export const cancelRequest = (borrowId: string, requestId?: string) =>
  call<BorrowRecord>("cancel_request", { p_borrow_id: borrowId, p_request_id: requestId ?? newRequestId() });

// Open loans and requests first, then history
export const listMyLoans = () => call<BorrowRecord[]>("list_my_loans", {});

// Manager side

// Pending requests, oldest first, each with how many are on the shelf
export const listRequests = () => call<BorrowRecord[]>("list_requests", {});

// Leave dueDate out to keep the date the member picked
export const approve = (borrowId: string, opts: { dueDate?: string; requestId?: string } = {}) =>
  call<BorrowRecord>("approve_request", {
    p_borrow_id: borrowId,
    p_due_date: opts.dueDate ? toDateOnly(opts.dueDate) : undefined,
    p_request_id: opts.requestId ?? newRequestId(),
  });

export const reject = (borrowId: string, note?: string, requestId?: string) =>
  call<BorrowRecord>("reject_request", { p_borrow_id: borrowId, p_note: note, p_request_id: requestId ?? newRequestId() });

export type LoanFilter = "active" | "overdue" | "closed" | "all";

export const listLoans = (filter: LoanFilter = "active") => call<BorrowRecord[]>("list_loans", { p_filter: filter });

export const extendLoan = (borrowId: string, dueDate: string) =>
  call<BorrowRecord>("extend_loan", { p_borrow_id: borrowId, p_due_date: toDateOnly(dueDate) });

// Closes a loan that isn't coming back, the total drops by what was still out
export const markLost = (borrowId: string, note?: string, requestId?: string) =>
  call<BorrowRecord>("mark_loan_lost", { p_borrow_id: borrowId, p_note: note, p_request_id: requestId ?? newRequestId() });
