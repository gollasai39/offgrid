import type { AppSelection, ModeType } from './types';

export interface ModeTemplate {
  key: string;
  name: string;
  description: string;
  modeType: ModeType;
  icon: string;
  colour: string;
  allowAllWebsites: boolean;
  /** Suggested Android packages; only those installed on the device are pre-selected. */
  suggestedApps: AppSelection[];
  suggestedWebsites: string[];
}

const SOCIAL: AppSelection[] = [
  { packageName: 'com.instagram.android', applicationName: 'Instagram', category: 'SOCIAL_MEDIA' },
  { packageName: 'com.facebook.katana', applicationName: 'Facebook', category: 'SOCIAL_MEDIA' },
  { packageName: 'com.twitter.android', applicationName: 'X', category: 'SOCIAL_MEDIA' },
  { packageName: 'com.snapchat.android', applicationName: 'Snapchat', category: 'SOCIAL_MEDIA' },
  { packageName: 'com.reddit.frontpage', applicationName: 'Reddit', category: 'SOCIAL_MEDIA' },
];
const VIDEO: AppSelection[] = [
  { packageName: 'com.google.android.youtube', applicationName: 'YouTube', category: 'VIDEO_ENTERTAINMENT' },
  { packageName: 'com.netflix.mediaclient', applicationName: 'Netflix', category: 'VIDEO_ENTERTAINMENT' },
  { packageName: 'in.startv.hotstar', applicationName: 'JioHotstar', category: 'VIDEO_ENTERTAINMENT' },
];
const SOCIAL_SITES = ['instagram.com', 'facebook.com', 'x.com', 'reddit.com', 'snapchat.com'];

/** Initial templates. They are read-only; using one creates a user mode. */
export const MODE_TEMPLATES: ModeTemplate[] = [
  {
    key: 'study',
    name: 'Study Mode',
    description: 'Block social media, video and games while you study.',
    modeType: 'BLOCK',
    icon: 'school',
    colour: '#4F7DF3',
    allowAllWebsites: false,
    suggestedApps: [...SOCIAL, ...VIDEO],
    suggestedWebsites: [...SOCIAL_SITES, 'youtube.com', 'netflix.com'],
  },
  {
    key: 'work',
    name: 'Work Mode',
    description: 'Keep work tools open and distractions closed.',
    modeType: 'BLOCK',
    icon: 'briefcase',
    colour: '#0F9D8A',
    allowAllWebsites: false,
    suggestedApps: [...SOCIAL, ...VIDEO.slice(0, 2)],
    suggestedWebsites: [...SOCIAL_SITES, 'youtube.com'],
  },
  {
    key: 'sleep',
    name: 'Sleep Mode',
    description: 'Only calls, alarms and essentials stay available.',
    modeType: 'ALLOW',
    icon: 'moon',
    colour: '#6C5CE7',
    allowAllWebsites: false,
    suggestedApps: [],
    suggestedWebsites: [],
  },
  {
    key: 'family',
    name: 'Family Time',
    description: 'Stay reachable on WhatsApp and calls; everything else waits.',
    modeType: 'ALLOW',
    icon: 'people',
    colour: '#F2994A',
    allowAllWebsites: false,
    suggestedApps: [{ packageName: 'com.whatsapp', applicationName: 'WhatsApp', category: 'COMMUNICATION' }],
    suggestedWebsites: [],
  },
  {
    key: 'social_detox',
    name: 'Social Media Detox',
    description: 'A break from every social feed, in apps and in the browser.',
    modeType: 'BLOCK',
    icon: 'leaf',
    colour: '#27AE60',
    allowAllWebsites: false,
    suggestedApps: SOCIAL,
    suggestedWebsites: SOCIAL_SITES,
  },
  {
    key: 'gym',
    name: 'Gym Mode',
    description: 'Music and fitness apps only.',
    modeType: 'ALLOW',
    icon: 'barbell',
    colour: '#EB5757',
    allowAllWebsites: false,
    suggestedApps: [{ packageName: 'com.spotify.music', applicationName: 'Spotify', category: 'VIDEO_ENTERTAINMENT' }],
    suggestedWebsites: [],
  },
  {
    key: 'reading',
    name: 'Reading Mode',
    description: 'Just your books.',
    modeType: 'ALLOW',
    icon: 'book',
    colour: '#B7791F',
    allowAllWebsites: false,
    suggestedApps: [{ packageName: 'com.amazon.kindle', applicationName: 'Kindle', category: 'EDUCATION' }],
    suggestedWebsites: [],
  },
  {
    key: 'custom',
    name: 'Custom Mode',
    description: 'Start from a blank mode.',
    modeType: 'BLOCK',
    icon: 'options',
    colour: '#64748B',
    allowAllWebsites: false,
    suggestedApps: [],
    suggestedWebsites: [],
  },
];

export const MODE_ICONS = [
  'school', 'briefcase', 'moon', 'people', 'leaf', 'barbell', 'book', 'options',
  'cafe', 'code-slash', 'musical-notes', 'airplane', 'heart', 'bulb', 'flame', 'game-controller',
];

export const MODE_COLOURS = [
  '#4F7DF3', '#0F9D8A', '#6C5CE7', '#F2994A', '#27AE60', '#EB5757',
  '#B7791F', '#64748B', '#D946EF', '#0EA5E9', '#F43F5E', '#111827',
];

export function findTemplate(key: string): ModeTemplate | undefined {
  return MODE_TEMPLATES.find((t) => t.key === key);
}
