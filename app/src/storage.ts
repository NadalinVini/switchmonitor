import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistedState } from './types';

const KEY = 'switchmonitor/state/v1';

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Cadastro inicial: o setup do projeto (ver CLAUDE.md). Tudo é editável no app. */
export function defaultState(): PersistedState {
  return {
    version: 1,
    computers: [
      { id: 'pc', name: 'PC', kind: 'windows', agentUrl: 'http://192.168.1.27:7480', token: '' },
      { id: 'mac', name: 'Mac mini M4', kind: 'mac', agentUrl: '', token: '' },
    ],
    monitors: [],
  };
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
