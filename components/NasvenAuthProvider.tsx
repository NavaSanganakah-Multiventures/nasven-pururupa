'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { isTrustedOAuthOrigin } from '@/lib/oauth-origin';

export interface NasvenAuthUser {
  sub: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

interface NasvenAuthContextValue {
  user: NasvenAuthUser | null;
  authReady: boolean;
  configured: boolean;
  configError: string | null;
  issuerHost: string | null;
  redirectUri: string | null;
  signingIn: boolean;
  authError: string | null;
  signInWithNasven: () => Promise<void>;
  // True only when the server confirmed session revocation; callers must
  // not report a successful sign-out when this resolves false.
  signOutNasven: () => Promise<boolean>;
  refreshStatus: () => Promise<void>;
  clearAuthError: () => void;
}

const NasvenAuthContext = createContext<NasvenAuthContextValue | null>(null);

export function NasvenAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<NasvenAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [issuerHost, setIssuerHost] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (!res.ok) throw new Error('Status check failed');
      const data = (await res.json()) as {
        configured: boolean;
        configError?: string | null;
        issuerHost?: string | null;
        redirectUri?: string | null;
        authenticated: boolean;
        user: NasvenAuthUser | null;
      };
      setConfigured(Boolean(data.configured));
      setConfigError(data.configError ?? null);
      setIssuerHost(data.issuerHost ?? null);
      setRedirectUri(data.redirectUri ?? null);
      setUser(data.authenticated ? data.user : null);
    } catch {
      setUser(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialStatus() {
      try {
        const res = await fetch('/api/auth/status', { credentials: 'include' });
        if (!res.ok) throw new Error('Status check failed');
        const data = (await res.json()) as {
          configured: boolean;
          configError?: string | null;
          issuerHost?: string | null;
          redirectUri?: string | null;
          authenticated: boolean;
          user: NasvenAuthUser | null;
        };
        if (cancelled) return;
        setConfigured(Boolean(data.configured));
        setConfigError(data.configError ?? null);
        setIssuerHost(data.issuerHost ?? null);
        setRedirectUri(data.redirectUri ?? null);
        setUser(data.authenticated ? data.user : null);
      } catch {
        if (cancelled) return;
        setUser(null);
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    }
    void loadInitialStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; error?: string } | null;
      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setSigningIn(false);
        setAuthError(null);
        void refreshStatus();
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setSigningIn(false);
        setAuthError(data.error || 'NASVEN Account साइन-इन सफल नहीं हो सका।');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const signInWithNasven = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        setSigningIn(false);
        setAuthError(
          data.error || 'NASVEN Account OIDC कॉन्फ़िगरेशन अभी उपलब्ध नहीं है।'
        );
        return;
      }

      // Open the NASVEN Account provider authorization URL directly (never a container route)
      const popup = window.open(data.url, 'nasven_oauth_popup', 'width=520,height=680');
      if (!popup) {
        setSigningIn(false);
        setAuthError('कृपया साइन इन करने के लिए इस साइट पर पॉपअप की अनुमति दें।');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setSigningIn(false);
        // Re-check status in case COOP severed window.opener
        void refreshStatus();
      }, 500);
    } catch {
      setSigningIn(false);
      setAuthError('NASVEN Account से संपर्क नहीं हो सका। कृपया पुनः प्रयास करें।');
    }
  }, [refreshStatus, stopPolling]);

  const signOutNasven = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    try {
      const resp = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!resp.ok) {
        setAuthError(
          'सर्वर सत्र पूरी तरह समाप्त नहीं हो सका। कृपया साझा डिवाइस पर ब्राउज़र बंद कर दें।'
        );
        return false;
      }
      return true;
    } catch {
      setAuthError(
        'लॉगआउट अनुरोध सर्वर तक नहीं पहुँच सका। कृपया इंटरनेट जाँचें या ब्राउज़र बंद कर दें।'
      );
      return false;
    } finally {
      setUser(null);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<NasvenAuthContextValue>(
    () => ({
      user,
      authReady,
      configured,
      configError,
      issuerHost,
      redirectUri,
      signingIn,
      authError,
      signInWithNasven,
      signOutNasven,
      refreshStatus,
      clearAuthError,
    }),
    [
      user,
      authReady,
      configured,
      configError,
      issuerHost,
      redirectUri,
      signingIn,
      authError,
      signInWithNasven,
      signOutNasven,
      refreshStatus,
      clearAuthError,
    ]
  );

  return (
    <NasvenAuthContext.Provider value={value}>{children}</NasvenAuthContext.Provider>
  );
}

export function useNasvenAuth(): NasvenAuthContextValue {
  const ctx = useContext(NasvenAuthContext);
  if (!ctx) {
    throw new Error('useNasvenAuth must be used inside NasvenAuthProvider');
  }
  return ctx;
}
