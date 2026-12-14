/** Days without a device check-in after which it is flagged as late / critical. */
export const CHECKIN_LATE_DAYS = 30;
export const CHECKIN_CRITICAL_DAYS = 90;

export type CheckinState = "ok" | "atrasado" | "critico" | "nunca";

const DAY = 24 * 60 * 60 * 1000;

export function checkinState(lastSync: string | null | undefined, now = new Date()): CheckinState {
  if (!lastSync) return "nunca";
  const age = (now.getTime() - new Date(lastSync).getTime()) / DAY;
  if (age > CHECKIN_CRITICAL_DAYS) return "critico";
  if (age > CHECKIN_LATE_DAYS) return "atrasado";
  return "ok";
}

/** Start of the day (UTC) `days` ago, so list queries keep a stable cache key during the day. */
export function daysAgoIso(days: number, now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

export const checkinFilterLabel: Record<string, string> = {
  "7": "Check-in nos últimos 7 dias",
  "30": "Sem check-in há mais de 30 dias",
  "90": "Sem check-in há mais de 90 dias",
  nunca: "Nunca fez check-in",
};

export type ListCondition = [column: string, operator: string, value: string];

/** Translates the check-in filter of the asset list into query conditions. */
export function checkinFilterQuery(
  filter: string,
  now = new Date(),
): { where: ListCondition[]; or?: string } {
  if (filter === "7") return { where: [["intune_last_sync", "gte", daysAgoIso(7, now)]] };
  if (filter === "nunca") return { where: [["intune_last_sync", "is", "null"]] };
  if (filter === "30" || filter === "90")
    return {
      where: [],
      or: `intune_last_sync.is.null,intune_last_sync.lt.${daysAgoIso(Number(filter), now)}`,
    };
  return { where: [] };
}

function locationKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/** Groups locations that differ only by accents or letter case, largest first. */
export function mergeLocations(rows: Array<{ location: string; total: number }>) {
  const grouped = new Map<string, { location: string; total: number }>();
  for (const row of rows) {
    const key = locationKey(row.location);
    if (!key) continue;
    const current = grouped.get(key);
    grouped.set(key, {
      location: current?.location ?? row.location.trim(),
      total: (current?.total ?? 0) + row.total,
    });
  }
  return [...grouped.values()].sort(
    (a, b) => b.total - a.total || a.location.localeCompare(b.location, "pt-BR"),
  );
}
