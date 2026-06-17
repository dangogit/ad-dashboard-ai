import { promises as fs } from "fs";
import path from "path";

// Local, gitignored store for a user's own Facebook App credentials (App ID +
// Secret + redirect URI). Lets the "Facebook App" login work without editing
// .env — handy for anyone who already has a Meta app. Dev-only on the write
// side (see the route + getAppCredentials): a shared secret file in production
// would let any anonymous visitor drive the OAuth flow with someone else's app.
const FILE = path.join(process.cwd(), ".meta-app.json");

export interface MetaAppConfig {
  appId?: string;
  appSecret?: string;
  redirectUri?: string;
}

export async function readAppConfig(): Promise<MetaAppConfig> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as MetaAppConfig;
  } catch {
    return {};
  }
}

export async function writeAppConfig(cfg: MetaAppConfig): Promise<void> {
  await fs.writeFile(FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  await fs.chmod(FILE, 0o600).catch(() => {});
}

/**
 * Resolve the Facebook App credentials. UI-saved config (local dev only) wins
 * for convenience; env vars are the fallback and the only source in production.
 */
export async function getAppCredentials(): Promise<MetaAppConfig> {
  const fromFile =
    process.env.NODE_ENV !== "production" ? await readAppConfig() : {};
  return {
    appId: fromFile.appId || process.env.META_APP_ID,
    appSecret: fromFile.appSecret || process.env.META_APP_SECRET,
    redirectUri: fromFile.redirectUri || process.env.META_REDIRECT_URI,
  };
}
