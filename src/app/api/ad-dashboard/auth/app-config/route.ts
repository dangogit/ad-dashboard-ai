import { NextRequest, NextResponse } from "next/server";
import { writeAppConfig } from "@/app/ad-dashboard/lib/meta-app-config";

/**
 * POST /api/ad-dashboard/auth/app-config
 * Saves a user's Facebook App credentials to a local gitignored file so the
 * Facebook-App OAuth login works without editing .env. Local dev only — in
 * production the credentials must come from env (a shared file would be a hole).
 *
 * Body: { appId, appSecret, redirectUri? }
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      {
        error:
          "שמירת הגדרות אפליקציה מושבתת בפרודקשן. הגדר META_APP_ID ו-META_APP_SECRET ב-env.",
      },
      { status: 403 }
    );
  }

  let body: { appId?: string; appSecret?: string; redirectUri?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const appId = body.appId?.trim();
  const appSecret = body.appSecret?.trim();
  const redirectUri =
    body.redirectUri?.trim() ||
    `${req.nextUrl.origin}/api/ad-dashboard/auth/callback`;

  if (!appId || !appSecret) {
    return NextResponse.json(
      { error: "חסר App ID או App Secret." },
      { status: 400 }
    );
  }

  await writeAppConfig({ appId, appSecret, redirectUri });
  return NextResponse.json({ ok: true, redirectUri });
}
