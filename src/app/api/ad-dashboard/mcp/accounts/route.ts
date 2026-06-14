import { NextRequest, NextResponse } from "next/server";
import { makeProvider, getConnectedClient, callTool } from "@/app/ad-dashboard/lib/meta-mcp/client";

interface McpAccount {
  ad_account_id: string | number;
  ad_account_name?: string;
  business_name?: string;
  is_ads_mcp_enabled?: boolean;
  is_queryable?: boolean;
}

export async function GET(req: NextRequest) {
  try {
    const client = await getConnectedClient(makeProvider(req.nextUrl.origin));
    const data = (await callTool(client, "ads_get_ad_accounts", {})) as {
      ad_accounts?: McpAccount[];
    };
    const accounts = (data.ad_accounts ?? [])
      .filter((a) => a.is_ads_mcp_enabled && a.is_queryable)
      .map((a, i) => ({
        id: String(a.ad_account_id),
        metaAccountId: String(a.ad_account_id),
        name: a.ad_account_name || a.business_name || String(a.ad_account_id),
        sortOrder: i,
      }));
    return NextResponse.json({ accounts });
  } catch (e) {
    console.error("MCP accounts error:", e);
    return NextResponse.json({ error: "Not connected to Meta MCP" }, { status: 401 });
  }
}
