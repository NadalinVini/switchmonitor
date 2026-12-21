import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Computer, DisplayMode, LegacyStateV1, MonitorConfig } from './types';

/** A chave não muda com o formato: o campo `version` separa o v1 (até a v0.2 do app) do v2. */
const KEY = 'switchmonitor/state/v1';

/** O cadastro que o app guardava até a v0.2, à espera de ir para o PC (POST /setup/import). */
export interface LegacyState {
  computers: Computer[];
  monitors: MonitorConfig[];
  modes: DisplayMode[];
}

/**
 * O que fica no celular desde a v0.3: só os pareamentos. Computadores, monitores e modos ficam no PC.
 * `legacy`: o cadastro antigo, até a primeira leitura do cadastro do PC; depois, null.
 */
export interface PersistedState {
  version: 2;
  agents: Computer[];
  legacy: LegacyState | null;
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** Sem pareamentos: os computadores entram pelo QR code do launcher. */
export function defaultState(): PersistedState {
  return { version: 2, agents: [], legacy: null };
}

/**
 * v1 -> v2: os computadores com agente viram os pareamentos (com o mesmo id, que a importação usa como `selfLocalId`).
 * O resto do cadastro fica em `legacy` para ir ao PC. O histórico local é descartado: agora ele vem do PC.
 */
function fromV1(v1: LegacyStateV1): PersistedState {
  const computers = v1.computers ?? [];
  const monitors = v1.monitors ?? [];
  const modes = v1.modes ?? [];
  const hasAgent = (c: Computer) => !!(c.agentUrl ?? '').trim();
  const agents = computers.filter(hasAgent);
  const pending = monitors.length > 0 || modes.length > 0 || computers.some((c) => !hasAgent(c));
  return { version: 2, agents, legacy: pending ? { computers, monitors, modes } : null };
}

export async function loadState(): Promise<PersistedState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as PersistedState | LegacyStateV1 | null;
    if (parsed?.version === 2) {
      return { version: 2, agents: Array.isArray(parsed.agents) ? parsed.agents : [], legacy: parsed.legacy ?? null };
    }
    if (parsed?.version === 1) return fromV1(parsed);
    return defaultState();
  } catch {
    return defaultState();
  }
}

export async function saveState(state: PersistedState): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
}
