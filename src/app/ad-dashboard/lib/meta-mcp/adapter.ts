import type { DayData } from "../types";
import type { AdInsight } from "../meta-api";

const NOT_AVAILABLE = new Set(["not available", "n/a", "-", "", "null", "undefined"]);

/** Parse a Meta-MCP formatted value string into a number. */
export function parseNum(v: unknown): number {
  if (v == null) return 0;
  const s = String(v).trim();
  if (NOT_AVAILABLE.has(s.toLowerCase())) return 0;
  const cleaned = s.replace(/[^0-9.\-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const HE_MONTHS: Record<string, number> = {
  "ינואר": 1,
  "פברואר": 2,
  "מרץ": 3,
  "אפריל": 4,
  "מאי": 5,
  "יוני": 6,
  "יולי": 7,
  "אוגוסט": 8,
  "ספטמבר": 9,
  "אוקטובר": 10,
  "נובמבר": 11,
  "דצמבר": 12,
};

/** Convert a localized MCP date string to ISO (YYYY-MM-DD). Falls back if unparseable. */
export function parseMetaDate(s: string | undefined, fallbackISO: string): string {
  if (!s) return fallbackISO;
  const str = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  // Hebrew: "11 ביוני 2026" (month may carry a leading ב prefix)
  const he = str.match(/^(\d{1,2})\s+ב?([֐-׿]+)\s+(\d{4})$/);
  if (he) {
    const day = Number(he[1]);
    const mon = HE_MONTHS[he[2]];
    const yr = Number(he[3]);
    if (mon) return `${yr}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const t = Date.parse(str); // English / other locales
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return fallbackISO;
}

interface RawRow {
  amount_spent?: string;
  impressions?: string;
  clicks?: string;
  "actions:link_click"?: string;
  lead?: string;
  results?: unknown;
  "actions:omni_purchase"?: string;
  purchase_roas?: string;
  date_start?: string;
  [k: string]: unknown;
}

// The MCP `ads_get_ad_entities` tool does NOT return a full `actions` array, so
// the Graph path's "scan AUTO_LEAD_TYPES" trick (lib/meta-api.ts) is unavailable.
// Instead we read the `results` field — the campaign's own optimization result —
// and count it as a registration when its indicator is a lead/signup event. This
// is what makes complete_registration-optimized campaigns (e.g. Tadam) show their
// signups, since their `lead` field is 0.
const REGISTRATION_RESULT = /lead|registration|subscribe|sign[_-]?up/i;

interface ResultsField {
  value?: Array<{ indicator?: string; values?: Array<{ value?: number | string }> }>;
}

/** Sum the campaign's optimization `results` whose indicator is a lead/registration event. */
export function registrationsFromResults(results: unknown): number {
  const entries = (results as ResultsField | undefined)?.value;
  if (!Array.isArray(entries)) return 0;
  let total = 0;
  for (const e of entries) {
    if (e?.indicator && !REGISTRATION_RESULT.test(e.indicator)) continue;
    for (const v of e?.values ?? []) total += parseNum(v?.value);
  }
  return total;
}

/** Unwrap the tool payload (ad_entities may be a JSON string or a real array). */
export function parseEntitiesPayload(raw: unknown): RawRow[] {
  const obj = typeof raw === "string" ? JSON.parse(raw) : (raw as { ad_entities?: unknown });
  const ents = obj?.ad_entities;
  if (Array.isArray(ents)) return ents as RawRow[];
  if (typeof ents === "string") return JSON.parse(ents) as RawRow[];
  return [];
}

function dateForIndex(sinceISO: string, index: number): string {
  const d = new Date(sinceISO + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + index);
  return d.toISOString().slice(0, 10);
}

/**
 * Convert an ad-level ads_get_ad_entities payload (level="ad") to AdInsight[]
 * for the Winning Ads view. Ranking fields and creative thumbnails are not
 * exposed by the MCP, so they default to "—" / "".
 */
export function adaptAdInsights(raw: unknown): AdInsight[] {
  const rows = parseEntitiesPayload(raw);
  return rows.map((row) => {
    const r = row as Record<string, unknown>;
    const spend = parseNum(r["amount_spent"]);
    const roas = parseNum(r["purchase_roas"]);
    const impressions = parseNum(r["impressions"]);
    // Use link clicks (same as the daily sync view) and derive CTR/CPC from them,
    // so Winning Ads and the daily table agree on click semantics.
    const clicks = parseNum(r["actions:link_click"] ?? r["clicks"]);
    const campaignId = String(r["campaign_id"] ?? "");
    return {
      adId: String(r["id"] ?? ""),
      adName: String(r["name"] ?? ""),
      campaignId,
      // MCP doesn't return a campaign name → fall back to the id so filter labels are never blank.
      campaignName: String(r["campaign_name"] ?? campaignId),
      spend,
      impressions,
      reach: parseNum(r["reach"]),
      clicks,
      ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
      cpc: clicks > 0 ? Math.round((spend / clicks) * 100) / 100 : 0,
      cpm: parseNum(r["cpm"]),
      leads: parseNum(r["lead"]) || registrationsFromResults(r["results"]),
      purchases: parseNum(r["actions:omni_purchase"]),
      revenue: roas > 0 ? Math.round(spend * roas * 100) / 100 : 0,
      costPerResult: parseNum(r["cost_per_result"]),
      quality: "—",
      engagement: "—",
      conversion: "—",
      thumbnailUrl: "",
    };
  });
}

/**
 * Aggregate campaign-level daily rows (level="campaign", time_increment="1") into
 * one DayData per calendar day.
 *
 * Why not account level: the MCP's account-level daily rows return `results:
 * {indicator:"mixed"}` and `lead`/`omni_purchase`/`purchase_roas` as "Not
 * available" — the account mixes result types, so no per-event counts survive.
 * Campaign-level daily rows each carry a single result type, so summing them per
 * day is the only granularity where registrations/purchases materialize.
 */
export function aggregateDailyInsights(raw: unknown, _sinceISO?: string): DayData[] {
  const rows = parseEntitiesPayload(raw);
  const byDate = new Map<string, DayData>();
  rows.forEach((row) => {
    // Drop zero-delivery aggregate rows that carry no real date_start — inventing
    // a sequential date for them would spawn phantom empty days in the table.
    const date = parseMetaDate(row.date_start, "");
    if (!date) return;
    const adSpend = parseNum(row.amount_spent);
    const roas = parseNum(row.purchase_roas);
    const day =
      byDate.get(date) ??
      {
        date,
        adSpend: 0,
        impressions: 0,
        uniqueClicks: 0,
        landingPageViews: 0, // MCP exposes no LPV field; UI hides this column for the MCP source
        registrations: 0,
        purchases: 0,
        revenue: 0,
        adName: "",
        notes: "",
      };
    day.adSpend = Math.round((day.adSpend + adSpend) * 100) / 100;
    day.impressions += parseNum(row.impressions);
    day.uniqueClicks += parseNum(row["actions:link_click"] ?? row.clicks);
    day.registrations += parseNum(row.lead) || registrationsFromResults(row.results);
    day.purchases += parseNum(row["actions:omni_purchase"]);
    day.revenue = Math.round((day.revenue + (roas > 0 ? adSpend * roas : 0)) * 100) / 100;
    byDate.set(date, day);
  });
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Convert an account-level Meta-MCP ads_get_ad_entities payload (1 row/day) to DayData[]. */
export function adaptInsights(raw: unknown, sinceISO: string): DayData[] {
  const rows = parseEntitiesPayload(raw);
  return rows.map((row, i) => {
    const adSpend = parseNum(row.amount_spent);
    const roas = parseNum(row.purchase_roas);
    return {
      date: parseMetaDate(row.date_start, dateForIndex(sinceISO, i)),
      adSpend,
      impressions: parseNum(row.impressions),
      uniqueClicks: parseNum(row["actions:link_click"] ?? row.clicks),
      landingPageViews: 0, // MCP exposes no LPV field; UI hides this column for the MCP source
      registrations: parseNum(row.lead) || registrationsFromResults(row.results),
      purchases: parseNum(row["actions:omni_purchase"]),
      revenue: roas > 0 ? Math.round(adSpend * roas * 100) / 100 : 0,
      adName: "",
      notes: "",
    };
  });
}
