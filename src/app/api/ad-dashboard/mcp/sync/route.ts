import { NextRequest, NextResponse } from "next/server";
import { makeProvider, getConnectedClient, callTool } from "@/app/ad-dashboard/lib/meta-mcp/client";
import { aggregateDailyInsights } from "@/app/ad-dashboard/lib/meta-mcp/adapter";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const accountId = body.accountId as string | undefined;
  let since = body.since as string | undefined;
  let until = body.until as string | undefined;
  const { month, year } = body as { month?: number; year?: number };

  if (!since && month && year) {
    const lastDay = new Date(year, month, 0).getDate();
    since = `${year}-${String(month).padStart(2, "0")}-01`;
    until = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  }
  if (!accountId || !since || !until) {
    return NextResponse.json({ error: "Missing accountId or date range" }, { status: 400 });
  }

  try {
    const client = await getConnectedClient(makeProvider(req.nextUrl.origin));
    // Campaign level (not account) + daily increment: account-level daily rows
    // return "mixed"/"Not available" for results & conversions, so we pull each
    // campaign's daily rows and aggregate them per day in the adapter.
    const raw = await callTool(client, "ads_get_ad_entities", {
      ad_account_id: accountId.replace(/^act_/, ""),
      level: "campaign",
      fields: [
        "amount_spent",
        "impressions",
        "actions:link_click",
        "lead",
        "results",
        "actions:omni_purchase",
        "purchase_roas",
      ],
      time_range: JSON.stringify({ since, until }),
      time_increment: "1",
      limit: 500,
    });
    const days = aggregateDailyInsights(raw, since);
    return NextResponse.json({
      synced: true,
      days: days.length,
      lastSynced: new Date().toISOString(),
      data: days,
    });
  } catch (e) {
    console.error("MCP sync error:", e);
    const msg = e instanceof Error ? e.message : "Failed to sync via Meta MCP";
    const status = /unauthor/i.test(msg) ? 401 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
