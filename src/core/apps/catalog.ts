import type { AppCategory } from '../types';

export interface InstalledApp {
  /** Stable identifier used for selection: Android package, iOS bundle id, or iOS token. */
  key: string;
  packageName: string | null;
  bundleId: string | null;
  appToken: string | null;
  name: string;
  category: AppCategory;
  /** Base64 PNG data URI where the platform exposes icons; otherwise null. */
  iconUri: string | null;
  /** Essential system apps can never be blocked and are always allowed. */
  isEssential: boolean;
}

export type DiscoveryMode =
  /** Full list of launchable apps (Android, via a <queries> launcher intent filter). */
  | 'NATIVE_LIST'
  /** The OS shows its own picker and returns opaque tokens (iOS FamilyActivityPicker). */
  | 'SYSTEM_PICKER'
  /** Clearly labelled mock data for the development simulator. */
  | 'MOCK';

export interface AppCatalog {
  readonly discoveryMode: DiscoveryMode;
  /** True for mock data. The UI must show a "Simulated data" label. */
  readonly isMock: boolean;
  listInstalledApps(): Promise<InstalledApp[]>;
}

export const CATEGORY_LABELS: Record<AppCategory, string> = {
  SOCIAL_MEDIA: 'Social Media',
  VIDEO_ENTERTAINMENT: 'Video and Entertainment',
  GAMES: 'Games',
  SHOPPING: 'Shopping',
  BROWSERS: 'Browsers',
  COMMUNICATION: 'Communication',
  PRODUCTIVITY: 'Productivity',
  EDUCATION: 'Education',
  OTHER: 'Other',
};

export const CATEGORY_ORDER: AppCategory[] = [
  'SOCIAL_MEDIA',
  'VIDEO_ENTERTAINMENT',
  'GAMES',
  'SHOPPING',
  'BROWSERS',
  'COMMUNICATION',
  'PRODUCTIVITY',
  'EDUCATION',
  'OTHER',
];

/**
 * Apps that stay reachable in every mode: calling, emergency, settings and the
 * OFFGRID app itself. Blocking them would be unsafe or would lock the user out
 * of the controls that end a session.
 */
export const ESSENTIAL_ANDROID_PACKAGES = new Set<string>([
  'com.android.dialer',
  'com.google.android.dialer',
  'com.samsung.android.dialer',
  'com.android.phone',
  'com.android.server.telecom',
  'com.android.emergency',
  'com.google.android.apps.safetyhub',
  'com.android.settings',
  'com.android.systemui',
  'com.google.android.permissioncontroller',
  'com.android.permissioncontroller',
  'com.android.launcher3',
  'com.google.android.apps.nexuslauncher',
  'com.sec.android.app.launcher',
  'com.offgrid.app',
]);

export const ESSENTIAL_IOS_BUNDLES = new Set<string>([
  'com.apple.mobilephone',
  'com.apple.Preferences',
  'com.offgrid.app',
]);

export function isEssentialApp(app: { packageName?: string | null; bundleId?: string | null }): boolean {
  return (
    (!!app.packageName && ESSENTIAL_ANDROID_PACKAGES.has(app.packageName)) ||
    (!!app.bundleId && ESSENTIAL_IOS_BUNDLES.has(app.bundleId))
  );
}

/** Best-effort category from an Android package or iOS bundle id (used when the OS gives none). */
const CATEGORY_HINTS: [RegExp, AppCategory][] = [
  [/instagram|facebook|snapchat|twitter|\.x\.|tiktok|musically|reddit|pinterest|threads|linkedin|sharechat|moj/i, 'SOCIAL_MEDIA'],
  [/youtube|netflix|hotstar|primevideo|spotify|jiocinema|zee5|sonyliv|mxplayer|twitch|hulu|disney/i, 'VIDEO_ENTERTAINMENT'],
  [/game|supercell|pubg|bgmi|freefire|candy|ludo|chess|roblox|minecraft|clash/i, 'GAMES'],
  [/amazon|flipkart|myntra|meesho|ajio|nykaa|swiggy|zomato|blinkit|zepto|shop/i, 'SHOPPING'],
  [/chrome|firefox|browser|opera|brave|edge|duckduckgo|safari|samsung\.android\.app\.sbrowser/i, 'BROWSERS'],
  [/whatsapp|telegram|signal|messag|mms|gmail|mail|slack|teams|discord|zoom|meet/i, 'COMMUNICATION'],
  [/docs|sheets|notion|calendar|keep|drive|office|todoist|evernote|trello|figma/i, 'PRODUCTIVITY'],
  [/duolingo|byjus|unacademy|khan|coursera|udemy|edx|vedantu|physicswallah|kindle|books/i, 'EDUCATION'],
];

export function guessCategory(id: string): AppCategory {
  for (const [re, cat] of CATEGORY_HINTS) if (re.test(id)) return cat;
  return 'OTHER';
}
