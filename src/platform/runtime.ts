import { Platform } from 'react-native';
import type { AppCatalog } from '../core/apps/catalog';
import { MockAppCatalog } from '../core/apps/mockCatalog';
import type { EnforcementEngine } from '../core/enforcement/EnforcementEngine';
import { MockEnforcementEngine } from '../core/enforcement/MockEnforcementEngine';
import { OffgridEnforcementModule } from '../../modules/offgrid-enforcement';
import { AndroidAppCatalog, IOSAppCatalog } from './catalogs';
import { AndroidEnforcementEngine, IOSEnforcementEngine } from './NativeEnforcementEngine';

export interface PlatformRuntime {
  enforcement: EnforcementEngine;
  catalog: AppCatalog;
  /** True when the native module is missing (Expo Go, web) and the simulator is used. */
  simulated: boolean;
}

/**
 * Picks the real engine when the native module is present, otherwise the
 * clearly labelled simulator. Set EXPO_PUBLIC_OFFGRID_FORCE_SIMULATOR=1 to
 * use the simulator in a native build.
 */
export function createPlatformRuntime(): PlatformRuntime {
  const forceSim = process.env.EXPO_PUBLIC_OFFGRID_FORCE_SIMULATOR === '1';
  const native = OffgridEnforcementModule;
  if (!forceSim && native) {
    if (Platform.OS === 'android') {
      return { enforcement: new AndroidEnforcementEngine(native), catalog: new AndroidAppCatalog(native), simulated: false };
    }
    if (Platform.OS === 'ios') {
      return { enforcement: new IOSEnforcementEngine(native), catalog: new IOSAppCatalog(native), simulated: false };
    }
  }
  return { enforcement: new MockEnforcementEngine(), catalog: new MockAppCatalog(250), simulated: true };
}
