import { supabase } from "../lib/supabase";
import type { Category, ComponentItem, DeviceUnit, TrackingMode, UnitStatus } from "../types/inventory";
import { AppError, toAppError } from "./errors";
import { call } from "./rpc";

export interface ItemInput {
  // Leave out to add a new item
  code?: string;
  name: string;
  categoryId: string;
  location: string;
  partNumber?: string;
  specs?: string;
  notes?: string;
  minimumStock?: number;
  requiresApproval?: boolean;
  // Path from uploadItemImage, or "" to remove the picture
  imagePath?: string;
  // New items only, can't change later
  tracking?: TrackingMode;
  // New counted items only, later changes go through counts and adjustments
  initialQuantity?: number;
}

export const saveItem = (input: ItemInput) => call<ComponentItem>("save_item", { p: { ...input } });

export const archiveItem = (code: string, archived = true) =>
  call<ComponentItem>("archive_item", { p_code: code, p_archived: archived });

// Admins only, and only for items with no history
export const deleteItem = (code: string) => call<{ deleted: string }>("delete_item", { p_code: code });

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Uploads a picture to item-images and returns the path to save on the item
export async function uploadItemImage(file: File): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type) || file.size > 2 * 1024 * 1024) {
    throw new AppError("invalid_input", { field: "image" });
  }
  const path = `items/${crypto.randomUUID()}.${file.type.split("/")[1].replace("jpeg", "jpg")}`;
  const { error } = await supabase.storage.from("item-images").upload(path, file, { contentType: file.type });
  if (error) throw toAppError(error);
  return path;
}

// Devices

export const listUnits = (code: string) => call<DeviceUnit[]>("list_units", { p_code: code });

export interface UnitInput {
  // Leave out to add a new unit
  id?: string;
  // The item's code, needed for new units
  componentId?: string;
  assetTag: string;
  serialNumber?: string;
  notes?: string;
}

export const saveUnit = (input: UnitInput) => call<DeviceUnit>("save_unit", { p: { ...input } });

// Anything but "borrowed", which only changes through loans
export const setUnitStatus = (unitId: string, status: Exclude<UnitStatus, "borrowed">, note?: string) =>
  call<DeviceUnit>("set_unit_status", { p_unit_id: unitId, p_status: status, p_note: note });

// Categories

export const saveCategory = (input: { id?: string; name: string; sortOrder?: number }) =>
  call<Category>("save_category", { p: { ...input } });

export const archiveCategory = (id: string, archived = true) =>
  call<Category>("archive_category", { p_id: id, p_archived: archived });
