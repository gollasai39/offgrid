import type { OffgridConfig } from '../config';
import { type Clock, newId } from '../clock';
import type { LocalDatabase } from '../storage/LocalDatabase';
import type { EmergencyUnlockEvent, EmergencyUnlockState } from '../types';

/**
 * Emergency unlock credits. Spending happens in SessionEngine.emergencyUnlock
 * so the credit and the session end are one atomic write. This service owns
 * the balance: first-run initialisation, display and server reconciliation.
 *
 * Credits are never created on the device. Replenishment only comes from the
 * backend (`grant_emergency_credits`, callable by the service role), and the
 * app adopts the server balance when it syncs.
 */
export class EmergencyUnlockService {
  constructor(
    private readonly db: LocalDatabase,
    private readonly getConfig: () => OffgridConfig,
    private readonly clock: Clock,
  ) {}

  /** Create the balance once per user. Safe to call on every launch. */
  async ensureInitialized(): Promise<EmergencyUnlockState> {
    await this.db.load();
    if (this.db.snapshot.emergency) return this.db.snapshot.emergency;
    return this.db.transaction((doc) => {
      if (doc.emergency) return doc.emergency; // another caller won the race
      const credits = this.getConfig().initialEmergencyCredits;
      doc.emergency = {
        id: newId(),
        userId: doc.userId,
        initialCredits: credits,
        remainingCredits: credits,
        updatedAt: this.clock.now().toISOString(),
      };
      return doc.emergency;
    });
  }

  state(): EmergencyUnlockState | null {
    return this.db.snapshot.emergency;
  }

  remaining(): number {
    return this.db.snapshot.emergency?.remainingCredits ?? 0;
  }

  history(): EmergencyUnlockEvent[] {
    return [...this.db.snapshot.emergencyEvents].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /**
   * Adopt the server's balance after a sync. Spends that have not reached the
   * server yet are still subtracted, so a pending local spend is never undone.
   */
  async applyServerBalance(server: { initialCredits: number; remainingCredits: number; updatedAt: string }) {
    await this.db.transaction((doc) => {
      const pending = doc.outbox.filter((e) => e.kind === 'emergency_unlock').length;
      const remaining = Math.max(0, server.remainingCredits - pending);
      doc.emergency = {
        id: doc.emergency?.id ?? newId(),
        userId: doc.userId,
        initialCredits: server.initialCredits,
        remainingCredits: remaining,
        updatedAt: server.updatedAt,
      };
    });
  }
}
