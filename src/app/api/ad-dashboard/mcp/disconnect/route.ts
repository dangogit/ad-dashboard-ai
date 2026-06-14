import { NextResponse } from "next/server";
import { clearAuth } from "@/app/ad-dashboard/lib/meta-mcp/token-store";

export async function POST() {
  await clearAuth();
  return NextResponse.json({ disconnected: true });
}
