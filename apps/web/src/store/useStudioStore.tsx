import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { IAiServerClient, StudioStateSnapshot } from '../services/client';
import { MockServerClient } from '../services/mockServer';

export type NavPage = 'dashboard' | 'workbench' | 'models' | 'tasks' | 'guard' | 'settings';

export interface ToastItem {
  id: string;
  tone: 'info' | 'success' | 'warn' | 'danger';
  title: string;
  detail?: string;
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
  // Cross-page handoff (e.g., click "Use in Workbench" from Model Hub)
  selectedWorkbenchModelId: string;
  setSelectedWorkbenchModelId: (id: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const client = useMemo(() => new MockServerClient(), []);
  const [state, setState] = useState<StudioStateSnapshot>(() => client.getSnapshot());
  const [page, setPage] = useState<NavPage>('dashboard');
  const [selectedWorkbenchModelId, setSelectedWorkbenchModelId] = useState<string>('qwen3-14b-q4');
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
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
