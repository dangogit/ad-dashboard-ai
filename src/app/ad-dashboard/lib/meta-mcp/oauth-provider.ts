import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { readAuth, writeAuth } from "./token-store";

const SCOPE = "ads_management ads_read catalog_management business_management pages_show_list";

// Meta's MCP OAuth authorization server advertises a registration_endpoint but
// rejects dynamic client registration ("Dynamic registration is not available
// for this client"). So we use Meta's public MCP OAuth client (the same one the
// official connector uses): a public client (token_endpoint_auth_method "none")
// that accepts localhost loopback redirect URIs. No secret, no Meta App.
const META_MCP_CLIENT_ID = "4510005499318155";

/**
 * OAuthClientProvider backed by the local gitignored token store.
 * The MCP SDK drives discovery -> dynamic client registration -> PKCE -> token
 * exchange/refresh through these methods. In this web flow we capture the
 * authorization URL (redirectToAuthorization) instead of redirecting from here;
 * the route performs the actual HTTP redirect.
 */
export class DashboardOAuthProvider implements OAuthClientProvider {
  public lastAuthorizationUrl?: string;
  constructor(private readonly _redirectUrl: string) {}

  get redirectUrl(): string {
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

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    const stored = (await readAuth()).clientInformation as OAuthClientInformationMixed | undefined;
    if (stored) return stored;
    // Static public client — bypasses dynamic registration (which Meta refuses).
    return { client_id: META_MCP_CLIENT_ID } as OAuthClientInformationMixed;
  }

  async saveClientInformation(info: OAuthClientInformationMixed): Promise<void> {
    await writeAuth({ clientInformation: info });
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return (await readAuth()).tokens as OAuthTokens | undefined;
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    await writeAuth({ tokens });
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await writeAuth({ codeVerifier });
  }

  async codeVerifier(): Promise<string> {
    const v = (await readAuth()).codeVerifier;
    if (!v) throw new Error("No PKCE code verifier stored");
    return v;
  }

  redirectToAuthorization(authorizationUrl: URL): void {
    this.lastAuthorizationUrl = authorizationUrl.toString();
  }
}
