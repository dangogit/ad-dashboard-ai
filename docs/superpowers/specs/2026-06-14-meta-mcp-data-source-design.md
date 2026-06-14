# Design Spec: Meta MCP as an Alternative Data Source

**Date:** 2026-06-14
**Project:** ad-dashboard-ai ("אצבע על הדופק")
**Status:** Approved design, pending implementation plan

## 1. Summary

Add a second way to connect the dashboard to Meta data, alongside the existing
Facebook OAuth path. The new path uses Meta's **official Ads MCP server**
(`https://mcp.facebook.com/ads`, launched 2026-04-29) as the data source for the
dashboard's daily tables.

The motivation is friction removal for **students who clone this public repo and
run it locally**. Today every runner must create their own Meta Developer App
(`META_APP_ID`/`META_APP_SECRET` + redirect URI + scope review). Meta's MCP
handles authentication through Meta Business OAuth with **no Developer App and no
app review**, so a student can connect their own ad accounts with a browser click.

## 2. Goals / Non-Goals

### Goals
- Additional connection option (does **not** replace Facebook OAuth).
- Feed the existing daily tables/charts from the MCP, deterministically.
- Local-first: targets students running the repo on their own machine.
- Keep the table/calculation/AI-chat layers untouched (same `DayData[]` contract).

### Non-Goals (v1)
- Per-ad "winning ads" view via MCP (needs separate creative/thumbnail tool calls).
- Instagram or SEO data via MCP.
- Giving the AI chat live tool access to the MCP (intent chosen = data source only).
- Hosted, multi-user MCP OAuth (chosen target = local).

## 3. Spike Findings (evidence, 2026-06-14)

A live verification spike was run against the authenticated official MCP.

**Works:** `ads_get_ad_entities` with `time_increment=1` returns clean daily rows
(`date_start`/`date_stop`) at account / campaign / adset / **ad** level. Verified
against the "The Next Level" account (7 real daily rows).

**Field parity vs `DayData`:**

| DayData field | MCP field | Status |
|---|---|---|
| adSpend | `amount_spent` (alias `spend`) | ✅ |
| impressions | `impressions` | ✅ |
| clicks | `clicks` / `actions:link_click` | ✅ |
| registrations | `lead` | ✅ (lead campaigns) |
| purchases | `actions:omni_purchase` | ✅ |
| revenue | derived: `amount_spent` × `purchase_roas` | ⚠️ no direct value field |
| landingPageViews | (none) | ❌ no field |

Bonus fields available but unused today: `reach`, `frequency`, `cpc`, `cpm`,
`ctr`, `results`, `result_values`, `cost_per_result`, `conversions`, video and
engagement metrics.

**Two hard caveats:**
1. **The MCP returns formatted strings, not numbers.** Observed values:
   `"602.00 ₪ (ILS)"`, `"20,385"`, `"1.05%"`, date `"7 ביוני 2026"`. The MCP is
   built for LLM consumption. A parsing/normalization layer is required.
2. **Two gaps vs current tables:** no `landing_page_views` field at all; `revenue`
   must be derived from ROAS rather than read from a direct value field.

**Mechanism fact:** There is **no official Meta CLI**. The npm package the blogs
cite (`@meta/ads-cli`) does not exist; the only match (`meta-ads-cli@0.1.0`) is an
unofficial third-party package. Therefore the connection must be a **backend MCP
client** to `mcp.facebook.com/ads` (the same OAuth flow the spike used: PKCE +
localhost loopback redirect, no Meta App).

## 4. Architecture

### 4.1 Data-source abstraction
Introduce a `dataSource` value: `"facebook" | "meta-mcp"`, chosen at connect time
and stored in localStorage/session. The dashboard's existing fetches route to the
existing Graph-API routes or the new `/mcp/*` routes based on `dataSource`. Both
return the **same** `DayData[]` / `Account[]` shape. Table, calculation, and
AI-chat layers are unchanged.

### 4.2 New modules (all server-side)

| Module | Responsibility |
|---|---|
| `lib/meta-mcp/client.ts` | MCP client wrapper using the official SDK (`@modelcontextprotocol/sdk`), Streamable HTTP transport to `mcp.facebook.com/ads`; calls `ads_get_ad_accounts`, `ads_get_ad_entities` |
| `lib/meta-mcp/oauth.ts` | Local OAuth: open browser to authorize URL, run localhost callback listener, exchange code→token with PKCE |
| `lib/meta-mcp/token-store.ts` | Persist token locally in a **gitignored** file (chmod 600); refresh handling |
| `lib/meta-mcp/adapter.ts` | Parse `ads_get_ad_entities` rows (formatted strings) → `DayData[]` |

### 4.3 New API routes (parallel to existing; existing routes untouched)
- `GET /api/ad-dashboard/mcp/status` — connection/auth state for the UI.
- `GET /api/ad-dashboard/mcp/connect` — starts OAuth, returns authorize URL.
- `GET /api/ad-dashboard/mcp/accounts` — `ads_get_ad_accounts`, filtered to
  `is_ads_mcp_enabled && is_queryable`.
- `POST /api/ad-dashboard/mcp/sync` — `ads_get_ad_entities` per account/date range
  → `DayData[]` via the adapter.

## 5. Connect Flow (UX)
- Login page: second card "התחבר דרך Meta (בלי אפליקציה)" next to "התחבר עם Facebook",
  subtitled as the recommended path for students.
- Flow: click → backend starts OAuth, returns authorize URL → browser opens →
  student authorizes → localhost callback captures code → backend exchanges and
  persists token → redirect back with `dataSource=meta-mcp`.
- Connection status indicator + "disconnect" (deletes the local token file).
- Account picker shows only `is_ads_mcp_enabled && is_queryable` accounts; accounts
  still in rollout are shown disabled with an explanation.

## 6. Adapter Rules (the fragile part)
- **Numbers:** strip all but digits/minus/decimal point → `parseFloat`.
  (`"20,385"`→20385; `"602.00 ₪ (ILS)"`→602; `"1.05%"`→1.05.)
- **Dates:** do **not** trust the localized Hebrew string. Request `time_range`
  with ISO `since`/`until` + `time_increment=1`; rows return in order, so
  reconstruct each day's date from `since + rowIndex`. Hebrew-string parsing is a
  fallback only.
- **Field mapping:** amount_spent→adSpend, impressions→impressions,
  actions:link_click→clicks, lead→registrations, actions:omni_purchase→purchases.
- **revenue:** derived = spend × purchase_roas (0 if roas absent).
- **landingPageViews:** `null` → UI renders "—" for the MCP source (not a
  misleading 0).
- **Robustness:** missing field in a row → 0 + warn; never crash the table.

## 7. Error Handling
- Token expired / not connected → `/mcp/*` returns 401 → UI prompts reconnect.
- Account not mcp-enabled → skip with message.
- MCP tool error / rate limit → retry with backoff + clear error.
- **Token file MUST be gitignored** — this repo is public and shared with
  students; a leaked token is a security incident.

## 8. Testing
- Unit tests for the adapter: string parsing, date reconstruction, field mapping,
  revenue derivation, missing fields. Pure functions; this is the fragile layer.
- Fixture: the real spike output captured 2026-06-14.
- Manual: end-to-end connect flow locally.

## 9. Open Risks & Findings (updated during implementation, 2026-06-14)

- **Dynamic Client Registration: ADVERTISED BUT REFUSED.** The metadata lists a
  `registration_endpoint`, but attempting DCR returns
  `InvalidClientMetadataError: Dynamic registration is not available for this
  client`. **Resolution:** use Meta's public MCP OAuth client_id
  (`4510005499318155`, `token_endpoint_auth_method: none`, accepts localhost
  loopback redirects) — seeded via the provider's `clientInformation()`. Still no
  Meta App, still app-free for students. (Risk: Meta could rotate this id.)
- **Instagram via MCP: IMPOSSIBLE.** The MCP access token is sandboxed —
  `graph.facebook.com` returns `(#10) This app is not authorized to access the
  Graph API. It is restricted to MCP server access only.` And the MCP tool
  catalog has no Instagram-insights tools. Therefore Instagram analytics requires
  the Facebook login (a Meta App with `instagram_basic`/`instagram_manage_insights`).
  In the UI, MCP users' Instagram button links to the Facebook login.
- **Feature reach for MCP users:** SEO (Google/WordPress, Meta-independent), AI
  chat (analyzes loaded data), sync, winning-ads (`ads_get_ad_entities` level=ad),
  and diagnostic (date-range) all work via MCP. Instagram does not.

- **(superseded) Dynamic Client Registration (RFC 7591): probed 2026-06-14** —
  metadata advertised it, see correction above. Original discovery chain:
  - `WWW-Authenticate` on a 401 from `mcp.facebook.com/ads` →
    resource metadata at `https://mcp.facebook.com/.well-known/oauth-protected-resource/ads`.
  - Authorization-server metadata at
    `https://mcp.facebook.com/.well-known/oauth-authorization-server/ads` returns:
    - `registration_endpoint`: `https://mcp.facebook.com/.well-known/register/ads` → **DCR supported**.
    - `authorization_endpoint`: `https://www.facebook.com/v25.0/dialog/oauth`
    - `token_endpoint`: `https://graph.facebook.com/v25.0/oauth/access_token`
    - `token_endpoint_auth_methods_supported`: `["none"]` (public client, no secret)
    - `code_challenge_methods_supported`: `["S256"]` (PKCE)
    - `grant_types_supported`: `["authorization_code","refresh_token"]`
  - Conclusion: an arbitrary student dashboard can self-register and OAuth with
    zero pre-config and no Meta App. The official MCP SDK's built-in
    `OAuthClientProvider` handles discovery → DCR → PKCE → token exchange →
    refresh automatically. The remaining open risks are the LPV gap and
    formatted-string parsing (both addressed by the adapter + tests).

## 10. Implementation Order (high level)
1. Spike: confirm Meta MCP auth server supports DCR (Open Risk above).
2. `adapter.ts` + unit tests against the captured fixture (no network needed).
3. `client.ts` + `oauth.ts` + `token-store.ts`.
4. `/mcp/*` API routes.
5. `dataSource` switch + login card + status/disconnect UI.
6. End-to-end manual verification locally.
