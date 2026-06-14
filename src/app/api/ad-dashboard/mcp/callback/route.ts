import { NextRequest, NextResponse } from "next/server";
import { makeProvider, finishAuth } from "@/app/ad-dashboard/lib/meta-mcp/client";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const code = req.nextUrl.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(`${origin}/ad-dashboard/login?mcp_error=nocode`);
  }
  try {
    await finishAuth(makeProvider(origin), code);
    return NextResponse.redirect(`${origin}/ad-dashboard?source=meta-mcp`);
  } catch (e) {
    console.error("MCP callback error:", e);
    return NextResponse.redirect(`${origin}/ad-dashboard/login?mcp_error=exchange`);
  }
}
