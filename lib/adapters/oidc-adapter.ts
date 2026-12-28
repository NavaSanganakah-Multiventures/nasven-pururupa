/**
 * Official NASVEN Account OIDC Adapter Boundary.
 *
 * Architectural rules:
 * - Official hosted edition authenticates ONLY via NASVEN Account OIDC / Auth API.
 * - Direct access to NASVEN Account's PostgreSQL database is strictly forbidden.
 * - Self-hosted edition uses its own independent Firebase Auth project instead.
 * - Live OIDC integration stays disabled until Director supplies issuer/client config.
 */

import type { AuthMode } from '../types';

export interface OIDCAdapterConfig {
  issuerUrl: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
}

export interface VerifiedSessionIdentity {
  verifiedUid: string;
  editionMode: AuthMode;
  displayName?: string;
  emailVerified: boolean;
}

export function validateOIDCConfig(
  raw: Partial<OIDCAdapterConfig>
): { ok: true; config: OIDCAdapterConfig } | { ok: false; reason: string } {
  if (!raw.issuerUrl || !raw.clientId || !raw.redirectUri) {
    return {
      ok: false,
      reason: 'NASVEN OIDC कॉन्फ़िगरेशन अपूर्ण है (issuerUrl, clientId, redirectUri आवश्यक)।',
    };
  }

  let issuer: URL;
  let redirect: URL;
  try {
    issuer = new URL(raw.issuerUrl);
    redirect = new URL(raw.redirectUri);
  } catch {
    return { ok: false, reason: 'अमान्य OIDC URL प्रारूप।' };
  }

  if (issuer.protocol !== 'https:') {
    return { ok: false, reason: 'OIDC issuer URL के लिए HTTPS अनिवार्य है।' };
  }

  if (
    redirect.protocol !== 'https:' &&
    !(redirect.hostname === 'localhost' || redirect.hostname === '127.0.0.1')
  ) {
    return { ok: false, reason: 'OIDC redirectUri के लिए HTTPS (या localhost) अनिवार्य है।' };
  }

  return {
    ok: true,
    config: {
      issuerUrl: issuer.toString(),
      clientId: raw.clientId.trim(),
      redirectUri: redirect.toString(),
      scopes: raw.scopes?.length ? raw.scopes : ['openid', 'profile', 'email'],
    },
  };
}
