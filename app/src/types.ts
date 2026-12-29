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

/** Formato do app até a v0.2 (só para a migração): monitor conhecido + qual código de entrada (VCP 0x60) leva a cada computador. */
export interface MonitorConfig {
  id: string;
  model: string;
  supportedInputs: number[];
  /** computerId -> código MCCS (ex.: 15 = DP1, 17 = HDMI1); null = sem entrada para esse computador. */
  inputs: Record<string, number | null | undefined>;
}

/**
 * Formato do app até a v0.2 (só para a migração). Modo de um computador Windows: quais telas ficam ligadas na área de trabalho e qual a saída de áudio
 * padrão (ex.: "Só a TV" = só a TV ligada e o som saindo por ela). Os nomes ficam guardados para
 * aparecerem mesmo com a tela ou o dispositivo desligado.
 */
export interface DisplayMode {
  id: string;
  name: string;
  computerId: string;
  displays: { id: string; name: string }[];
  /** Tela principal (a primeira, se não escolher). */
  primaryId?: string | null;
  /** null = não mexe no áudio. */
  audio?: { id: string; name: string } | null;
}

/** O que o app guardava no celular até a v0.2 (só para a migração: storage.ts converte para o formato v2). */
export interface LegacyStateV1 {
  version: 1;
  computers: Computer[];
  monitors: MonitorConfig[];
  history?: HistoryEntry[];
  modes?: DisplayMode[];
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

/** GET /health: pública, então só diz quem é. `nonce` e `proof` vêm quando o pedido leva um desafio (v0.11.0). */
export interface AgentHealth {
  id: string;
  os: string;
  version: string;
  api?: number;
  nonce?: string;
  proof?: string;
}

/** GET /info: com autorização. */
export interface AgentInfo {
  id: string;
  name: string;
  os: string;
  hostname: string;
  /** IP atual do agente na LAN; null sem rede. */
  address?: string | null;
  version: string;
  /** Endereço MAC da placa de rede do PC (API v2). */
  mac?: string | null;
  api: number;
}

export interface SwitchResult {
  monitorId: string;
  input: number;
  ok: boolean;
  attempts: number;
  verified: boolean | null;
  error: string | null;
}

/** GET /displays: telas conectadas ao PC, ligadas ou não na área de trabalho. */
export interface AgentDisplay {
  id: string;
  name: string;
  manufacturer: string;
  connection: string;
  active: boolean;
  primary: boolean;
}

/** GET /audio: saídas de áudio do Windows. */
export interface AgentAudioDevice {
  id: string;
  name: string;
  state: 'active' | 'unplugged';
  isDefault: boolean;
}

export interface ModeResult {
  ok: boolean;
  displays: { ok: boolean; error: string | null; active: string[]; primary: string | null } | null;
  /** `deviceId`: a saída usada de fato (o agente acha pelo nome se o id salvo mudou). `reason`: "not-found" | "unavailable". */
  audio: { ok: boolean; error: string | null; deviceId: string; name: string | null; reason?: string | null } | null;
}

/** Estado atual de telas e áudio de um computador, para saber qual modo está ativo (não é persistido). */
export interface ModeLive {
  displays: AgentDisplay[];
  audio: AgentAudioDevice[];
}

/** O que cada agente enxerga agora (não é persistido). */
export interface LiveSighting {
  computerId: string;
  monitor: AgentMonitor;
}

export type LiveView = Record<string, LiveSighting[]>;

// ---- API v2 (agente 0.5.0 em diante): cadastro guardado no PC ----

/** O que o modo faz com o Big Picture (Steam ou Hydra). */
export type BigPictureAction = 'open' | 'close';

/** O que o modo faz com a TV: ligar na entrada do PC (no começo) ou desligar (no fim). */
export type TvAction = 'on' | 'off';

/** GET /tv: a TV conectada ao PC. `input`: HDMI que vale (o escolhido ou o detectado). `reachable`: ligada e respondendo. */
export interface TvStatus {
  paired: boolean;
  name: string | null;
  input: number | null;
  detectedInput: number | null;
  reachable: boolean | null;
  /** A TV não aceita mais a conexão guardada: é preciso conectar de novo. */
  needsPairing: boolean;
  /** Agente 0.12.0 em diante. */
  id?: string | null;
  /** A tela dela no Windows. */
  displayId?: string | null;
}

export interface TvFound {
  id: string;
  name: string;
}

export interface TvPowerResult {
  status: 'ok' | 'fail' | 'skip';
  message: string | null;
}

export interface NamedRef {
  id: string;
  name: string;
}

export interface SetupComputer {
  id: string;
  name: string;
  kind: ComputerKind;
}

/** inputs: computerId -> código MCCS; null = nenhuma entrada para aquele computador. */
export interface SetupMonitor {
  id: string;
  model: string;
  supportedInputs: number[];
  inputs: Record<string, number | null>;
}

/** Modo guardado no PC. Campo null (ou monitor fora de `desk`) = não mexer. `id` vazio = modo novo (o PC cria o id). */
export interface Mode {
  id: string;
  name: string;
  computerId: string;
  desk: Record<string, string>;
  screens: { on: NamedRef[]; primary: string | null } | null;
  audio: NamedRef[] | null;
  steam: BigPictureAction | null;
  /** Big Picture do Hydra (agente 0.9.0 em diante). Ausente num agente antigo, que ignora o campo. */
  hydra?: BigPictureAction | null;
  /** TV (agente 0.10.0 em diante). Ausente num agente antigo, que ignora o campo. */
  tv?: TvAction | null;
  /** Com mais de uma TV (agente 0.12.0 em diante): id da TV -> ação. Preenchido, vale no lugar de `tv`. */
  tvs?: Record<string, TvAction> | null;
  /** Tecla de atalho global no PC, no formato canônico ("Ctrl+Alt+Shift+1", "F13"); null = sem tecla. */
  hotkey: string | null;
}

/** Regras de energia do PC (agente 0.7.0 em diante). Ausente/null num agente antigo = padrão (true, null). */
export interface PowerSettings {
  /** Ao desligar o PC, passa os monitores que estavam no Windows para o Mac. */
  deskToMacOnShutdown: boolean;
  /** Tecla global que desliga o PC (dois toques em até 3 s); null = sem tecla. */
  shutdownHotkey: string | null;
}

export interface Setup {
  version: number;
  revision: number;
  computers: SetupComputer[];
  monitors: SetupMonitor[];
  modes: Mode[];
  power?: PowerSettings | null;
}

export interface SetupResponse {
  initialized: boolean;
  setup: Setup;
}

export interface StepResult {
  kind: 'screens' | 'input' | 'audio' | 'steam' | 'hydra' | 'tv';
  label: string;
  status: 'ok' | 'fail' | 'skip';
  message: string | null;
  reason: string | null;
}

export interface ModeRunResult {
  at: string;
  origin: string;
  modeId: string;
  modeName: string;
  ok: boolean;
  locked: boolean;
  error: string | null;
  steps: StepResult[];
}

/** GET /status: o que o PC enxerga agora. */
export interface AgentStatus {
  locked: boolean;
  activeModes: string[];
  displays: AgentDisplay[] | null;
  displaysError: string | null;
  audio: AgentAudioDevice[] | null;
  monitors: AgentMonitor[];
  /** Estado do registro de cada tecla de atalho (agente 0.6.0 em diante). */
  hotkeys?: { modeId: string; hotkey: string; registered: boolean; error: string | null }[];
  /** Última entrada que o PC mandou a cada monitor, com sucesso (agente 0.8.0 em diante). `at` em ISO 8601. */
  desk?: { monitorId: string; input: number; at: string }[];
}

/** Corpo de POST /setup/import: o cadastro do app antigo, sem endereços nem tokens. */
export interface LegacyImport {
  selfLocalId: string;
  computers: { id: string; name: string; kind: ComputerKind }[];
  monitors: MonitorConfig[];
  modes: DisplayMode[];
}
