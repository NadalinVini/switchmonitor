import AsyncStorage from '@react-native-async-storage/async-storage';
import { bridgeConfigured, loadBridge } from './macBridge';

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

const LAST_WAKE_KEY = 'switchmonitor/lastWakeMs';

/** Último tempo medido entre tocar em "Ligar o PC" e o PC responder; null se nunca medido. */
export async function loadLastWakeMs(): Promise<number | null> {
  try {
    const n = Number(await AsyncStorage.getItem(LAST_WAKE_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export async function saveLastWakeMs(ms: number): Promise<void> {
  await AsyncStorage.setItem(LAST_WAKE_KEY, String(ms)).catch(() => {});
}

/**
 * Há sinal de que "Ligar o PC" foi configurado: a ponte preenchida, outro nome de atalho ou uma vez que já deu certo.
 * O app não consegue perguntar ao iPhone se o atalho existe: false só faz a tela explicar como configurar, sem travar o botão.
 */
export async function wakeConfigured(): Promise<boolean> {
  if (bridgeConfigured(await loadBridge())) return true;
  return (await loadWakeShortcutName()) !== DEFAULT_WAKE_SHORTCUT || (await loadLastWakeMs()) !== null;
}

export function wakeShortcutUrl(name: string): string {
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent(name);
}
