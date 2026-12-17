import { requireOptionalNativeModule } from 'expo';

/**
 * Native module contract. Present only in a development or production build
 * that includes this local module; absent in Expo Go, on web, and in tests.
 */
export interface OffgridEnforcementNative {
  // Android
  listInstalledApps?(): Promise<string>;
  openPermissionSettings?(name: string): Promise<void>;
  drainNativeStarts?(): Promise<string>;
  // iOS
  requestAuthorization?(): Promise<string>;
  presentAppPicker?(
    currentSelection: string | null,
  ): Promise<{ selection: string | null; applicationTokens: string[]; categoryCount: number } | null>;
  // Both
  applyRestrictions(planJson: string): Promise<string>;
  endRestrictions(sessionId: string): Promise<string>;
  getStatus(): Promise<string>;
  checkPermissions(): Promise<string>;
  syncSchedule(entriesJson: string): Promise<void>;
}

export const OffgridEnforcementModule = requireOptionalNativeModule<OffgridEnforcementNative>('OffgridEnforcement');
