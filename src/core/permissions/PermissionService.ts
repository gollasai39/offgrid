import { type Clock, newId } from '../clock';
import type { EnforcementEngine, PermissionHealth } from '../enforcement/EnforcementEngine';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { enqueue } from '../sync/outbox';
import type { DevicePermission } from '../types';

/** Polls the enforcement engine's permission health and stores it (DEVICE_PERMISSIONS). */
export class PermissionService {
  private lastHealth: PermissionHealth[] = [];

  constructor(
    private readonly db: LocalDatabase,
    private readonly enforcement: EnforcementEngine,
    private readonly clock: Clock,
  ) {}

  health(): PermissionHealth[] {
    return this.lastHealth;
  }

  stored(): DevicePermission[] {
    return this.db.snapshot.permissions;
  }

  async refresh(): Promise<PermissionHealth[]> {
    const health = await this.enforcement.checkPermissionHealth();
    this.lastHealth = health;
    await this.db.transaction((doc) => {
      const now = this.clock.now();
      for (const h of health) {
        let row = doc.permissions.find((p) => p.permissionName === h.permissionName);
        if (!row) {
          row = {
            id: newId(),
            userId: doc.userId,
            permissionName: h.permissionName,
            permissionStatus: h.status,
            lastCheckedAt: now.toISOString(),
          };
          doc.permissions.push(row);
        }
        const changed = row.permissionStatus !== h.status;
        row.permissionStatus = h.status;
        row.lastCheckedAt = now.toISOString();
        if (changed || !doc.lastSyncedAt) enqueue(doc.outbox, 'upsert', 'device_permissions', row.id, now);
      }
    });
    return health;
  }
}
