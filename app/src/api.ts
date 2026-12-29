import type {
  AgentAudioDevice,
  AgentHealth,
  AgentStatus,
  Computer,
  LegacyImport,
  ModeResult,
  ModeRunResult,
  NamedRef,
  Setup,
  SetupResponse,
  TvAction,
  TvFound,
  TvPowerResult,
  TvStatus,
} from './types';

/** Resposta de POST /monitors/{id}/input. */
export interface InputResult {
  monitorId: string;
  input: number;
  ok: boolean;
  attempts: number;
  verified: boolean | null;
  error: string | null;
}

export class AgentError extends Error {
  /** Status HTTP de uma resposta que não foi ok (401 inclusive); null em erro de rede e tempo esgotado. */
  readonly status: number | null;

  /** True quando o agente não respondeu a tempo (o pedido pode ter chegado mesmo assim). */
  readonly timedOut: boolean;

  constructor(message: string, status: number | null = null, timedOut = false) {
    super(message);
    this.name = 'AgentError';
    this.status = status;
    this.timedOut = timedOut;
  }
}

function baseUrl(computer: Computer): string {
  return computer.agentUrl.trim().replace(/\/+$/, '');
}

async function request<T>(computer: Computer, path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<T> {
  if (!computer.agentUrl.trim()) throw new AgentError(`${computer.name}: sem agente configurado`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(baseUrl(computer) + path, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Switch-Token': computer.token.trim(),
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 401) throw new AgentError(`${computer.name}: token inválido`, 401);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new AgentError(`${computer.name}: ${body?.error ?? `HTTP ${res.status}`}`, res.status);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof AgentError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new AgentError(`${computer.name}: sem resposta (tempo esgotado)`, null, true);
    throw new AgentError(`${computer.name}: não foi possível conectar`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /health num endereço qualquer, sem token (a rota é pública). Usado na busca do agente quando o IP muda.
 * `signal` cancela a busca inteira; devolve null em qualquer falha.
 */
export async function probeHealth(url: string, timeoutMs: number, signal?: AbortSignal): Promise<AgentHealth | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const res = await fetch(url.replace(/\/+$/, '') + '/health', { signal: controller.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as AgentHealth;
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export const agent = {
  health: (c: Computer) => request<AgentHealth>(c, '/health'),
  /** Reinício limpo do PC (shutdown /r /f em 5 s). */
  restart: (c: Computer) => request<{ ok: boolean; error: string | null }>(c, '/power/restart', { method: 'POST' }, 10000),
  /** Desliga o PC (shutdown /s /f em 5 s, depois de passar a mesa para o Mac se a regra estiver ligada). */
  shutdown: (c: Computer, origin = 'app') =>
    request<ModeRunResult>(c, `/power/shutdown?origin=${encodeURIComponent(origin)}`, { method: 'POST' }, 90000),
  audio: (c: Computer) => request<AgentAudioDevice[]>(c, '/audio', {}, 8000),
  setup: (c: Computer) => request<SetupResponse>(c, '/setup', {}, 15000),
  putSetup: (c: Computer, setup: Setup) =>
    request<SetupResponse>(c, '/setup', { method: 'PUT', body: JSON.stringify(setup) }, 15000),
  importSetup: (c: Computer, body: LegacyImport) =>
    request<SetupResponse>(c, '/setup/import', { method: 'POST', body: JSON.stringify(body) }, 20000),
  status: (c: Computer) => request<AgentStatus>(c, '/status', {}, 15000),
  /**
   * Aplica o modo inteiro no PC: uns 40 s no pior caso (mais uns 35 s se a TV demorar a ligar), mais a fila de pedidos. Sem resposta em 60 s, o app procura
   * o resultado no histórico do PC (store.tsx, applyMode).
   */
  runMode: (c: Computer, modeId: string, origin = 'app') =>
    request<ModeRunResult>(
      c,
      `/modes/${encodeURIComponent(modeId)}/apply?origin=${encodeURIComponent(origin)}`,
      { method: 'POST' },
      60000,
    ),
  /**
   * Troca a entrada de um monitor (POST /monitors/{id}/input). `restoreDisplay`: true quando a entrada leva a outro
   * computador (o PC desliga a tela dele de novo depois, se um modo a tinha desligado).
   */
  monitorInput: (c: Computer, monitorId: string, input: number, restoreDisplay: boolean) =>
    request<InputResult>(
      c,
      `/monitors/${encodeURIComponent(monitorId)}/input`,
      { method: 'POST', body: JSON.stringify({ input, restoreDisplay }) },
      25000,
    ),
  tv: (c: Computer) => request<TvStatus>(c, '/tv', {}, 10000),
  tvSearch: (c: Computer) => request<TvFound[]>(c, '/tv/search', { method: 'POST' }, 15000),
  /** Espera a pessoa aceitar na TV (o PC desiste em 60 s). */
  tvPair: (c: Computer, id: string) => request<TvStatus>(c, '/tv/pair', { method: 'POST', body: JSON.stringify({ id }) }, 70000),
  /** null = volta à entrada que a TV informa. */
  tvInput: (c: Computer, input: number | null) => request<TvStatus>(c, '/tv/input', { method: 'PUT', body: JSON.stringify({ input }) }, 10000),
  tvPower: (c: Computer, action: TvAction) =>
    request<TvPowerResult>(c, '/tv/power', { method: 'POST', body: JSON.stringify({ action }) }, 40000),
  tvForget: (c: Computer) => request<TvStatus>(c, '/tv', { method: 'DELETE' }),
  history: (c: Computer) => request<ModeRunResult[]>(c, '/history', {}, 8000),
  /** Só a saída de som padrão (POST /mode da v1, sem telas). O PC acha a saída pelo nome se o id mudou. */
  setAudio: (c: Computer, device: NamedRef) =>
    request<ModeResult>(
      c,
      '/mode',
      { method: 'POST', body: JSON.stringify({ audioDeviceId: device.id, audioDeviceName: device.name }) },
      25000,
    ),
};
