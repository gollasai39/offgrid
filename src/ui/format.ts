import type { ActivationSource, EndingReason, ModeType, SessionStatus } from '../core/types';

export function relativeDate(iso: string | null, now = new Date()): string {
  if (!iso) return 'Never used';
  const d = new Date(iso);
  const days = Math.floor((startOfDay(now).getTime() - startOfDay(d).getTime()) / 86400000);
  if (days <= 0) return `Today, ${timeOf(d)}`;
  if (days === 1) return `Yesterday, ${timeOf(d)}`;
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function timeOf(d: Date | string): string {
  return new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export const MODE_TYPE_LABEL: Record<ModeType, string> = { BLOCK: 'Block', ALLOW: 'Allow' };

export const SOURCE_LABEL: Record<ActivationSource, string> = {
  NFC: 'OFFGRID hardware',
  REMOTE: 'App button',
  SCHEDULE: 'Schedule',
  SIMULATION: 'Simulated hardware (dev)',
};

export const ENDING_LABEL: Record<EndingReason, string> = {
  USER_ENDED: 'Ended in app',
  USER_ENDED_EARLY: 'Ended early in app',
  SCHEDULE_ENDED: 'Schedule finished',
  EMERGENCY_UNLOCK: 'Emergency unlock',
  SIMULATED_HARDWARE: 'Simulated hardware tap (dev)',
  NFC_TOGGLE: 'OFFGRID hardware',
  ACTIVATION_FAILED: 'Could not start',
  RECOVERY_FAILED: 'Could not be restored',
};

export const STATUS_LABEL: Record<SessionStatus, string> = {
  INACTIVE: 'Inactive',
  ACTIVATING: 'Starting',
  ACTIVE: 'Active',
  UNLOCK_REQUESTED: 'Ending',
  EMERGENCY_UNLOCKED: 'Emergency unlocked',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "1h 5m" style, always with hours (home screen today pill). */
export function hoursMinutes(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

/** "1h 2m 51s" elapsed timer; drops leading zero units. */
export function elapsedLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
