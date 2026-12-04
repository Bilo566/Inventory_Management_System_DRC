// Turns database error codes into sentences the dialogs can show as is

export type ErrorCode =
  | "not_signed_in" | "account_inactive" | "forbidden" | "not_found" | "invalid_input"
  | "invalid_quantity" | "insufficient_stock" | "already_borrowing" | "due_date_past"
  | "exceeds_outstanding" | "note_required" | "exceeds_remaining" | "wrong_status"
  | "self_approval" | "last_admin" | "has_history" | "has_open_loans" | "in_use"
  | "duplicate" | "wrong_tracking" | "invalid_resolution"
  | "invalid_credentials" | "email_not_confirmed" | "user_already_exists" | "weak_password" | "rate_limited"
  | "network" | "unknown";

type Detail = Record<string, unknown>;

const messages: Record<ErrorCode, (d: Detail) => string> = {
  not_signed_in: () => "Please sign in again.",
  account_inactive: () => "Your account is turned off. Ask a club admin to turn it back on.",
  forbidden: () => "You don't have permission to do that.",
  not_found: () => "That no longer exists. Refresh the page and try again.",
  invalid_input: d => d.field ? `Check the ${String(d.field).replace(/([A-Z])/g, " $1").toLowerCase()} field.` : "Some details aren't valid. Check the form.",
  invalid_quantity: () => "Enter a whole number of at least 1.",
  insufficient_stock: d => typeof d.available === "number"
    ? d.available === 0 ? "None are available right now." : `Only ${d.available} ${d.available === 1 ? "is" : "are"} available now.`
    : "Not enough in stock.",
  already_borrowing: () => "You already have this item out or requested.",
  due_date_past: () => "The return date can't be in the past.",
  exceeds_outstanding: d => typeof d.outstanding === "number" ? `You only have ${d.outstanding} of these out.` : "That's more than you have out.",
  note_required: () => "Tell the committee what happened.",
  exceeds_remaining: d => typeof d.remaining === "number" ? `Only ${d.remaining} g left on this spool.` : "That's more than is left on the spool.",
  wrong_status: () => "This was already handled. Refresh the page to see the latest.",
  self_approval: () => "Someone else has to approve your own request.",
  last_admin: () => "The club needs at least one admin.",
  has_history: () => "This has borrow history, so archive it instead.",
  has_open_loans: () => "Close its open loans and requests first.",
  in_use: () => "Move or archive the items in this category first.",
  duplicate: () => "That name or tag is already used.",
  wrong_tracking: () => "That doesn't apply to this kind of item.",
  invalid_resolution: () => "That outcome doesn't fit this report.",
  invalid_credentials: () => "That email and password don't match.",
  email_not_confirmed: () => "Confirm your email first. Check your inbox for the link.",
  user_already_exists: () => "There's already an account with that email. Try signing in.",
  weak_password: () => "Use a password of at least 8 characters.",
  rate_limited: () => "Too many tries. Wait a minute and try again.",
  network: () => "Couldn't reach the server. Check your connection and try again.",
  unknown: () => "Something went wrong. Please try again.",
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly detail: Detail;

  constructor(code: ErrorCode, detail: Detail = {}) {
    super(messages[code](detail));
    this.name = "AppError";
    this.code = code;
    this.detail = detail;
  }
}

const isCode = (c: string): c is ErrorCode => c in messages;

// Accepts a PostgREST, auth or fetch error and returns an AppError
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const e = (err ?? {}) as { code?: string; message?: string; details?: string | null; name?: string };
  // Function errors carry the code as the message and numbers as JSON in details
  if (e.code === "P0001" && e.message && isCode(e.message)) {
    let detail: Detail = {};
    try { detail = e.details ? JSON.parse(e.details) : {}; } catch { /* plain text detail */ }
    return new AppError(e.message, detail);
  }
  if (e.code === "42501" || e.code === "PGRST301") return new AppError("forbidden");
  // Supabase Auth errors carry their own codes
  if (e.code === "invalid_credentials" || /invalid login credentials/i.test(e.message ?? "")) return new AppError("invalid_credentials");
  if (e.code === "email_not_confirmed") return new AppError("email_not_confirmed");
  if (e.code === "user_already_exists" || e.code === "email_exists") return new AppError("user_already_exists");
  if (e.code === "weak_password") return new AppError("weak_password");
  if (e.code === "over_email_send_rate_limit" || e.code === "over_request_rate_limit") return new AppError("rate_limited");
  if (e.name === "TypeError" || /fetch|network/i.test(e.message ?? "")) return new AppError("network");
  return new AppError("unknown");
}
