import { NextRequest, NextResponse } from "next/server";
import { makeProvider, connectOrGetAuthUrl } from "@/app/ad-dashboard/lib/meta-mcp/client";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const provider = makeProvider(origin);
  try {
    const r = await connectOrGetAuthUrl(provider);
    if (r.status === "redirect") return NextResponse.redirect(r.url);
    return NextResponse.redirect(`${origin}/ad-dashboard?source=meta-mcp`);
  } catch (e) {
    console.error("MCP connect error:", e);
    return NextResponse.redirect(`${origin}/ad-dashboard/login?mcp_error=connect`);
  }
}
