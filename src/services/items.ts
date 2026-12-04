import { supabase } from "../lib/supabase";
import type { BorrowRecord, Category, ComponentItem } from "../types/inventory";
import { call } from "./rpc";

// Public URL for a path in the item-images bucket
export const itemImageUrl = (path: string) => supabase.storage.from("item-images").getPublicUrl(path).data.publicUrl;

// Items come back with a path, screens want a URL
const withImage = (item: ComponentItem): ComponentItem =>
  item.imagePath ? { ...item, imageUrl: itemImageUrl(item.imagePath) } : item;

// Every item members can see, managers can ask for archived ones too
export async function listItems(opts: { includeArchived?: boolean } = {}): Promise<ComponentItem[]> {
  const items = await call<ComponentItem[]>("list_items", { p_include_archived: opts.includeArchived ?? false });
  return items.map(withImage);
}

// An item's loans without names, for "currently borrowed" and "next one back"
export interface ActiveLoanSummary {
  quantity: number;
  dueAt?: string;
}

export interface ItemDetails {
  item: ComponentItem;
  // The signed-in member's own active loan of this item
  myLoan: BorrowRecord | null;
  // The signed-in member's request waiting for approval
  myRequest: BorrowRecord | null;
  activeLoans: ActiveLoanSummary[];
}

export async function getItem(code: string): Promise<ItemDetails> {
  const d = await call<ItemDetails>("get_item", { p_code: code });
  return { ...d, item: withImage(d.item) };
}

export const listCategories = (opts: { includeArchived?: boolean } = {}) =>
  call<Category[]>("list_categories", { p_include_archived: opts.includeArchived ?? false });
