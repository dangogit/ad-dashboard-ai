import { describe, it, expect } from "vitest";
import { parseNum, parseMetaDate, parseEntitiesPayload, adaptInsights } from "./adapter";

// Real tool output captured 2026-06-14 (The Next Level, last_3d).
const REAL_PAYLOAD = {
  ad_entities: JSON.stringify([
    {
      id: "309113761298202",
      name: "The Next Level",
      account_id: 309113761298202,
      amount_spent: "417.81 ₪ (ILS)",
      impressions: "16,682",
      date_start: "11 ביוני 2026",
      date_stop: "11 ביוני 2026",
      lead: "4",
      "actions:link_click": "104",
      "actions:omni_purchase": "1",
      purchase_roas: "102.53",
    },
    {
      id: "309113761298202",
      name: "The Next Level",
      account_id: 309113761298202,
      amount_spent: "387.69 ₪ (ILS)",
      impressions: "17,289",
      date_start: "12 ביוני 2026",
      date_stop: "12 ביוני 2026",
      lead: "7",
      "actions:link_click": "106",
      "actions:omni_purchase": "Not available",
      purchase_roas: "Not available",
    },
  ]),
};

describe("parseNum", () => {
  it("strips currency, nbsp, commas, percent", () => {
    expect(parseNum("417.81 ₪ (ILS)")).toBe(417.81);
    expect(parseNum("16,682")).toBe(16682);
    expect(parseNum("1.05%")).toBe(1.05);
  });
  it("treats 'Not available' and empty as 0", () => {
    expect(parseNum("Not available")).toBe(0);
    expect(parseNum("")).toBe(0);
    expect(parseNum(undefined)).toBe(0);
  });
});

describe("parseMetaDate", () => {
  it("parses Hebrew dates", () => {
    expect(parseMetaDate("11 ביוני 2026", "2000-01-01")).toBe("2026-06-11");
    expect(parseMetaDate("3 בינואר 2026", "2000-01-01")).toBe("2026-01-03");
  });
  it("passes through ISO", () => {
    expect(parseMetaDate("2026-06-11", "2000-01-01")).toBe("2026-06-11");
  });
  it("falls back when unparseable", () => {
    expect(parseMetaDate("???", "2026-06-11")).toBe("2026-06-11");
  });
});

describe("parseEntitiesPayload", () => {
  it("unwraps stringified ad_entities", () => {
    expect(parseEntitiesPayload(REAL_PAYLOAD)).toHaveLength(2);
  });
  it("handles array ad_entities", () => {
    expect(parseEntitiesPayload({ ad_entities: [{ a: 1 }] })).toHaveLength(1);
  });
  it("returns [] for empty/garbage", () => {
    expect(parseEntitiesPayload({})).toEqual([]);
  });
});

describe("adaptInsights", () => {
  const days = adaptInsights(REAL_PAYLOAD, "2026-06-11");
  it("maps fields and derives revenue", () => {
    expect(days[0]).toEqual({
      date: "2026-06-11",
      adSpend: 417.81,
      impressions: 16682,
      uniqueClicks: 104,
      landingPageViews: 0,
      registrations: 4,
      purchases: 1,
      revenue: 42838.06, // 417.81 * 102.53, rounded to 2dp
      adName: "",
      notes: "",
    });
  });
  it("handles 'Not available' roas as 0 revenue/purchases, keeps leads", () => {
    expect(days[1].revenue).toBe(0);
    expect(days[1].purchases).toBe(0);
    expect(days[1].registrations).toBe(7);
    expect(days[1].date).toBe("2026-06-12");
  });
});
