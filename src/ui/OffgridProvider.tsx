import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Offgrid, type StartupReport } from '../core';
import { describeError } from '../core/errors';
import { createPlatformRuntime } from '../platform/runtime';
import { asyncStorageStore } from '../platform/storage';
import { ensureSignedIn, supabase, SupabaseBackend } from '../platform/supabase';

/** Local-only user id when Supabase is not configured (development). */
const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000001';

interface OffgridState {
  app: Offgrid | null;
  /** Increments on every local change so screens re-render. */
  version: number;
  loading: boolean;
  error: string | null;
  simulated: boolean;
  cloudSync: boolean;
  startup: StartupReport | null;
  retry: () => void;
}

const Ctx = createContext<OffgridState>({
  app: null,
  version: 0,
  loading: true,
  error: null,
  simulated: true,
  cloudSync: false,
  startup: null,
  retry: () => undefined,
});

export function OffgridProvider({ children }: { children: React.ReactNode }) {
  const [app, setApp] = useState<Offgrid | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simulated, setSimulated] = useState(true);
  const [startup, setStartup] = useState<StartupReport | null>(null);
  const [attempt, setAttempt] = useState(0);
  const unsub = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const runtime = createPlatformRuntime();
        let userId = LOCAL_USER_ID;
        try {
          userId = (await ensureSignedIn()) ?? LOCAL_USER_ID;
        } catch {
          // Offline on first launch: work locally; sync once signed in.
        }
        const instance = new Offgrid({
          userId,
          store: asyncStorageStore,
          enforcement: runtime.enforcement,
          catalog: runtime.catalog,
          backend: supabase && userId !== LOCAL_USER_ID ? new SupabaseBackend(supabase) : null,
          config: { devSimulatorEnabled: __DEV__ || runtime.simulated },
        });
        const report = await instance.start();
        if (cancelled) return;
        unsub.current?.();
        unsub.current = instance.db.subscribe(() => setVersion((v) => v + 1));
        setSimulated(runtime.simulated);
        setStartup(report);
        setApp(instance);
        void instance.permissions.refresh().catch(() => undefined);
      } catch (e) {
        if (!cancelled) setError(describeError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Scheduler heartbeat while the app is open, plus catch-up on resume.
  useEffect(() => {
    if (!app) return;
    const tick = () => void app.tick().catch(() => undefined);
    const timer = setInterval(tick, 20_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        tick();
        void app.sessions.recover().catch(() => undefined);
        void app.refreshRemote();
      }
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [app]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return (
    <Ctx.Provider value={{ app, version, loading, error, simulated, cloudSync: !!supabase, startup, retry }}>
      {children}
    </Ctx.Provider>
  );
}

export function useOffgridState(): OffgridState {
  return useContext(Ctx);
}

/** The ready Offgrid instance. Only call below <AppGate>. */
export function useOffgrid(): Offgrid {
  const { app } = useContext(Ctx);
  if (!app) throw new Error('Offgrid is not ready');
  return app;
}

/** Re-render once per second (display only; elapsed time comes from stored timestamps). */
export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
