import type { DayData } from "../types";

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
  "actions:omni_purchase"?: string;
  purchase_roas?: string;
  date_start?: string;
  [k: string]: unknown;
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

/** Convert a Meta-MCP ads_get_ad_entities payload to DayData[]. */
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
      registrations: parseNum(row.lead),
      purchases: parseNum(row["actions:omni_purchase"]),
      revenue: roas > 0 ? Math.round(adSpend * roas * 100) / 100 : 0,
      adName: "",
      notes: "",
    };
  });
}
