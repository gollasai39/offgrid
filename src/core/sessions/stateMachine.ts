import { OffgridError } from '../errors';
import type { SessionStatus } from '../types';

/**
 * Allowed session transitions.
 *
 *   INACTIVE ─▶ ACTIVATING ─▶ ACTIVE ─▶ UNLOCK_REQUESTED ─▶ COMPLETED
 *                    │           │  ▲            │
 *                    ▼           │  └────────────┘ (cancel)
 *                  FAILED        ├─▶ COMPLETED (schedule end, hardware toggle)
 *                                └─▶ EMERGENCY_UNLOCKED
 *
 * COMPLETED, EMERGENCY_UNLOCKED and FAILED are terminal for a session; the
 * engine as a whole returns to INACTIVE.
 */
export const TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  INACTIVE: ['ACTIVATING'],
  ACTIVATING: ['ACTIVE', 'FAILED'],
  ACTIVE: ['UNLOCK_REQUESTED', 'COMPLETED', 'EMERGENCY_UNLOCKED', 'FAILED'],
  UNLOCK_REQUESTED: ['ACTIVE', 'COMPLETED', 'EMERGENCY_UNLOCKED'],
  EMERGENCY_UNLOCKED: [],
  COMPLETED: [],
  FAILED: [],
};

export const LIVE_STATES: ReadonlySet<SessionStatus> = new Set(['ACTIVATING', 'ACTIVE', 'UNLOCK_REQUESTED']);
export const TERMINAL_STATES: ReadonlySet<SessionStatus> = new Set(['EMERGENCY_UNLOCKED', 'COMPLETED', 'FAILED']);

export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: SessionStatus, to: SessionStatus): void {
  if (!canTransition(from, to)) {
    throw new OffgridError('INVALID_TRANSITION', `A session cannot move from ${from} to ${to}.`, { from, to });
  }
}
