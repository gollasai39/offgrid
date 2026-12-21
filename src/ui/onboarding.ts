import AsyncStorage from '@react-native-async-storage/async-storage';

/** Device-local flag: has this person seen the first-run permissions screen? */
const KEY = 'offgrid.onboarding.v1';

export async function hasOnboarded(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === 'done';
  } catch {
    return true; // Never trap someone in onboarding because storage failed.
  }
}

export async function markOnboarded(): Promise<void> {
  await AsyncStorage.setItem(KEY, 'done').catch(() => undefined);
}
