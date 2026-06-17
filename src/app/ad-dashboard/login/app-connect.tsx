"use client";

import { useEffect, useState } from "react";

/**
 * Facebook-App connect: enter your own Meta App ID + App Secret, save them to a
 * local gitignored file (/api/ad-dashboard/auth/app-config), then start the
 * standard Facebook Login OAuth flow. Without this, the OAuth route dead-ends
 * because META_APP_ID/SECRET aren't set in .env.
 */
export function AppConnect() {
  const [open, setOpen] = useState(false);
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [redirectUri, setRedirectUri] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Show the callback URL the user must register in their Meta app.
  useEffect(() => {
    setRedirectUri(`${window.location.origin}/api/ad-dashboard/auth/callback`);
  }, []);

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ad-dashboard/auth/app-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appId: appId.trim(),
          appSecret: appSecret.trim(),
          redirectUri: redirectUri.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "שמירת ההגדרות נכשלה.");
        return;
      }
      // Credentials saved → kick off the Facebook OAuth flow.
      window.location.href = "/api/ad-dashboard/auth/login";
    } catch {
      setError("שגיאת רשת. נסה שוב.");
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 text-sm font-medium text-gray-500 transition-colors hover:text-gray-700"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
          <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
        </svg>
        התחבר עם אפליקציית Facebook
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-gray-300 p-4">
      <p className="mb-3 text-sm font-medium text-gray-600">
        הגדרות אפליקציית Meta
      </p>

      <label className="mb-1 block text-xs font-medium text-gray-500">App ID</label>
      <input
        type="text"
        value={appId}
        onChange={(e) => setAppId(e.target.value)}
        placeholder="1234567890"
        dir="ltr"
        autoFocus
        className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
      />

      <label className="mb-1 block text-xs font-medium text-gray-500">
        App Secret
      </label>
      <input
        type="password"
        value={appSecret}
        onChange={(e) => setAppSecret(e.target.value)}
        placeholder="••••••••••••••••"
        dir="ltr"
        className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
      />

      <label className="mb-1 block text-xs font-medium text-gray-500">
        Redirect URI (רשום אותו באפליקציית Meta שלך)
      </label>
      <input
        type="text"
        value={redirectUri}
        onChange={(e) => setRedirectUri(e.target.value)}
        dir="ltr"
        className="mb-3 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-600 focus:border-blue-500 focus:outline-none"
      />

      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={loading || !appId.trim() || !appSecret.trim()}
          className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-blue-500 disabled:opacity-50"
        >
          {loading ? "מתחבר..." : "שמור והתחבר"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-600 transition-all hover:bg-gray-50"
        >
          ביטול
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-400">
        נשמר מקומית בלבד (dev). דורש Facebook Login + הרשאת ads_read באפליקציה.
      </p>
    </form>
  );
}
