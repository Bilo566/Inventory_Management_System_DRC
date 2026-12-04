export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_stock: {
        Args: { p_code: string; p_delta: number; p_reason: string; p_request_id?: string }
        Returns: Json
      }
      approve_request: {
        Args: { p_borrow_id: string; p_due_date?: string; p_request_id?: string }
        Returns: Json
      }
      archive_category: {
        Args: { p_id: string; p_archived?: boolean }
        Returns: Json
      }
      archive_item: {
        Args: { p_code: string; p_archived?: boolean }
        Returns: Json
      }
      archive_spool: {
        Args: { p_code: string; p_archived?: boolean }
        Returns: Json
      }
      borrow_item: {
        Args: { p_code: string; p_quantity: number; p_due_date: string; p_request_id?: string }
        Returns: Json
      }
      cancel_request: {
        Args: { p_borrow_id: string; p_request_id?: string }
        Returns: Json
      }
      claim_email_batch: {
        Args: { p_limit?: number }
        Returns: Json
      }
      correct_spool_weight: {
        Args: { p_code: string; p_gross_grams: number; p_reason: string; p_request_id?: string }
        Returns: Json
      }
      dashboard_stats: {
        Args: { p_days?: number }
        Returns: Json
      }
      delete_item: {
        Args: { p_code: string }
        Returns: Json
      }
      extend_loan: {
        Args: { p_borrow_id: string; p_due_date: string }
        Returns: Json
      }
      file_report: {
        Args: { p_code: string; p_kind: string; p_description: string; p_quantity?: number; p_borrow_id?: string; p_asset_tag?: string; p_photo_path?: string; p_request_id?: string }
        Returns: Json
      }
      finish_email: {
        Args: { p_id: string; p_status: string; p_error?: string }
        Returns: undefined
      }
      get_item: {
        Args: { p_code: string }
        Returns: Json
      }
      get_me: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_spool: {
        Args: { p_code: string }
        Returns: Json
      }
      list_audit_log: {
        Args: { p_limit?: number; p_before?: number }
        Returns: Json
      }
      list_categories: {
        Args: { p_include_archived?: boolean }
        Returns: Json
      }
      list_items: {
        Args: { p_include_archived?: boolean }
        Returns: Json
      }
      list_loans: {
        Args: { p_filter?: string }
        Returns: Json
      }
      list_members: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_movements: {
        Args: { p_code?: string; p_limit?: number }
        Returns: Json
      }
      list_my_loans: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_my_reports: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_notifications: {
        Args: { p_limit?: number }
        Returns: Json
      }
      list_reports: {
        Args: { p_status?: string }
        Returns: Json
      }
      list_requests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      list_spools: {
        Args: { p_include_archived?: boolean }
        Returns: Json
      }
      list_stock_counts: {
        Args: { p_code?: string; p_limit?: number }
        Returns: Json
      }
      list_units: {
        Args: { p_code: string }
        Returns: Json
      }
      log_filament_usage: {
        Args: { p_code: string; p_grams: number; p_project?: string; p_request_id?: string }
        Returns: Json
      }
      mark_loan_lost: {
        Args: { p_borrow_id: string; p_note?: string; p_request_id?: string }
        Returns: Json
      }
      mark_notifications_read: {
        Args: { p_ids?: string[] }
        Returns: Json
      }
      ping: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      record_stock_count: {
        Args: { p_code: string; p_counted: number; p_note?: string; p_request_id?: string }
        Returns: Json
      }
      reject_request: {
        Args: { p_borrow_id: string; p_note?: string; p_request_id?: string }
        Returns: Json
      }
      resolve_report: {
        Args: { p_report_id: string; p_resolution: string; p_note?: string; p_request_id?: string }
        Returns: Json
      }
      return_item: {
        Args: { p_borrow_id: string; p_quantity: number; p_condition: string; p_note?: string; p_request_id?: string }
        Returns: Json
      }
      save_category: {
        Args: { p: Json }
        Returns: Json
      }
      save_item: {
        Args: { p: Json }
        Returns: Json
      }
      save_spool: {
        Args: { p: Json }
        Returns: Json
      }
      save_unit: {
        Args: { p: Json }
        Returns: Json
      }
      set_active: {
        Args: { p_user: string; p_active: boolean }
        Returns: Json
      }
      set_role: {
        Args: { p_user: string; p_role: string }
        Returns: Json
      }
      set_unit_status: {
        Args: { p_unit_id: string; p_status: string; p_note?: string }
        Returns: Json
      }
      update_my_profile: {
        Args: { p_full_name: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
