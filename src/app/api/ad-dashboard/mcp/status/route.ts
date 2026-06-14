import { NextResponse } from "next/server";
import { readAuth } from "@/app/ad-dashboard/lib/meta-mcp/token-store";

export async function GET() {
  const a = await readAuth();
  return NextResponse.json({ connected: Boolean(a.tokens?.access_token) });
}
