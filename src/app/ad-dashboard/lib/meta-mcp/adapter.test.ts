import { describe, it, expect } from "vitest";
import {
  parseNum,
  parseMetaDate,
  parseEntitiesPayload,
  adaptInsights,
  adaptAdInsights,
  aggregateDailyInsights,
  registrationsFromResults,
} from "./adapter";

// Real `results` envelope shape captured 2026-06-17 (Tadam, complete_registration).
const REG_RESULTS = {
  value: [
    {
      indicator: "actions:offsite_conversion.fb_pixel_complete_registration",
      values: [{ value: 87, attribution_windows: ["default"] }],
    },
  ],
};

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

describe("registrationsFromResults", () => {
  it("sums values for lead/registration indicators", () => {
    expect(registrationsFromResults(REG_RESULTS)).toBe(87);
    expect(
      registrationsFromResults({
        value: [{ indicator: "conversions:subscribe_website", values: [{ value: "12" }] }],
      })
    ).toBe(12);
  });
  it("ignores non-registration result indicators (e.g. purchase)", () => {
    expect(
      registrationsFromResults({
        value: [
          { indicator: "actions:offsite_conversion.fb_pixel_purchase", values: [{ value: 9 }] },
        ],
      })
    ).toBe(0);
  });
  it("returns 0 for empty/garbage envelopes", () => {
    expect(registrationsFromResults(undefined)).toBe(0);
    expect(registrationsFromResults({})).toBe(0);
    expect(registrationsFromResults({ value: [{ indicator: "x" }] })).toBe(0);
  });
});

describe("adaptInsights — registrations from results fallback", () => {
  // complete_registration-optimized campaign: `lead` is 0, signups live in `results`.
  const PAYLOAD = {
    ad_entities: JSON.stringify([
      {
        amount_spent: "5,087.06 ₪ (ILS)",
        impressions: "85,524",
        "actions:link_click": "2,503",
        lead: "Not available",
        results: REG_RESULTS,
        date_start: "2026-06-16",
      },
    ]),
  };
  it("derives registrations from results when lead is missing", () => {
    const days = adaptInsights(PAYLOAD, "2026-06-16");
    expect(days[0].registrations).toBe(87);
  });
});

describe("aggregateDailyInsights", () => {
  // Two campaigns delivering on the same day → one summed DayData row.
  const CAMPAIGN_DAILY = {
    ad_entities: JSON.stringify([
      {
        name: "Campaign A",
        amount_spent: "156.33 ₪ (ILS)",
        impressions: "2,676",
        "actions:link_click": "48",
        lead: "Not available",
        results: { value: [{ indicator: "actions:offsite_conversion.fb_pixel_complete_registration", values: [{ value: 11 }] }] },
        "actions:omni_purchase": "Not available",
        purchase_roas: "Not available",
        date_start: "2026-06-10",
      },
      {
        name: "Campaign B",
        amount_spent: "100.00 ₪ (ILS)",
        impressions: "1,000",
        "actions:link_click": "20",
        lead: "Not available",
        results: { value: [{ indicator: "actions:offsite_conversion.fb_pixel_complete_registration", values: [{ value: 4 }] }] },
        "actions:omni_purchase": "2",
        purchase_roas: "3",
        date_start: "2026-06-10",
      },
      {
        name: "Campaign A",
        amount_spent: "158.27 ₪ (ILS)",
        impressions: "2,452",
        "actions:link_click": "52",
        lead: "Not available",
        results: { value: [{ indicator: "actions:offsite_conversion.fb_pixel_complete_registration", values: [{ value: 5 }] }] },
        "actions:omni_purchase": "Not available",
        purchase_roas: "Not available",
        date_start: "2026-06-11",
      },
    ]),
  };
  const days = aggregateDailyInsights(CAMPAIGN_DAILY, "2026-06-10");

  it("collapses multiple campaigns per day into one row, sorted by date", () => {
    expect(days).toHaveLength(2);
    expect(days.map((d) => d.date)).toEqual(["2026-06-10", "2026-06-11"]);
  });
  it("sums spend/impressions/clicks/registrations across campaigns", () => {
    expect(days[0].adSpend).toBe(256.33); // 156.33 + 100
    expect(days[0].impressions).toBe(3676); // 2676 + 1000
    expect(days[0].uniqueClicks).toBe(68); // 48 + 20
    expect(days[0].registrations).toBe(15); // 11 + 4 (from results)
    expect(days[0].purchases).toBe(2); // only Campaign B reported
    expect(days[0].revenue).toBe(300); // 100 * 3 (B only)
  });
  it("carries single-campaign days through", () => {
    expect(days[1].registrations).toBe(5);
    expect(days[1].adSpend).toBe(158.27);
  });
  it("drops zero-delivery rows that have no real date_start", () => {
    const withPhantom = {
      ad_entities: JSON.stringify([
        ...JSON.parse(CAMPAIGN_DAILY.ad_entities),
        { name: "Paused", amount_spent: "0", impressions: "0", date_start: "Not available" },
        { name: "Paused2", amount_spent: "0", impressions: "0" },
      ]),
    };
    const d = aggregateDailyInsights(withPhantom);
    expect(d).toHaveLength(2); // still only the two real days
    expect(d.map((x) => x.date)).toEqual(["2026-06-10", "2026-06-11"]);
  });
});

describe("adaptAdInsights", () => {
  const ADS_PAYLOAD = {
    ad_entities: JSON.stringify([
      {
        id: "120001",
        name: "Ad A",
        campaign_id: "23999",
        account_id: 309113761298202,
        amount_spent: "1,000.00 ₪ (ILS)",
        impressions: "50,000",
        reach: "40,000",
        "actions:link_click": "500",
        cpm: "20.00 ₪ (ILS)",
        lead: "10",
        "actions:omni_purchase": "5",
        purchase_roas: "3.5",
        cost_per_result: "100.00 ₪ (ILS)",
      },
    ]),
  };
  const ads = adaptAdInsights(ADS_PAYLOAD);
  it("uses link clicks and derives CTR/CPC from them", () => {
    expect(ads[0].clicks).toBe(500);
    expect(ads[0].ctr).toBe(1); // 500 / 50000 * 100
    expect(ads[0].cpc).toBe(2); // 1000 / 500
  });
  it("falls back campaignName to campaignId (MCP has no name), derives revenue", () => {
    expect(ads[0].campaignId).toBe("23999");
    expect(ads[0].campaignName).toBe("23999");
    expect(ads[0].revenue).toBe(3500); // 1000 * 3.5
    expect(ads[0].leads).toBe(10);
    expect(ads[0].purchases).toBe(5);
  });
});
