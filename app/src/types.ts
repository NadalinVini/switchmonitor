export type ComputerKind = 'windows' | 'mac';

/** Um computador cadastrado no app. `agentUrl` vazio = ainda sem agente instalado. */
export interface Computer {
  id: string;
  name: string;
  kind: ComputerKind;
  agentUrl: string;
  token: string;
}

/** Monitor conhecido + qual código de entrada (VCP 0x60) leva a cada computador. */
export interface MonitorConfig {
  id: string;
  model: string;
  supportedInputs: number[];
  /** computerId -> código MCCS (ex.: 15 = DP1, 17 = HDMI1). */
  inputs: Record<string, number | undefined>;
}

export interface PersistedState {
  version: 1;
  computers: Computer[];
  monitors: MonitorConfig[];
}

/** Formato devolvido pelo agente em GET /monitors. */
export interface AgentMonitor {
  id: string;
  manufacturer: string;
  model: string;
  serial: string | null;
  connection: string;
  gdiDevice?: string;
  ddc: boolean;
  currentInput: number | null;
  supportedInputs: number[];
}

export interface AgentHealth {
  name: string;
  os: string;
  hostname: string;
  version: string;
}

export interface SwitchResult {
  monitorId: string;
  input: number;
  ok: boolean;
  attempts: number;
  verified: boolean | null;
  error: string | null;
}

/** O que cada agente enxerga agora (não é persistido). */
export interface LiveSighting {
  computerId: string;
  monitor: AgentMonitor;
}

export type LiveView = Record<string, LiveSighting[]>;
