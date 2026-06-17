"use client";

import { useState } from "react";

/**
 * Access-token connect: paste a Meta access token (ads_read) and POST it to
 * /api/ad-dashboard/auth/token, which validates it and opens a session. No
 * Facebook app or OAuth round-trip needed — handy for anyone who already has a
 * token. The token is sent once and stored only in the local session.
 */
export function TokenConnect({
  variant = "secondary",
}: {
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ad-dashboard/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "ההתחברות נכשלה. בדוק את הטוקן.");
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
    const cls =
      variant === "primary"
        ? "flex w-full items-center justify-center gap-3 rounded-xl bg-blue-600 px-6 py-3.5 text-base font-semibold text-white shadow-sm transition-all hover:bg-blue-500 hover:shadow-md"
        : "mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 px-6 py-3.5 text-base font-semibold text-gray-700 transition-all hover:bg-gray-50";
    return (
      <button type="button" onClick={() => setOpen(true)} className={cls}>
        התחבר עם Access Token
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-gray-300 p-4">
      <label className="mb-2 block text-sm font-medium text-gray-600">
        Meta Access Token
      </label>
      <input
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="EAA..."
        autoFocus
        dir="ltr"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
      />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={loading || !token.trim()}
          className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-blue-500 disabled:opacity-50"
        >
          {loading ? "מתחבר..." : "התחבר"}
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
        טוקן עם הרשאת ads_read. נשמר רק בסשן המקומי שלך.
      </p>
    </form>
  );
}
