import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type DashboardSummary = {
  total: number;
  employees: number;
  by_status: Record<string, number>;
  by_type: Record<string, number>;
  by_month: Record<string, number>;
  locations: Array<{ location: string; total: number }>;
  without_location: number;
  agreements: number;
  signed: number;
  active: number;
  contracts: number;
  alerts: {
    inactive_holder: number;
    stale_checkin: number;
    no_bitdefender: number;
    no_location: number;
    lease_30: number;
    lease_60: number;
    lease_90: number;
    lease_expired: number;
  };
};

/** Totals computed by the database in one call; RLS of the signed-in user applies. */
export const dashboardSummaryOptions = queryOptions({
  queryKey: ["painel", "summary"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("dashboard_summary");
    if (error) throw error;
    return data as unknown as DashboardSummary;
  },
});
