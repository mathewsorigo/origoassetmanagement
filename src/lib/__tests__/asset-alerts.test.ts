import { describe, expect, it } from "vitest";
import { checkinFilterQuery, checkinState, daysAgoIso, mergeLocations } from "@/lib/asset-alerts";
import { parseBrDate } from "@/lib/br-date";

const now = new Date("2026-12-14T18:00:00Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();

describe("check-in alert", () => {
  it("flags a device with no check-in at all", () => {
    expect(checkinState(null, now)).toBe("nunca");
  });
  it("is fine up to 30 days without check-in", () => {
    expect(checkinState(daysAgo(30), now)).toBe("ok");
  });
  it("is late after more than 30 days", () => {
    expect(checkinState(daysAgo(31), now)).toBe("atrasado");
    expect(checkinState(daysAgo(90), now)).toBe("atrasado");
  });
  it("is critical after more than 90 days", () => {
    expect(checkinState(daysAgo(91), now)).toBe("critico");
  });
});

describe("check-in filter of the asset list", () => {
  it("'more than 30 days' also includes devices that never checked in", () => {
    expect(checkinFilterQuery("30", now)).toEqual({
      where: [],
      or: "intune_last_sync.is.null,intune_last_sync.lt.2026-11-14T00:00:00.000Z",
    });
  });
  it("'last 7 days' only includes recent check-ins", () => {
    expect(checkinFilterQuery("7", now).where).toEqual([
      ["intune_last_sync", "gte", "2026-12-07T00:00:00.000Z"],
    ]);
  });
  it("'never' only includes devices without any check-in", () => {
    expect(checkinFilterQuery("nunca", now)).toEqual({
      where: [["intune_last_sync", "is", "null"]],
    });
  });
  it("applies nothing when the filter is off", () => {
    expect(checkinFilterQuery("todos", now)).toEqual({ where: [] });
  });
  it("keeps the same cut-off during the whole day", () => {
    expect(daysAgoIso(30, new Date("2026-12-14T00:05:00Z"))).toBe(
      daysAgoIso(30, new Date("2026-12-14T23:55:00Z")),
    );
  });
});

describe("locations on the dashboard", () => {
  it("counts 'São Paulo' and 'sao paulo' as one place", () => {
    expect(
      mergeLocations([
        { location: "São Paulo", total: 100 },
        { location: "sao paulo", total: 4 },
        { location: "Santo Amaro", total: 7 },
      ]),
    ).toEqual([
      { location: "São Paulo", total: 104 },
      { location: "Santo Amaro", total: 7 },
    ]);
  });
});

describe("Brazilian date field", () => {
  it("reads dd/mm/aaaa", () => {
    expect(parseBrDate("14/12/2026")).toBe("2026-12-14");
  });
  it("rejects incomplete or impossible dates", () => {
    expect(parseBrDate("14/12/20")).toBe("");
    expect(parseBrDate("31/02/2026")).toBe("");
  });
});
