import type { AppCatalog, InstalledApp } from '../core/apps/catalog';
import { guessCategory, isEssentialApp } from '../core/apps/catalog';
import type { AppCategory } from '../core/types';
import type { OffgridEnforcementNative } from '../../modules/offgrid-enforcement';

/** Android ApplicationInfo.category values mapped to OFFGRID categories. */
const ANDROID_CATEGORY: Record<number, AppCategory> = {
  0: 'GAMES',
  1: 'VIDEO_ENTERTAINMENT', // audio
  2: 'VIDEO_ENTERTAINMENT', // video
  3: 'OTHER', // image
  4: 'SOCIAL_MEDIA',
  5: 'OTHER', // news
  6: 'OTHER', // maps
  7: 'PRODUCTIVITY',
  8: 'OTHER', // accessibility
};

/** Android: real list of launchable apps from PackageManager. */
export class AndroidAppCatalog implements AppCatalog {
  readonly discoveryMode = 'NATIVE_LIST' as const;
  readonly isMock = false;
  constructor(private readonly native: OffgridEnforcementNative) {}

  async listInstalledApps(): Promise<InstalledApp[]> {
    const raw = JSON.parse((await this.native.listInstalledApps?.()) ?? '[]') as {
      packageName: string;
      name: string;
      androidCategory: number;
      iconUri: string | null;
    }[];
    return raw
      .map((a) => {
        const hinted = guessCategory(a.packageName);
        return {
          key: a.packageName,
          packageName: a.packageName,
          bundleId: null,
          appToken: null,
          name: a.name,
          category: hinted !== 'OTHER' ? hinted : ANDROID_CATEGORY[a.androidCategory] ?? 'OTHER',
          iconUri: a.iconUri,
          isEssential: isEssentialApp({ packageName: a.packageName }),
        };
      })
      .sort((x, y) => x.name.localeCompare(y.name));
  }
}

/**
 * iOS: the OS owns app selection. listInstalledApps returns nothing; the
 * picker screen calls presentPicker() instead and stores opaque tokens.
 */
export class IOSAppCatalog implements AppCatalog {
  readonly discoveryMode = 'SYSTEM_PICKER' as const;
  readonly isMock = false;
  constructor(private readonly native: OffgridEnforcementNative) {}

  async listInstalledApps(): Promise<InstalledApp[]> {
    return [];
  }

  async presentPicker(current: string | null) {
    return (await this.native.presentAppPicker?.(current)) ?? null;
  }
}
