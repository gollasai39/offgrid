export type OffgridErrorCode =
  | 'VALIDATION_FAILED'
  | 'MODE_LIMIT_REACHED'
  | 'TARGET_LIMIT_REACHED'
  | 'MODE_NOT_FOUND'
  | 'MODE_LOCKED'
  | 'TEMPLATE_READ_ONLY'
  | 'SESSION_ALREADY_ACTIVE'
  | 'NO_ACTIVE_SESSION'
  | 'INVALID_TRANSITION'
  | 'STRICT_MODE_ACTIVE'
  | 'STRICT_MODE_LOCKED'
  | 'NO_EMERGENCY_CREDITS'
  | 'ACTIVATION_FAILED'
  | 'SOURCE_NOT_AVAILABLE'
  | 'SCHEDULE_NOT_FOUND'
  | 'SCHEDULE_CONFLICT'
  | 'PERSISTENCE_FAILED'
  | 'FORBIDDEN';

export class OffgridError extends Error {
  readonly code: OffgridErrorCode;
  readonly details?: unknown;

  constructor(code: OffgridErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'OffgridError';
    this.code = code;
    this.details = details;
  }
}

export function isOffgridError(e: unknown, code?: OffgridErrorCode): e is OffgridError {
  return e instanceof OffgridError && (code === undefined || e.code === code);
}

/** A user-facing message for any thrown value. */
export function describeError(e: unknown): string {
  if (e instanceof OffgridError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
