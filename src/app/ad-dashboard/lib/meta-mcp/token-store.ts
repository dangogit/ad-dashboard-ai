import { promises as fs } from "fs";
import path from "path";

const FILE = path.join(process.cwd(), ".meta-mcp-auth.json");

export interface AuthState {
  clientInformation?: unknown;
  tokens?: {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    token_type?: string;
  };
  codeVerifier?: string;
}

export async function readAuth(): Promise<AuthState> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as AuthState;
  } catch {
    return {};
  }
}

// Serialize read-modify-write cycles. The MCP SDK can fire concurrent
// saveTokens/saveClientInformation during parallel multi-account requests;
// without this, interleaved writes could drop a field.
let writeChain: Promise<void> = Promise.resolve();

export function writeAuth(patch: Partial<AuthState>): Promise<void> {
  writeChain = writeChain.then(async () => {
    const next = { ...(await readAuth()), ...patch };
    await fs.writeFile(FILE, JSON.stringify(next, null, 2), { mode: 0o600 });
    await fs.chmod(FILE, 0o600).catch(() => {});
  });
  return writeChain;
}

export async function clearAuth(): Promise<void> {
  await fs.rm(FILE, { force: true });
}
