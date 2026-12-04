import { supabase } from "../lib/supabase";
import type { Database } from "../types/database";
import { toAppError } from "./errors";

type Fns = Database["public"]["Functions"];

// Every service goes through here, so errors always come out as AppError
export async function call<T, K extends keyof Fns = keyof Fns>(fn: K, args: Fns[K]["Args"]): Promise<T> {
  // Args are checked against the generated types above, the cast just gets past supabase-js overloads
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw toAppError(error);
  return data as T;
}

// One ID per dialog open, so a double click or a retry can't borrow twice
export const newRequestId = () => crypto.randomUUID();

// Turns a Date or YYYY-MM-DD into the date-only string the database expects
export const toDateOnly = (d: Date | string) =>
  typeof d === "string" ? d.slice(0, 10)
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
