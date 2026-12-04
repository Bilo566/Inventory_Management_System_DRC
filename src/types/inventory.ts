/* Shared data shapes for the whole app.
   Keep these in step with the RPC functions in supabase/migrations — tell Backend when you change one.
   Fields marked "from the database" are filled in by the services and are optional so old sample code still compiles. */

/** How an item is tracked.
 *  "count"  → countable parts (resistors, jumper wires): we only store how many.
 *  "unit"   → individual devices (camera, tripod): each one has its own tag and status. */
export type TrackingMode = "count" | "unit";

export interface ComponentItem {
  /** The item's code, e.g. "C-001". Used in URLs. */
  id: string;
  name: string;
  category: string;
  partNumber?: string;
  /** Available right now. For "unit" items this equals the number of units with status "available". */
  quantity: number;
  minimumStock: number;
  location: string;
  notes?: string;
  /** Defaults to "count" when missing. */
  tracking?: TrackingMode;
  /** True when a manager must approve a borrow before it goes through. */
  requiresApproval?: boolean;

  // From the database
  /** Same as id, kept separate for clarity in admin screens. */
  code?: string;
  /** Internal database id, only admin tools need it. */
  uuid?: string;
  categoryId?: string;
  specs?: string;
  /** Everything the club owns: available + on loan + held for review. */
  totalQuantity?: number;
  /** How many are out on loan right now (any member). */
  onLoan?: number;
  /** Earliest due date among active loans. */
  nextDueAt?: string;
  /** Held back after a damaged return until a manager checks it. */
  held?: number;
  /** Path in the item-images bucket. */
  imagePath?: string;
  /** Public URL built from imagePath by the services. */
  imageUrl?: string;
  archived?: boolean;
  updatedAt?: string;
}

export type UnitStatus = "available" | "borrowed" | "repair" | "lost" | "retired";

/** One physical device of a "unit" item, e.g. "Camera #2". */
export interface DeviceUnit {
  id: string;
  /** The item's code. */
  componentId: string;
  /** Label printed on the device, e.g. "CAM-02". */
  assetTag: string;
  serialNumber?: string;
  status: UnitStatus;
  notes?: string;
  /** Who has it, when it's out (managers only). */
  borrowerName?: string;
}

export type MemberRole = "member" | "manager" | "admin";

export interface Member {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  /** Switched-off accounts can sign in but can't borrow. */
  isActive?: boolean;
  createdAt?: string;
  /** Admin list only. */
  openLoans?: number;
}

export type BorrowStatus =
  | "pending"   // waiting for a manager (items with requiresApproval)
  | "rejected"  // a manager said no
  | "cancelled" // the member withdrew the request
  | "borrowed"
  | "returned"
  | "overdue"   // borrowed and past its due date (worked out, never stored)
  | "lost";     // a manager closed it as not coming back

export interface BorrowRecord {
  id: string;
  /** The item's code. */
  componentId: string;
  /** Set when a specific device was lent out ("unit" items only). */
  unitId?: string;
  borrowerId: string;
  /** While out: how many are still with the member. Otherwise: how many were requested. */
  quantity: number;
  borrowedAt: string;
  dueAt?: string;
  returnedAt?: string;
  status: BorrowStatus;

  // From the database
  componentName?: string;
  location?: string;
  tracking?: TrackingMode;
  assetTag?: string;
  /** Only managers see other people's names. */
  borrowerName?: string;
  borrowerEmail?: string;
  requestedQuantity?: number;
  returnedQuantity?: number;
  lostQuantity?: number;
  requestedAt?: string;
  closedAt?: string;
  decisionNote?: string;
  decidedByName?: string;
  /** Approval queue only: how many are on the shelf right now. */
  available?: number;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  itemCount?: number;
}

export type ReportKind = "damaged" | "missing_parts" | "lost" | "other";
export type ReportResolution = "restored" | "written_off" | "repair" | "no_action";

/** A problem with an item: a damaged return, or something found broken or missing. */
export interface Report {
  id: string;
  componentId: string;
  componentName: string;
  location: string;
  tracking: TrackingMode;
  unitId?: string;
  assetTag?: string;
  borrowId?: string;
  kind: ReportKind;
  quantity: number;
  /** Stock pulled off the shelf until a manager decides. */
  heldQuantity: number;
  description: string;
  photoPath?: string;
  status: "open" | "resolved";
  resolution?: ReportResolution;
  resolutionNote?: string;
  reportedBy: string;
  reportedByName?: string;
  reportedAt: string;
  resolvedByName?: string;
  resolvedAt?: string;
}

/** A physical count of one item's shelf by a manager.
 *  If fewer are found than the system expected, the gap is "unaccounted"
 *  (taken without being logged — the cabinets aren't locked). */
export interface StockCount {
  id: string;
  componentId: string;
  /** What the system said should be on the shelf. */
  expected: number;
  /** What the manager actually found. */
  counted: number;
  countedBy?: string;
  countedAt: string;
  difference?: number;
  note?: string;
  componentName?: string;
  countedByName?: string;
}

export type MovementKind =
  | "create" | "borrow" | "return" | "hold" | "restore" | "write_off"
  | "lost" | "count" | "adjust" | "unit_status";

/** One line of the stock ledger. */
export interface StockMovement {
  id: number;
  componentId: string;
  componentName: string;
  kind: MovementKind;
  deltaAvailable: number;
  deltaTotal: number;
  assetTag?: string;
  borrowId?: string;
  reportId?: string;
  reason?: string;
  actorName?: string;
  createdAt: string;
}

export interface FilamentSpool {
  /** The spool's code, e.g. "S-001". Used in URLs. */
  id: string;
  brand: string;
  material: string;
  color: string;
  /** Net filament on a new spool, without the empty spool. */
  initialWeightGrams: number;
  remainingWeightGrams: number;
  location: string;
  status: "available" | "in_use" | "empty";

  // From the database
  code?: string;
  uuid?: string;
  diameterMm?: number;
  /** Weight of the empty spool. */
  tareGrams?: number;
  /** What the spool weighs on the scale right now. */
  grossGrams?: number;
  lowThresholdGrams?: number;
  low?: boolean;
  notes?: string;
  archived?: boolean;
  updatedAt?: string;
}

export interface FilamentUsage {
  id: string;
  spoolId: string;
  gramsUsed: number;
  project?: string;
  recordedBy: string;
  recordedAt: string;
}

/** One line of a spool's history: usage, a weigh-in correction, or when it was added. */
export interface SpoolHistoryEntry {
  id: number;
  kind: "create" | "usage" | "correction";
  /** Positive for usage, the change in weight for corrections. */
  gramsUsed: number;
  grossAfter: number;
  project?: string;
  /** Managers only. */
  reason?: string;
  /** Only filled for managers or the member's own entries. */
  recordedBy?: string;
  recordedByName?: string;
  mine: boolean;
  recordedAt: string;
}

export type NotificationKind =
  | "due_tomorrow" | "overdue" | "request_approved" | "request_rejected" | "request_new" | "report_new";

export interface AppNotification {
  id: string;
  kind: NotificationKind | string;
  title: string;
  body: string;
  /** In-app path to open, e.g. "/items/C-003". */
  link?: string;
  createdAt: string;
  readAt?: string;
}

/** One gap behind the dashboard's "Unaccounted" number. */
export interface UnaccountedEntry {
  key: string;
  name: string;
  componentId: string;
  missing: number;
  source: "count" | "loan" | "unit";
  borrowerName?: string;
  at: string;
}

export interface DashboardStats {
  days: number;
  /** Units handed out in the period (approved borrows only). */
  partsUsed: number;
  borrowCount: number;
  returnCount: number;
  pendingCount: number;
  openReportCount: number;
  overdue: BorrowRecord[];
  lowStock: ComponentItem[];
  unaccounted: UnaccountedEntry[];
}

export interface AuditEntry {
  id: number;
  actorName?: string;
  action: "insert" | "update" | "delete";
  table: string;
  rowId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  at: string;
}
