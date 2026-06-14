import { NextRequest, NextResponse } from "next/server";
import { getMetaUser } from "@/app/ad-dashboard/lib/meta-api";
import { setSessionData } from "@/app/ad-dashboard/lib/session";

/**
 * POST /api/ad-dashboard/auth/direct-token
 * Injects a System User Token directly into the session,
 * bypassing the OAuth flow. For local dev use only.
 *
 * Body: { "accessToken": "EAA..." }
 */
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Direct token injection disabled in production" },
      { status: 403 }
    );
  }

  const { accessToken } = await request.json();
  if (!accessToken) {
    return NextResponse.json(
      { error: "accessToken is required" },
      { status: 400 }
    );
  }

  try {
    const metaUser = await getMetaUser(accessToken);

    await setSessionData({
      metaUserId: metaUser.id,
      name: metaUser.name,
      email: metaUser.email || null,
      accessToken,
      tokenExpiresAt: null, // System User Token doesn't expire
    });

    return NextResponse.json({
      ok: true,
      user: { id: metaUser.id, name: metaUser.name },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: "Token validation failed", detail: message },
      { status: 401 }
    );
  }
}

/**
 * GET /api/ad-dashboard/auth/direct-token
 * Dev convenience: injects the token from META_DIRECT_TOKEN (.env.local) into the
 * session and redirects to the full Graph dashboard — connect with one URL visit
 * instead of pasting the token. Local dev only.
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Direct token injection disabled in production" },
      { status: 403 }
    );
  }

  const origin = request.nextUrl.origin;
  const accessToken = process.env.META_DIRECT_TOKEN;
  if (!accessToken) {
    return NextResponse.redirect(`${origin}/ad-dashboard/login?direct_error=notoken`);
  }

  try {
    const metaUser = await getMetaUser(accessToken);
    await setSessionData({
      metaUserId: metaUser.id,
      name: metaUser.name,
      email: metaUser.email || null,
      accessToken,
      tokenExpiresAt: null,
    });
    return NextResponse.redirect(`${origin}/ad-dashboard?source=facebook`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.redirect(
      `${origin}/ad-dashboard/login?direct_error=${encodeURIComponent(message)}`
    );
  }
}
