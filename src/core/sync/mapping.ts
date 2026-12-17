import type { UserDocument } from '../storage/LocalDatabase';
import type { SyncTable } from './outbox';

/** Convert a local record to the row shape of its Supabase table. Returns null if it no longer exists. */
export function toRow(doc: Readonly<UserDocument>, table: SyncTable, id: string): Record<string, unknown> | null {
  switch (table) {
    case 'focus_modes': {
      const m = doc.modes.find((x) => x.id === id);
      return m
        ? {
            id: m.id,
            user_id: m.userId,
            name: m.name,
            description: m.description,
            mode_type: m.modeType,
            icon: m.icon,
            colour: m.colour,
            is_template: m.isTemplate,
            is_active: m.isActive,
            allow_all_websites: m.allowAllWebsites,
            template_key: m.templateKey,
            version: m.version,
            last_used_at: m.lastUsedAt,
            created_at: m.createdAt,
            updated_at: m.updatedAt,
          }
        : null;
    }
    case 'mode_targets': {
      const t = doc.targets.find((x) => x.id === id);
      return t
        ? {
            id: t.id,
            mode_id: t.modeId,
            target_type: t.targetType,
            package_name: t.packageName,
            bundle_id: t.bundleId,
            app_token: t.appToken,
            application_name: t.applicationName,
            category: t.category,
            domain: t.domain,
            created_at: t.createdAt,
          }
        : null;
    }
    case 'mode_versions': {
      const v = doc.modeVersions.find((x) => x.id === id);
      return v
        ? { id: v.id, mode_id: v.modeId, user_id: doc.userId, version: v.version, snapshot: v.snapshot, created_at: v.createdAt }
        : null;
    }
    case 'schedules': {
      const s = doc.schedules.find((x) => x.id === id);
      return s
        ? {
            id: s.id,
            user_id: s.userId,
            mode_id: s.modeId,
            schedule_name: s.scheduleName,
            start_time: s.startTime,
            end_time: s.endTime,
            weekdays: s.weekdays,
            timezone: s.timezone,
            is_enabled: s.isEnabled,
            created_at: s.createdAt,
            updated_at: s.updatedAt,
          }
        : null;
    }
    case 'focus_sessions': {
      const s = doc.sessions.find((x) => x.id === id);
      if (!s) return null;
      const modeExists = doc.modes.some((m) => m.id === s.modeId);
      return {
        id: s.id,
        user_id: s.userId,
        // History outlives deleted modes (FK is ON DELETE SET NULL).
        mode_id: modeExists ? s.modeId : null,
        mode_snapshot: s.modeSnapshot,
        started_at: s.startedAt,
        ended_at: s.endedAt,
        session_status: s.sessionStatus,
        activation_source: s.activationSource,
        ending_reason: s.endingReason,
        duration_seconds: s.durationSeconds,
        schedule_id: doc.schedules.some((x) => x.id === s.scheduleId) ? s.scheduleId : null,
        planned_end_at: s.plannedEndAt,
        strict: s.strict,
        failure_reason: s.failureReason,
        updated_at: s.updatedAt,
      };
    }
    case 'device_permissions': {
      const p = doc.permissions.find((x) => x.id === id);
      return p
        ? {
            id: p.id,
            user_id: p.userId,
            permission_name: p.permissionName,
            permission_status: p.permissionStatus,
            last_checked_at: p.lastCheckedAt,
          }
        : null;
    }
    case 'user_settings': {
      if (id !== doc.userId) return null;
      return {
        user_id: doc.userId,
        timezone: doc.settings.timezone,
        strict_mode_enabled: doc.settings.strictMode.enabled,
        strict_mode_acknowledged_at: doc.settings.strictMode.acknowledgedAt,
        theme_preference: doc.settings.themePreference,
        updated_at: doc.settings.strictMode.updatedAt ?? new Date().toISOString(),
      };
    }
  }
}

/** Upload order that satisfies foreign keys. */
export const TABLE_PRIORITY: SyncTable[] = [
  'user_settings',
  'focus_modes',
  'mode_versions',
  'mode_targets',
  'schedules',
  'focus_sessions',
  'device_permissions',
];
