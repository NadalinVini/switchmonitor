export type ComputerKind = 'windows' | 'mac';

/** Um computador cadastrado no app. `agentUrl` vazio = ainda sem agente instalado. */
export interface Computer {
  id: string;
  name: string;
  kind: ComputerKind;
  agentUrl: string;
  token: string;
  /** Id do agente (vem do QR code); reconhece o mesmo PC ao parear de novo. */
  agentId?: string;
  /** Nome do computador na rede (vem do QR ou de GET /health); o app tenta `<hostname>.local` se o IP mudar. */
  hostname?: string;
}

/** Uma troca feita pelo app, guardada em Configurações → Histórico. */
export interface HistoryEntry {
  at: number;
  computerId: string;
  computerName: string;
  outcomes: {
    monitorId: string;
    model: string;
    status: 'ok' | 'fail' | 'skip';
    via?: string;
    message?: string;
  }[];
}

/** Monitor conhecido + qual código de entrada (VCP 0x60) leva a cada computador. */
export interface MonitorConfig {
  id: string;
  model: string;
  supportedInputs: number[];
  /** computerId -> código MCCS (ex.: 15 = DP1, 17 = HDMI1); null = sem entrada para esse computador. */
  inputs: Record<string, number | null | undefined>;
}

export interface PersistedState {
  version: 1;
  computers: Computer[];
  monitors: MonitorConfig[];
  history?: HistoryEntry[];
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
  id?: string;
  name: string;
  os: string;
  hostname: string;
  /** IP atual do agente na LAN (agentes antigos não mandam). */
  address?: string | null;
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
