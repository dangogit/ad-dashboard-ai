import type { Metadata } from "next";
import { TokenConnect } from "./token-connect";
import { AppConnect } from "./app-connect";

export const metadata: Metadata = {
  title: "התחבר | אצבע על הדופק",
  description: "חבר את חשבון Meta שלך כדי לעקוב אחרי ביצועי המודעות",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mcp_error?: string }>;
}) {
  return <LoginContent searchParamsPromise={searchParams} />;
}

async function LoginContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ error?: string; mcp_error?: string }>;
}) {
  const { error, mcp_error } = await searchParamsPromise;

  const errorMessages: Record<string, string> = {
    denied: "ביטלת את ההרשאה. נסה שוב.",
    missing_params: "חסרים פרמטרים. נסה שוב.",
    invalid_state: "שגיאת אבטחה. נסה שוב.",
    auth_failed: "ההתחברות נכשלה. נסה שוב.",
  };

  const mcpErrorMessages: Record<string, string> = {
    connect: "החיבור ל-Meta MCP נכשל. נסה שוב.",
    nocode: "ההרשאה בוטלה או לא הושלמה. נסה שוב.",
    exchange: "החלפת הקוד לטוקן נכשלה. נסה שוב.",
  };

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-gray-50"
      dir="rtl"
    >
      <div className="mx-4 w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm md:p-10">
        {/* Header */}
        <div className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-gray-400">
          Meta Ads Dashboard
        </div>
        <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-gray-900 md:text-4xl">
          אצבע על הדופק
        </h1>
        <p className="mb-8 text-sm leading-relaxed text-gray-500">
          חבר את חשבון Meta שלך כדי לראות את ביצועי המודעות, משפך ההמרות
          והאבחון האוטומטי.
        </p>

        {/* Error message */}
        {error && errorMessages[error] && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
            {errorMessages[error]}
          </div>
        )}
        {mcp_error && mcpErrorMessages[mcp_error] && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
            {mcpErrorMessages[mcp_error]}
          </div>
        )}

        {/* Primary: Access Token — full Graph API, most capable (recommended) */}
        <TokenConnect variant="primary" />
        <p className="mt-2 text-center text-xs text-gray-400">
          מומלץ · גישה מלאה לכל הנתונים כולל אינסטגרם
        </p>

        {/* Secondary: Meta MCP — fastest, app-free & token-free (limited data) */}
        <a
          href="/api/ad-dashboard/mcp/connect"
          className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-gray-300 px-6 py-3.5 text-base font-semibold text-gray-700 transition-all hover:bg-gray-50"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
          </svg>
          התחבר דרך Meta MCP
        </a>
        <p className="mt-2 text-center text-xs text-gray-400">
          הכי מהיר (מוגבל בנתונים)
        </p>

        {/* Advanced: full Facebook app OAuth */}
        <div className="mt-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-gray-200" />
          <span className="text-xs text-gray-400">מתקדם</span>
          <div className="h-px flex-1 bg-gray-200" />
        </div>
        <AppConnect />

        <p className="mt-6 text-center text-xs text-gray-400">
          כל המסלולים דורשים הרשאת{" "}
          <span className="font-medium text-gray-600">ads_read</span> לקריאת
          נתוני המודעות שלך.
        </p>

        {/* Features list */}
        <div className="mt-8 border-t border-gray-200 pt-6">
          <h3 className="mb-3 text-sm font-semibold text-gray-600">
            מה תקבל?
          </h3>
          <ul className="space-y-2.5 text-sm text-gray-500">
            <li className="flex items-center gap-2">
              <span className="text-emerald-600">✓</span>
              סנכרון אוטומטי של נתוני Meta Ads
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-600">✓</span>
              12 מדדי ביצוע מחושבים אוטומטית
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-600">✓</span>
              משפך המרות מלא עם אבחון
            </li>
            <li className="flex items-center gap-2">
              <span className="text-emerald-600">✓</span>
              תמיכה במספר חשבונות פרסום
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
