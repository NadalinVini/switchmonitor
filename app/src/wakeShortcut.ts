import AsyncStorage from '@react-native-async-storage/async-storage';

/** Ajuste só deste celular: o nome do atalho do app Atalhos que liga o PC. */
const KEY = 'switchmonitor/wakeShortcutName';
export const DEFAULT_WAKE_SHORTCUT = 'Ligar o PC';

export async function loadWakeShortcutName(): Promise<string> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw && raw.trim() ? raw.trim() : DEFAULT_WAKE_SHORTCUT;
  } catch {
    return DEFAULT_WAKE_SHORTCUT;
  }
}

export async function saveWakeShortcutName(name: string): Promise<void> {
  const clean = name.trim();
  if (!clean || clean === DEFAULT_WAKE_SHORTCUT) await AsyncStorage.removeItem(KEY);
  else await AsyncStorage.setItem(KEY, clean);
}

export function wakeShortcutUrl(name: string): string {
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent(name);
}
