import { supabase } from "../lib/supabase";
import type { Report, ReportKind, ReportResolution } from "../types/inventory";
import { AppError, toAppError } from "./errors";
import { call, newRequestId } from "./rpc";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// Uploads into the member's own folder, the only place storage lets them write
export async function uploadReportPhoto(file: File): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type)) throw new AppError("invalid_input", { field: "photo" });
  if (file.size > MAX_PHOTO_BYTES) throw new AppError("invalid_input", { field: "photo" });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new AppError("not_signed_in");
  const ext = file.type.split("/")[1].replace("jpeg", "jpg");
  const path = `${auth.user.id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("report-photos").upload(path, file, { contentType: file.type });
  if (error) throw toAppError(error);
  return path;
}

// Report photos are private, this makes a link that works for an hour
export async function reportPhotoUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("report-photos").createSignedUrl(path, 3600);
  if (error) throw toAppError(error);
  return data.signedUrl;
}

export interface ReportInput {
  // The item's code
  componentId: string;
  kind: ReportKind;
  description: string;
  quantity?: number;
  // Link it to one of the member's loans
  borrowId?: string;
  // Which device, for unit-tracked items
  assetTag?: string;
  photo?: File;
  requestId?: string;
}

export async function fileReport(input: ReportInput): Promise<Report> {
  const photoPath = input.photo ? await uploadReportPhoto(input.photo) : undefined;
  return call<Report>("file_report", {
    p_code: input.componentId,
    p_kind: input.kind,
    p_description: input.description,
    p_quantity: input.quantity ?? 1,
    p_borrow_id: input.borrowId,
    p_asset_tag: input.assetTag,
    p_photo_path: photoPath,
    p_request_id: input.requestId ?? newRequestId(),
  });
}

export const listMyReports = () => call<Report[]>("list_my_reports", {});

export const listReports = (status: "open" | "resolved" | "all" = "open") =>
  call<Report[]>("list_reports", { p_status: status });

// Held stock must be restored or written off, repair is for devices only
export const resolveReport = (reportId: string, resolution: ReportResolution, note?: string, requestId?: string) =>
  call<Report>("resolve_report", {
    p_report_id: reportId,
    p_resolution: resolution,
    p_note: note,
    p_request_id: requestId ?? newRequestId(),
  });
