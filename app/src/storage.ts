import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistedState } from './types';

const KEY = 'switchmonitor/state/v1';

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Cadastro inicial vazio: os computadores entram pelo QR code do launcher. */
export function defaultState(): PersistedState {
  return { version: 1, computers: [], monitors: [], history: [] };
}

export async function loadState(): Promise<PersistedState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as PersistedState;
    return parsed?.version === 1 ? parsed : defaultState();
  } catch {
    return defaultState();
  }
}

export async function saveState(state: PersistedState): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
}
