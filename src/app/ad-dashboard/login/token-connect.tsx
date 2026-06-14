"use client";

import { useState } from "react";

/**
 * Lets a user connect with their OWN Meta access token (System User token or a
 * Graph API Explorer token) instead of the OAuth flow. This is the only way to
 * get Instagram analytics, since the Meta MCP does not expose Instagram data.
 * The token is sent to /api/ad-dashboard/auth/direct-token and stored only in
 * the user's own session cookie — never shared.
 */
export function TokenConnect() {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    const trimmed = token.trim();
    if (!trimmed) {
      setError("הדבק טוקן");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ad-dashboard/auth/direct-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail || data.error || "הטוקן לא תקין");
        return;
      }
      window.location.href = "/ad-dashboard?source=facebook";
    } catch {
      setError("שגיאת רשת. נסה שוב.");
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 px-6 py-3.5 text-base font-semibold text-gray-700 transition-all hover:bg-gray-50"
      >
        🔑 התחבר עם טוקן משלך (כולל אינסטגרם)
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-gray-300 p-4">
      <label className="mb-1 block text-sm font-semibold text-gray-700">
        טוקן Meta שלך
      </label>
      <textarea
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="EAAxxxxx..."
        dir="ltr"
        rows={3}
        className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-xs text-gray-800 focus:border-blue-400 focus:outline-none"
      />
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      <button
        onClick={connect}
        disabled={loading}
        className="mt-3 w-full rounded-xl bg-gray-900 px-6 py-3 text-sm font-semibold text-white transition-all hover:bg-gray-800 disabled:opacity-50"
      >
        {loading ? "מתחבר..." : "התחבר עם הטוקן"}
      </button>
      <div className="mt-3 border-t border-gray-100 pt-3 text-[11px] leading-relaxed text-gray-500">
        <p className="mb-1 font-semibold text-gray-600">איך משיגים טוקן?</p>
        <p>
          ב-
        <a
          href="https://developers.facebook.com/tools/explorer/"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-blue-600 hover:underline"
        >
          {" "}Graph API Explorer
        </a>{" "}
          של Meta: בחר את האפליקציה שלך, הוסף את ההרשאות{" "}
          <span dir="ltr" className="font-mono">
            ads_read, pages_show_list, pages_read_engagement, instagram_basic,
            instagram_manage_insights
          </span>
          , לחץ Generate Access Token והדבק כאן. לטוקן קבוע: צור System User token
          ב-Business Settings.
        </p>
      </div>
    </div>
  );
}
