import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
type Views = Database["public"]["Views"];

/**
 * The generated types mark every view column as nullable. Each list view selects all columns of
 * its base table, so those columns keep the base table's nullability here.
 */
type Merge<V extends keyof Views, T extends keyof Tables> = Omit<
  Views[V]["Row"],
  keyof Tables[T]["Row"]
> &
  Tables[T]["Row"];

export type ViewRows = {
  assets_list: Merge<"assets_list", "assets">;
  employees_list: Merge<"employees_list", "employees">;
  assignments_list: Merge<"assignments_list", "assignments">;
  agreements_list: Merge<"agreements_list", "agreements">;
  inventory_sessions_list: Merge<"inventory_sessions_list", "inventory_sessions">;
  audit_list: Merge<"audit_list", "audit_log">;
};
