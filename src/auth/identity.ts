export type IdentityTokenRequest = {
  interactive?: boolean;
  scopes?: readonly string[];
  enableGranularPermissions?: boolean;
};

export type IdentityTokenResult = {
  token?: string;
  grantedScopes?: string[];
};

export interface IdentityAdapter {
  getToken(details?: IdentityTokenRequest): Promise<IdentityTokenResult>;
  removeCachedToken(token: string): Promise<void>;
  clearAllCachedTokens?(): Promise<void>;
}

export type ChromeIdentityApi = {
  getAuthToken(details?: {
    interactive?: boolean;
    scopes?: string[];
    enableGranularPermissions?: boolean;
  }): Promise<IdentityTokenResult>;
  removeCachedAuthToken(details: { token: string }): Promise<void>;
  clearAllCachedAuthTokens?: () => Promise<void>;
};

export function createChromeIdentityAdapter(
  identity: ChromeIdentityApi,
): IdentityAdapter {
  return {
    async getToken(details) {
      return identity.getAuthToken({
        interactive: details?.interactive,
        scopes: details?.scopes ? [...details.scopes] : undefined,
        enableGranularPermissions: details?.enableGranularPermissions,
      });
    },
    async removeCachedToken(token) {
      await identity.removeCachedAuthToken({ token });
    },
    async clearAllCachedTokens() {
      await identity.clearAllCachedAuthTokens?.();
    },
  };
}
