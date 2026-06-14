import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { DashboardOAuthProvider } from "./oauth-provider";

const MCP_URL = new URL("https://mcp.facebook.com/ads");

export function makeProvider(origin: string): DashboardOAuthProvider {
  return new DashboardOAuthProvider(`${origin}/api/ad-dashboard/mcp/callback`);
}

function newClient(): Client {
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

/** Get a connected client (tokens must already be present in the store). */
export async function getConnectedClient(provider: DashboardOAuthProvider): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(MCP_URL, { authProvider: provider });
  const client = newClient();
  await client.connect(transport);
  return client;
}

/** Call a tool and return its parsed JSON payload (from the text content block). */
export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const res = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  const text = res.content?.find((c) => c.type === "text")?.text ?? "";
  // MCP tool errors are returned as isError:true with a human-readable message,
  // not thrown — surface that message instead of letting JSON.parse choke on it.
  if (res.isError) {
    throw new Error(text || `MCP tool ${name} returned an error`);
  }
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new Error(`MCP tool ${name} returned non-JSON: ${text.slice(0, 200)}`);
  }
}
