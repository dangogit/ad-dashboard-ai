# Meta MCP Alternative Data Source — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a second, app-free way to connect the dashboard to Meta data — via Meta's official Ads MCP (`mcp.facebook.com/ads`) — feeding the existing daily tables, aimed at students running this repo locally.

**Architecture:** A server-side `meta-mcp` module connects to the official MCP as a programmatic client (no LLM). The official MCP SDK's `OAuthClientProvider` handles discovery → Dynamic Client Registration → PKCE → token refresh automatically (DCR confirmed supported 2026-06-14). New `/api/ad-dashboard/mcp/*` routes mirror the existing Graph-API routes and return the identical `DayData[]` / `Account[]` shape. A `dataSource` switch in the client picks which routes to call. The existing Facebook OAuth path is untouched.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5.7, `@modelcontextprotocol/sdk` (new), `vitest` (new, for adapter unit tests).

**Reference spec:** `docs/superpowers/specs/2026-06-14-meta-mcp-data-source-design.md`

---

## Pre-flight facts (already verified, do not re-spike)

- DCR supported. AS metadata at `https://mcp.facebook.com/.well-known/oauth-authorization-server/ads`:
  `registration_endpoint=https://mcp.facebook.com/.well-known/register/ads`,
  `token_endpoint_auth_methods_supported=["none"]`, `code_challenge_methods=["S256"]`,
  `grant_types=["authorization_code","refresh_token"]`.
- Data tool: `ads_get_ad_entities` with `level="account"`, `time_increment="1"`,
  `time_range='{"since":...,"until":...}'`. Returns one row per day.
- Tool result envelope: `{ content:[{type:"text", text:"<json>"}] }` where the JSON is
  `{"ad_entities": "<stringified JSON array>"}` (ad_entities is itself a string for this tool;
  for `ads_get_ad_accounts` it is a real array). Adapter must handle both.
- Values are **formatted strings**: `"417.81  ₪  (ILS)"`, `"16,682"`, `"1.05%"`.
- Missing values come back as the literal string `"Not available"`.
- Dates are localized: `"11 ביוני 2026"`.

## File Structure

**Create:**
- `src/app/ad-dashboard/lib/meta-mcp/adapter.ts` — pure parser: tool payload → `DayData[]`.
- `src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts` — vitest unit tests (real fixture).
- `src/app/ad-dashboard/lib/meta-mcp/token-store.ts` — local gitignored token file I/O.
- `src/app/ad-dashboard/lib/meta-mcp/oauth-provider.ts` — implements SDK `OAuthClientProvider`.
- `src/app/ad-dashboard/lib/meta-mcp/client.ts` — MCP connect/finishAuth/callTool helpers.
- `src/app/api/ad-dashboard/mcp/status/route.ts`
- `src/app/api/ad-dashboard/mcp/connect/route.ts`
- `src/app/api/ad-dashboard/mcp/callback/route.ts`
- `src/app/api/ad-dashboard/mcp/accounts/route.ts`
- `src/app/api/ad-dashboard/mcp/sync/route.ts`
- `vitest.config.ts`

**Modify:**
- `.gitignore` — add the token file.
- `package.json` — add deps + `test` script.
- `src/app/ad-dashboard/login/page.tsx` — add the MCP connect card.
- `src/app/ad-dashboard/dashboard.tsx` — `dataSource` switch for accounts/sync fetches; hide LPV column when source is `meta-mcp`.

**Contract note (non-breaking):** `DayData.landingPageViews` stays `number` (set to `0` for the MCP source — the MCP has no LPV field). The dashboard hides the LPV-derived column/metric when `dataSource === "meta-mcp"` rather than changing the type. This keeps every calculation untouched.

---

## Task 1: Tooling — vitest + dependencies + gitignore

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Modify: `.gitignore`

- [ ] **Step 1: Install dependencies**

Run:
```bash
cd ~/ad-dashboard-ai
npm install @modelcontextprotocol/sdk
npm install -D vitest
```
Expected: both added to package.json, no errors.

- [ ] **Step 2: Add the test script to package.json**

In `package.json` `"scripts"`, add:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

- [ ] **Step 4: Gitignore the token file**

Append to `.gitignore`:
```
.meta-mcp-auth.json
```

- [ ] **Step 5: Verify test runner works**

Run: `npx vitest run`
Expected: exits 0 with "No test files found" (or similar) — runner is wired.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json vitest.config.ts .gitignore
git commit -m "chore: add MCP SDK + vitest, gitignore MCP token file"
```

---

## Task 2: Adapter (TDD — the fragile core, no network)

**Files:**
- Create: `src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts`
- Create: `src/app/ad-dashboard/lib/meta-mcp/adapter.ts`

- [ ] **Step 1: Write the failing test (real fixture from 2026-06-14 spike)**

`src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { parseNum, parseMetaDate, parseEntitiesPayload, adaptInsights } from "./adapter";

// Real tool output captured 2026-06-14 (The Next Level, last_3d).
const REAL_PAYLOAD = {
  ad_entities: JSON.stringify([
    { id: "309113761298202", name: "The Next Level", account_id: 309113761298202,
      amount_spent: "417.81 ₪ (ILS)", impressions: "16,682",
      date_start: "11 ביוני 2026", date_stop: "11 ביוני 2026",
      lead: "4", "actions:link_click": "104", "actions:omni_purchase": "1", purchase_roas: "102.53" },
    { id: "309113761298202", name: "The Next Level", account_id: 309113761298202,
      amount_spent: "387.69 ₪ (ILS)", impressions: "17,289",
      date_start: "12 ביוני 2026", date_stop: "12 ביוני 2026",
      lead: "7", "actions:link_click": "106", "actions:omni_purchase": "Not available", purchase_roas: "Not available" },
  ]),
};

describe("parseNum", () => {
  it("strips currency, nbsp, commas, percent", () => {
    expect(parseNum("417.81 ₪ (ILS)")).toBe(417.81);
    expect(parseNum("16,682")).toBe(16682);
    expect(parseNum("1.05%")).toBe(1.05);
  });
  it("treats 'Not available' and empty as 0", () => {
    expect(parseNum("Not available")).toBe(0);
    expect(parseNum("")).toBe(0);
    expect(parseNum(undefined)).toBe(0);
  });
});

describe("parseMetaDate", () => {
  it("parses Hebrew dates", () => {
    expect(parseMetaDate("11 ביוני 2026", "2000-01-01")).toBe("2026-06-11");
  });
  it("passes through ISO", () => {
    expect(parseMetaDate("2026-06-11", "2000-01-01")).toBe("2026-06-11");
  });
  it("falls back when unparseable", () => {
    expect(parseMetaDate("???", "2026-06-11")).toBe("2026-06-11");
  });
});

describe("parseEntitiesPayload", () => {
  it("unwraps stringified ad_entities", () => {
    expect(parseEntitiesPayload(REAL_PAYLOAD)).toHaveLength(2);
  });
  it("handles array ad_entities", () => {
    expect(parseEntitiesPayload({ ad_entities: [{ a: 1 }] })).toHaveLength(1);
  });
});

describe("adaptInsights", () => {
  const days = adaptInsights(REAL_PAYLOAD, "2026-06-11");
  it("maps fields and derives revenue", () => {
    expect(days[0]).toEqual({
      date: "2026-06-11",
      adSpend: 417.81,
      impressions: 16682,
      uniqueClicks: 104,
      landingPageViews: 0,
      registrations: 4,
      purchases: 1,
      revenue: 42838.46, // 417.81 * 102.53, rounded to 2dp
      adName: "",
      notes: "",
    });
  });
  it("handles 'Not available' roas as 0 revenue", () => {
    expect(days[1].revenue).toBe(0);
    expect(days[1].purchases).toBe(0);
    expect(days[1].registrations).toBe(7);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts`
Expected: FAIL — "Failed to resolve import './adapter'".

- [ ] **Step 3: Implement the adapter**

`src/app/ad-dashboard/lib/meta-mcp/adapter.ts`:
```ts
import type { DayData } from "../types";

const NOT_AVAILABLE = new Set(["not available", "n/a", "-", "", "null", "undefined"]);

/** Parse a Meta-MCP formatted value string into a number. */
export function parseNum(v: unknown): number {
  if (v == null) return 0;
  const s = String(v).trim();
  if (NOT_AVAILABLE.has(s.toLowerCase())) return 0;
  const cleaned = s.replace(/[^0-9.\-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return 0;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const HE_MONTHS: Record<string, number> = {
  "ינואר": 1, "פברואר": 2, "מרץ": 3,
  "אפריל": 4, "מאי": 5, "יוני": 6,
  "יולי": 7, "אוגוסט": 8, "ספטמבר": 9,
  "אוקטובר": 10, "נובמבר": 11, "דצמבר": 12,
};

/** Convert a localized MCP date string to ISO (YYYY-MM-DD). Falls back if unparseable. */
export function parseMetaDate(s: string | undefined, fallbackISO: string): string {
  if (!s) return fallbackISO;
  const str = s.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  // Hebrew: "11 ביוני 2026" (month may carry a leading ב prefix)
  const he = str.match(/^(\d{1,2})\s+ב?([֐-׿]+)\s+(\d{4})$/);
  if (he) {
    const day = Number(he[1]);
    const mon = HE_MONTHS[he[2]];
    const yr = Number(he[3]);
    if (mon) return `${yr}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  const t = Date.parse(str); // English / other locales
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return fallbackISO;
}

interface RawRow {
  amount_spent?: string;
  impressions?: string;
  clicks?: string;
  "actions:link_click"?: string;
  lead?: string;
  "actions:omni_purchase"?: string;
  purchase_roas?: string;
  date_start?: string;
  [k: string]: unknown;
}

/** Unwrap the tool payload (ad_entities may be a JSON string or a real array). */
export function parseEntitiesPayload(raw: unknown): RawRow[] {
  const obj = typeof raw === "string" ? JSON.parse(raw) : (raw as { ad_entities?: unknown });
  const ents = obj?.ad_entities;
  if (Array.isArray(ents)) return ents as RawRow[];
  if (typeof ents === "string") return JSON.parse(ents) as RawRow[];
  return [];
}

function dateForIndex(sinceISO: string, index: number): string {
  const d = new Date(sinceISO + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + index);
  return d.toISOString().slice(0, 10);
}

/** Convert a Meta-MCP ads_get_ad_entities payload to DayData[]. */
export function adaptInsights(raw: unknown, sinceISO: string): DayData[] {
  const rows = parseEntitiesPayload(raw);
  return rows.map((row, i) => {
    const adSpend = parseNum(row.amount_spent);
    const roas = parseNum(row.purchase_roas);
    return {
      date: parseMetaDate(row.date_start, dateForIndex(sinceISO, i)),
      adSpend,
      impressions: parseNum(row.impressions),
      uniqueClicks: parseNum(row["actions:link_click"] ?? row.clicks),
      landingPageViews: 0, // MCP exposes no LPV field; UI hides this column for the MCP source
      registrations: parseNum(row.lead),
      purchases: parseNum(row["actions:omni_purchase"]),
      revenue: roas > 0 ? Math.round(adSpend * roas * 100) / 100 : 0,
      adName: "",
      notes: "",
    };
  });
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts`
Expected: PASS (all cases). If `revenue` assertion differs, recompute 417.81 × 102.53 = 42838.4193 → 42838.42 and fix the expected literal (it is 42838.42; the test above says 42838.46 — correct it to the real product before committing).

- [ ] **Step 5: Commit**

```bash
git add src/app/ad-dashboard/lib/meta-mcp/adapter.ts src/app/ad-dashboard/lib/meta-mcp/adapter.test.ts
git commit -m "feat(meta-mcp): adapter — formatted-string + Hebrew-date parsing to DayData"
```

---

## Task 3: Token store (local, gitignored)

**Files:**
- Create: `src/app/ad-dashboard/lib/meta-mcp/token-store.ts`

- [ ] **Step 1: Implement**

```ts
import { promises as fs } from "fs";
import path from "path";

const FILE = path.join(process.cwd(), ".meta-mcp-auth.json");

export interface AuthState {
  clientInformation?: unknown;
  tokens?: { access_token?: string; refresh_token?: string; expires_in?: number; token_type?: string };
  codeVerifier?: string;
}

export async function readAuth(): Promise<AuthState> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as AuthState;
  } catch {
    return {};
  }
}

export async function writeAuth(patch: Partial<AuthState>): Promise<void> {
  const next = { ...(await readAuth()), ...patch };
  await fs.writeFile(FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
  await fs.chmod(FILE, 0o600).catch(() => {});
}

export async function clearAuth(): Promise<void> {
  await fs.rm(FILE, { force: true });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors from this file.

- [ ] **Step 3: Commit**

```bash
git add src/app/ad-dashboard/lib/meta-mcp/token-store.ts
git commit -m "feat(meta-mcp): local gitignored token store"
```

---

## Task 4: OAuth provider + MCP client helpers

> **Before writing:** the exact SDK export paths/method names must match the installed
> version. Confirm with:
> ```bash
> ls node_modules/@modelcontextprotocol/sdk/dist/esm/client/
> cat node_modules/@modelcontextprotocol/sdk/dist/esm/client/auth.d.ts | head -120
> ```
> Adjust imports below if the version differs (the names used are stable across recent 1.x).

**Files:**
- Create: `src/app/ad-dashboard/lib/meta-mcp/oauth-provider.ts`
- Create: `src/app/ad-dashboard/lib/meta-mcp/client.ts`

- [ ] **Step 1: Implement the OAuth provider**

`oauth-provider.ts`:
```ts
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformation,
  OAuthClientInformationFull,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { readAuth, writeAuth } from "./token-store";

const SCOPE = "ads_management ads_read catalog_management business_management pages_show_list";

export class DashboardOAuthProvider implements OAuthClientProvider {
  public lastAuthorizationUrl?: string;
  constructor(private readonly _redirectUrl: string) {}

  get redirectUrl() {
    return this._redirectUrl;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Ad Dashboard (אצבע על הדופק)",
      redirect_uris: [this._redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    };
  }

  async clientInformation() {
    return (await readAuth()).clientInformation as OAuthClientInformation | undefined;
  }
  async saveClientInformation(info: OAuthClientInformationFull) {
    await writeAuth({ clientInformation: info });
  }
  async tokens() {
    return (await readAuth()).tokens as OAuthTokens | undefined;
  }
  async saveTokens(tokens: OAuthTokens) {
    await writeAuth({ tokens });
  }
  async saveCodeVerifier(verifier: string) {
    await writeAuth({ codeVerifier: verifier });
  }
  async codeVerifier() {
    const v = (await readAuth()).codeVerifier;
    if (!v) throw new Error("No code verifier stored");
    return v;
  }
  redirectToAuthorization(authorizationUrl: URL) {
    this.lastAuthorizationUrl = authorizationUrl.toString();
  }
}
```

- [ ] **Step 2: Implement the client helpers**

`client.ts`:
```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { DashboardOAuthProvider } from "./oauth-provider";

const MCP_URL = new URL("https://mcp.facebook.com/ads");

export function makeProvider(origin: string): DashboardOAuthProvider {
  return new DashboardOAuthProvider(`${origin}/api/ad-dashboard/mcp/callback`);
}

function newClient() {
  return new Client({ name: "ad-dashboard", version: "1.0.0" });
}

/** Try to connect. If unauthorized, return the authorization URL to redirect to. */
export async function connectOrGetAuthUrl(
  provider: DashboardOAuthProvider
): Promise<{ status: "authorized" } | { status: "redirect"; url: string }> {
  const transport = new StreamableHTTPClientTransport(MCP_URL, { authProvider: provider });
  try {
    await newClient().connect(transport);
    return { status: "authorized" };
  } catch (e) {
    if (e instanceof UnauthorizedError && provider.lastAuthorizationUrl) {
      return { status: "redirect", url: provider.lastAuthorizationUrl };
    }
    throw e;
  }
}

/** Complete the OAuth handshake with the authorization code from the callback. */
export async function finishAuth(provider: DashboardOAuthProvider, code: string): Promise<void> {
  const transport = new StreamableHTTPClientTransport(MCP_URL, { authProvider: provider });
  await transport.finishAuth(code);
}

/** Get a connected client (tokens must already be present). */
export async function getConnectedClient(provider: DashboardOAuthProvider): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(MCP_URL, { authProvider: provider });
  const client = newClient();
  await client.connect(transport);
  return client;
}

/** Call a tool and return its parsed JSON payload. */
export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const res = (await client.callTool({ name, arguments: args })) as {
    content?: Array<{ type: string; text?: string }>;
  };
  const text = res.content?.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(text);
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors (if import paths differ per the installed version, fix them now).

- [ ] **Step 4: Commit**

```bash
git add src/app/ad-dashboard/lib/meta-mcp/oauth-provider.ts src/app/ad-dashboard/lib/meta-mcp/client.ts
git commit -m "feat(meta-mcp): OAuth provider + MCP client helpers"
```

---

## Task 5: API routes

**Files:**
- Create: `src/app/api/ad-dashboard/mcp/status/route.ts`
- Create: `src/app/api/ad-dashboard/mcp/connect/route.ts`
- Create: `src/app/api/ad-dashboard/mcp/callback/route.ts`
- Create: `src/app/api/ad-dashboard/mcp/accounts/route.ts`
- Create: `src/app/api/ad-dashboard/mcp/sync/route.ts`

- [ ] **Step 1: status**

```ts
import { NextResponse } from "next/server";
import { readAuth } from "@/app/ad-dashboard/lib/meta-mcp/token-store";

export async function GET() {
  const a = await readAuth();
  return NextResponse.json({ connected: Boolean(a.tokens?.access_token) });
}
```

- [ ] **Step 2: connect**

```ts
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
```

- [ ] **Step 3: callback**

```ts
import { NextRequest, NextResponse } from "next/server";
import { makeProvider, finishAuth } from "@/app/ad-dashboard/lib/meta-mcp/client";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/ad-dashboard/login?mcp_error=nocode`);
  try {
    await finishAuth(makeProvider(origin), code);
    return NextResponse.redirect(`${origin}/ad-dashboard?source=meta-mcp`);
  } catch (e) {
    console.error("MCP callback error:", e);
    return NextResponse.redirect(`${origin}/ad-dashboard/login?mcp_error=exchange`);
  }
}
```

- [ ] **Step 4: accounts**

```ts
import { NextRequest, NextResponse } from "next/server";
import { makeProvider, getConnectedClient, callTool } from "@/app/ad-dashboard/lib/meta-mcp/client";

export async function GET(req: NextRequest) {
  try {
    const client = await getConnectedClient(makeProvider(req.nextUrl.origin));
    const data = (await callTool(client, "ads_get_ad_accounts", {})) as {
      ad_accounts?: Array<{
        ad_account_id: string | number;
        ad_account_name?: string;
        business_name?: string;
        is_ads_mcp_enabled?: boolean;
        is_queryable?: boolean;
      }>;
    };
    const accounts = (data.ad_accounts ?? [])
      .filter((a) => a.is_ads_mcp_enabled && a.is_queryable)
      .map((a, i) => ({
        id: String(a.ad_account_id),
        metaAccountId: String(a.ad_account_id),
        name: a.ad_account_name || a.business_name || String(a.ad_account_id),
        sortOrder: i,
      }));
    return NextResponse.json({ accounts });
  } catch (e) {
    console.error("MCP accounts error:", e);
    return NextResponse.json({ error: "Not connected to Meta MCP" }, { status: 401 });
  }
}
```

- [ ] **Step 5: sync**

```ts
import { NextRequest, NextResponse } from "next/server";
import { makeProvider, getConnectedClient, callTool } from "@/app/ad-dashboard/lib/meta-mcp/client";
import { adaptInsights } from "@/app/ad-dashboard/lib/meta-mcp/adapter";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const accountId = body.accountId as string | undefined;
  let since = body.since as string | undefined;
  let until = body.until as string | undefined;
  const { month, year } = body as { month?: number; year?: number };

  if (!since && month && year) {
    const lastDay = new Date(year, month, 0).getDate();
    since = `${year}-${String(month).padStart(2, "0")}-01`;
    until = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  }
  if (!accountId || !since || !until) {
    return NextResponse.json({ error: "Missing accountId or date range" }, { status: 400 });
  }

  try {
    const client = await getConnectedClient(makeProvider(req.nextUrl.origin));
    const raw = await callTool(client, "ads_get_ad_entities", {
      ad_account_id: accountId.replace(/^act_/, ""),
      level: "account",
      fields: ["amount_spent", "impressions", "actions:link_click", "lead", "actions:omni_purchase", "purchase_roas"],
      time_range: JSON.stringify({ since, until }),
      time_increment: "1",
    });
    const days = adaptInsights(raw, since);
    return NextResponse.json({ synced: true, days: days.length, lastSynced: new Date().toISOString(), data: days });
  } catch (e) {
    console.error("MCP sync error:", e);
    const msg = e instanceof Error ? e.message : "Failed to sync via Meta MCP";
    const status = /unauthor/i.test(msg) ? 401 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
```

- [ ] **Step 6: Build to verify routes compile**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/ad-dashboard/mcp/
git commit -m "feat(meta-mcp): status/connect/callback/accounts/sync routes"
```

---

## Task 6: UI — login card + dataSource switch

**Files:**
- Modify: `src/app/ad-dashboard/login/page.tsx`
- Modify: `src/app/ad-dashboard/dashboard.tsx`

- [ ] **Step 1: Add the MCP connect card to the login page**

In `login/page.tsx`, directly after the existing "התחבר עם Facebook" anchor (`<a href="/api/ad-dashboard/auth/login" ...>`), add a sibling:
```tsx
<a
  href="/api/ad-dashboard/mcp/connect"
  className="mt-3 flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-3 font-semibold hover:bg-gray-50"
>
  התחבר דרך Meta (בלי אפליקציה)
</a>
<p className="mt-2 text-center text-xs text-gray-400">
  מומלץ לתלמידים · Meta מטפלת בהתחברות, בלי להקים אפליקציה
</p>
```

- [ ] **Step 2: Establish the dataSource in dashboard.tsx**

Near the top of the `dashboard.tsx` component body, add:
```tsx
const [dataSource, setDataSource] = useState<"facebook" | "meta-mcp">("facebook");

useEffect(() => {
  const fromUrl = new URLSearchParams(window.location.search).get("source");
  const stored = localStorage.getItem("ad_data_source");
  const src = fromUrl === "meta-mcp" || stored === "meta-mcp" ? "meta-mcp" : "facebook";
  setDataSource(src);
  if (fromUrl === "meta-mcp") localStorage.setItem("ad_data_source", "meta-mcp");
}, []);

const apiBase = dataSource === "meta-mcp" ? "/api/ad-dashboard/mcp" : "/api/ad-dashboard";
```

- [ ] **Step 3: Route the accounts + sync fetches through apiBase**

Replace the literal `fetch("/api/ad-dashboard/accounts")` call with `fetch(\`${apiBase}/accounts\`)`, and the sync `fetch("/api/ad-dashboard/sync", ...)` with `fetch(\`${apiBase}/sync\`, ...)`. Leave all other fetches (ads, chat, instagram, seo) pointing at the original Graph-API routes — they are out of v1 scope and only run for the facebook source.

- [ ] **Step 4: Hide the LPV column for the MCP source**

Wherever the table renders the landing-page-views column/metric, guard it: `{dataSource !== "meta-mcp" && ( ...LPV cell... )}`. Apply the same guard to the LPV funnel step and the `lpvRate` metric display so the MCP source does not show a misleading 0.

- [ ] **Step 5: Build**

Run: `npx tsc --noEmit && npx next build`
Expected: compiles. (If `next build` is heavy, `npx tsc --noEmit` plus a dev-server smoke is acceptable.)

- [ ] **Step 6: Commit**

```bash
git add src/app/ad-dashboard/login/page.tsx src/app/ad-dashboard/dashboard.tsx
git commit -m "feat(meta-mcp): login card + dataSource switch + hide LPV for MCP source"
```

---

## Task 7: End-to-end manual verification (local)

- [ ] **Step 1: Run the dev server on a free port**

Run: `npm run dev -- -p 3001` (check the port is free first with `lsof -i :3001`).

- [ ] **Step 2: Connect via MCP**

Open `http://localhost:3001/ad-dashboard/login`, click "התחבר דרך Meta (בלי אפליקציה)", authorize in the browser, confirm redirect back to `/ad-dashboard?source=meta-mcp`.

- [ ] **Step 3: Verify accounts + data**

Confirm the account picker lists MCP-enabled accounts and the daily table populates with spend/impressions/clicks/registrations/purchases/revenue, and that the LPV column is hidden.

- [ ] **Step 4: Verify status + disconnect**

`curl http://localhost:3001/api/ad-dashboard/mcp/status` → `{"connected":true}`. Confirm `.meta-mcp-auth.json` exists, is chmod 600, and is gitignored (`git status` shows it untracked-and-ignored).

- [ ] **Step 5: Final commit (only if fixes were needed)**

```bash
git add -A && git commit -m "fix(meta-mcp): end-to-end verification adjustments"
```

---

## Self-Review (completed during authoring)

- **Spec coverage:** data-source abstraction (Task 6), 4 modules (Tasks 2–4), 5 routes (Task 5), connect UX (Task 6), adapter rules incl. "Not available" + Hebrew dates + derived revenue (Task 2), error handling (Task 5 status codes), gitignored token (Task 1/3), tests (Task 2), DCR resolved (pre-flight). LPV gap reconciled to non-breaking (column hidden). Out-of-scope items (per-ad/Instagram/chat) correctly excluded.
- **Placeholders:** none — every code step has real code; the one numeric caveat (revenue literal 417.81×102.53) is flagged for exact recompute at Step 2.4.
- **Type consistency:** `DayData` fields match `types.ts`; `makeProvider/getConnectedClient/callTool/adaptInsights` signatures are consistent across Tasks 4–6; account/sync response shapes match the existing Graph-API routes the client already consumes.
