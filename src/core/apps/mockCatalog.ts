import type { AppCatalog, InstalledApp } from './catalog';
import { isEssentialApp } from './catalog';
import type { AppCategory } from '../types';

/**
 * DEVELOPMENT SIMULATOR DATA. These are not the apps on this device.
 * The UI labels every list built from this catalog as simulated.
 */
const MOCK_APPS: [string, string, AppCategory][] = [
  ['com.instagram.android', 'Instagram', 'SOCIAL_MEDIA'],
  ['com.facebook.katana', 'Facebook', 'SOCIAL_MEDIA'],
  ['com.twitter.android', 'X', 'SOCIAL_MEDIA'],
  ['com.snapchat.android', 'Snapchat', 'SOCIAL_MEDIA'],
  ['com.reddit.frontpage', 'Reddit', 'SOCIAL_MEDIA'],
  ['com.linkedin.android', 'LinkedIn', 'SOCIAL_MEDIA'],
  ['com.pinterest', 'Pinterest', 'SOCIAL_MEDIA'],
  ['com.instagram.barcelona', 'Threads', 'SOCIAL_MEDIA'],
  ['com.google.android.youtube', 'YouTube', 'VIDEO_ENTERTAINMENT'],
  ['com.netflix.mediaclient', 'Netflix', 'VIDEO_ENTERTAINMENT'],
  ['in.startv.hotstar', 'JioHotstar', 'VIDEO_ENTERTAINMENT'],
  ['com.spotify.music', 'Spotify', 'VIDEO_ENTERTAINMENT'],
  ['com.amazon.avod.thirdpartyclient', 'Prime Video', 'VIDEO_ENTERTAINMENT'],
  ['com.supercell.clashofclans', 'Clash of Clans', 'GAMES'],
  ['com.pubg.imobile', 'BGMI', 'GAMES'],
  ['com.king.candycrushsaga', 'Candy Crush Saga', 'GAMES'],
  ['com.chess', 'Chess.com', 'GAMES'],
  ['in.amazon.mShop.android.shopping', 'Amazon Shopping', 'SHOPPING'],
  ['com.flipkart.android', 'Flipkart', 'SHOPPING'],
  ['com.myntra.android', 'Myntra', 'SHOPPING'],
  ['in.swiggy.android', 'Swiggy', 'SHOPPING'],
  ['com.application.zomato', 'Zomato', 'SHOPPING'],
  ['com.android.chrome', 'Chrome', 'BROWSERS'],
  ['org.mozilla.firefox', 'Firefox', 'BROWSERS'],
  ['com.brave.browser', 'Brave', 'BROWSERS'],
  ['com.whatsapp', 'WhatsApp', 'COMMUNICATION'],
  ['org.telegram.messenger', 'Telegram', 'COMMUNICATION'],
  ['com.google.android.gm', 'Gmail', 'COMMUNICATION'],
  ['com.slack', 'Slack', 'COMMUNICATION'],
  ['com.discord', 'Discord', 'COMMUNICATION'],
  ['com.google.android.apps.messaging', 'Messages', 'COMMUNICATION'],
  ['com.google.android.apps.docs', 'Google Drive', 'PRODUCTIVITY'],
  ['notion.id', 'Notion', 'PRODUCTIVITY'],
  ['com.google.android.calendar', 'Calendar', 'PRODUCTIVITY'],
  ['com.google.android.keep', 'Keep Notes', 'PRODUCTIVITY'],
  ['com.duolingo', 'Duolingo', 'EDUCATION'],
  ['com.byjus.thelearningapp', "BYJU'S", 'EDUCATION'],
  ['org.khanacademy.android', 'Khan Academy', 'EDUCATION'],
  ['com.amazon.kindle', 'Kindle', 'EDUCATION'],
  ['com.google.android.apps.maps', 'Maps', 'OTHER'],
  ['com.phonepe.app', 'PhonePe', 'OTHER'],
  ['com.google.android.apps.photos', 'Photos', 'OTHER'],
  ['com.google.android.dialer', 'Phone', 'COMMUNICATION'],
  ['com.android.settings', 'Settings', 'OTHER'],
];

export const MOCK_INSTALLED_APPS: InstalledApp[] = MOCK_APPS.map(([pkg, name, category]) => ({
  key: pkg,
  packageName: pkg,
  bundleId: null,
  appToken: null,
  name,
  category,
  iconUri: null,
  isEssential: isEssentialApp({ packageName: pkg }),
}));

export class MockAppCatalog implements AppCatalog {
  readonly discoveryMode = 'MOCK' as const;
  readonly isMock = true;
  constructor(private readonly delayMs = 0) {}
  async listInstalledApps(): Promise<InstalledApp[]> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    return MOCK_INSTALLED_APPS;
  }
}
