import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { IAiServerClient, StudioStateSnapshot } from '../services/client';
import { LiveServerClient } from '../services/liveServer';
import { MockServerClient } from '../services/mockServer';

export type NavPage = 'dashboard' | 'workbench' | 'models' | 'tasks' | 'guard' | 'settings';
export type SessionRole = 'owner' | 'demo' | 'anonymous';

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warn' | 'danger';
  title: string;
  detail?: string;
}

interface PersistedConn {
  mode?: 'simulation' | 'live';
  endpoint?: string;
  authToken?: string;
}

const CONN_STORAGE_KEY = 'kun-ai-conn-v3';

function readInitialConn(): {
  mode: 'simulation' | 'live';
  endpoint: string;
  authToken: string;
  hasExplicitPref: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  const demoTok = params.get('demo_token');
  if (demoTok && demoTok.startsWith('kun_demo_')) {
    return {
      mode: 'live',
      endpoint: window.location.origin,
      authToken: demoTok,
      hasExplicitPref: true,
    };
  }
  try {
    const raw = window.localStorage.getItem(CONN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedConn;
      return {
        mode: parsed.mode === 'live' ? 'live' : 'simulation',
        endpoint: parsed.endpoint || window.location.origin,
        authToken: parsed.authToken || '',
        hasExplicitPref: Boolean(parsed.mode),
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    mode: 'simulation',
    endpoint: window.location.origin,
    authToken: '',
    hasExplicitPref: false,
  };
}

interface StudioContextValue {
  client: IAiServerClient;
  state: StudioStateSnapshot;
  page: NavPage;
  setPage: (p: NavPage) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  toasts: ToastItem[];
  pushToast: (t: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  selectedWorkbenchModelId: string;
  setSelectedWorkbenchModelId: (id: string) => void;
  activeClientMode: 'simulation' | 'live';
  liveEndpoint: string;
  authToken: string;
  sessionRole: SessionRole;
  setAuthToken: (token: string) => void;
  switchClientMode: (mode: 'simulation' | 'live', endpoint?: string, token?: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const init = useMemo(() => readInitialConn(), []);
  const [activeClientMode, setActiveClientMode] = useState<'simulation' | 'live'>(init.mode);
  const [liveEndpoint, setLiveEndpoint] = useState<string>(init.endpoint);
  const [authToken, setAuthTokenState] = useState<string>(init.authToken);
  const [sessionRole, setSessionRole] = useState<SessionRole>(
    init.authToken.startsWith('kun_demo_') ? 'demo' : 'owner'
  );

  // Auto-detect same-origin FastAPI BFF (/health) when user opens http://127.0.0.1:8420 with no saved override
  useEffect(() => {
    if (init.hasExplicitPref) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    fetch(`${window.location.origin}/health`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.status === 'ok' && typeof data.vramTotalGb === 'number') {
          setLiveEndpoint(window.location.origin);
          setActiveClientMode('live');
        }
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
  }, [init.hasExplicitPref]);

  const client = useMemo<IAiServerClient>(() => {
    if (activeClientMode === 'live') {
      return new LiveServerClient(liveEndpoint, authToken);
    }
    return new MockServerClient();
  }, [activeClientMode, liveEndpoint, authToken]);

  const [state, setState] = useState<StudioStateSnapshot>(() => client.getSnapshot());
  const [page, setPage] = useState<NavPage>('dashboard');
  const [selectedWorkbenchModelId, setSelectedWorkbenchModelId] =
    useState<string>('deepseek-chat-cloud');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = window.localStorage.getItem('kun-ai-theme-v2');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('kun-ai-theme-v2', theme);
  }, [theme]);

  useEffect(() => {
    client.start();
    const unsub = client.subscribe((next) => setState(next));
    return () => {
      unsub();
      client.stop();
    };
  }, [client]);

  // Verify live session role (/api/v1/auth/me) whenever live mode or token changes
  useEffect(() => {
    if (activeClientMode !== 'live') {
      setSessionRole('owner');
      return;
    }
    const headers: Record<string, string> = {};
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    fetch(`${liveEndpoint.replace(/\/$/, '')}/api/v1/auth/me`, { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.role) setSessionRole(data.role as SessionRole);
      })
      .catch(() => undefined);
  }, [activeClientMode, liveEndpoint, authToken]);

  const persistConn = (mode: 'simulation' | 'live', endpoint: string, token: string) => {
    try {
      window.localStorage.setItem(
        CONN_STORAGE_KEY,
        JSON.stringify({ mode, endpoint, authToken: token })
      );
    } catch {
      // ignore storage errors
    }
  };

  const setAuthToken = (token: string) => {
    setAuthTokenState(token);
    persistConn(activeClientMode, liveEndpoint, token);
  };

  const switchClientMode = (mode: 'simulation' | 'live', endpoint?: string, token?: string) => {
    const nextEndpoint = endpoint ?? liveEndpoint;
    const nextToken = token ?? authToken;
    setLiveEndpoint(nextEndpoint);
    setAuthTokenState(nextToken);
    setActiveClientMode(mode);
    persistConn(mode, nextEndpoint, nextToken);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const pushToast = (t: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [{ ...t, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      dismissToast(id);
    }, 4200);
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const value: StudioContextValue = {
    client,
    state,
    page,
    setPage,
    theme,
    toggleTheme,
    toasts,
    pushToast,
    dismissToast,
    selectedWorkbenchModelId,
    setSelectedWorkbenchModelId,
    activeClientMode,
    liveEndpoint,
    authToken,
    sessionRole,
    setAuthToken,
    switchClientMode,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
