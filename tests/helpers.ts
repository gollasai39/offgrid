import { Offgrid } from '../src/core';
import { ManualClock } from '../src/core/clock';
import { MockAppCatalog } from '../src/core/apps/mockCatalog';
import { MockEnforcementEngine } from '../src/core/enforcement/MockEnforcementEngine';
import { MemoryStore } from '../src/core/storage/LocalDatabase';
import type { RemoteBackend } from '../src/core/sync/SyncService';
import type { ModeDraft } from '../src/core/types';

export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';

// Thursday 17 Dec 2026, 09:00 IST
export const T0 = '2026-12-17T03:30:00.000Z';

export interface Harness {
  app: Offgrid;
  store: MemoryStore;
  engine: MockEnforcementEngine;
  clock: ManualClock;
}

export async function makeApp(
  opts: {
    userId?: string;
    store?: MemoryStore;
    engine?: MockEnforcementEngine;
    clock?: ManualClock;
    backend?: RemoteBackend | null;
    config?: Partial<import('../src/core').OffgridConfig>;
  } = {},
): Promise<Harness> {
  const store = opts.store ?? new MemoryStore();
  const engine = opts.engine ?? new MockEnforcementEngine();
  const clock = opts.clock ?? new ManualClock(T0);
  const app = new Offgrid({
    userId: opts.userId ?? USER_A,
    store,
    enforcement: engine,
    catalog: new MockAppCatalog(),
    clock,
    backend: opts.backend ?? null,
    config: opts.config,
  });
  await app.start();
  return { app, store, engine, clock };
}

export function blockDraft(overrides: Partial<ModeDraft> = {}): ModeDraft {
  return {
    name: 'Deep Work',
    description: 'No feeds',
    modeType: 'BLOCK',
    icon: 'briefcase',
    colour: '#0F9D8A',
    apps: [
      { packageName: 'com.instagram.android', applicationName: 'Instagram', category: 'SOCIAL_MEDIA' },
      { packageName: 'com.google.android.youtube', applicationName: 'YouTube', category: 'VIDEO_ENTERTAINMENT' },
    ],
    websites: ['instagram.com', 'https://www.youtube.com/watch?v=1'],
    ...overrides,
  };
}

export function allowDraft(overrides: Partial<ModeDraft> = {}): ModeDraft {
  return {
    name: 'Reading',
    modeType: 'ALLOW',
    icon: 'book',
    colour: '#B7791F',
    apps: [{ packageName: 'com.amazon.kindle', applicationName: 'Kindle', category: 'EDUCATION' }],
    websites: [],
    ...overrides,
  };
}

export function manyApps(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    packageName: `com.example.app${i}`,
    applicationName: `App ${i}`,
    category: 'OTHER' as const,
  }));
}

export function manySites(n: number) {
  return Array.from({ length: n }, (_, i) => `site${i}.com`);
}

/** In-memory backend that can be switched offline. */
export class FakeBackend implements RemoteBackend {
  online = true;
  tables: Record<string, Map<string, Record<string, unknown>>> = {};
  balance = { initialCredits: 5, remainingCredits: 5, updatedAt: T0 };
  consumed = new Set<string>();
  config: Record<string, unknown> = {};

  private check() {
    if (!this.online) throw new Error('Network request failed');
  }
  async upsert(table: string, row: Record<string, unknown>) {
    this.check();
    (this.tables[table] ??= new Map()).set(String(row.id ?? row.user_id), row);
  }
  async delete(table: string, id: string) {
    this.check();
    this.tables[table]?.delete(id);
  }
  async consumeEmergencyUnlock(_sessionId: string, clientEventId: string) {
    this.check();
    if (!this.consumed.has(clientEventId)) {
      this.consumed.add(clientEventId);
      this.balance = { ...this.balance, remainingCredits: this.balance.remainingCredits - 1 };
    }
    return this.balance;
  }
  async fetchEmergencyBalance() {
    this.check();
    return this.balance;
  }
  async fetchConfig() {
    this.check();
    return this.config;
  }
  rows(table: string) {
    return [...(this.tables[table]?.values() ?? [])];
  }
}
