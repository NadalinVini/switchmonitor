import type {
  AgentAudioDevice,
  AgentDisplay,
  AgentHealth,
  AgentMonitor,
  AgentStatus,
  Computer,
  LegacyImport,
  ModeResult,
  ModeRunResult,
  NamedRef,
  Setup,
  SetupResponse,
  SwitchResult,
} from './types';

export class AgentError extends Error {
  /** Status HTTP de uma resposta que não foi ok (401 inclusive); null em erro de rede e tempo esgotado. */
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = 'AgentError';
    this.status = status;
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
    if (e instanceof Error && e.name === 'AbortError') throw new AgentError(`${computer.name}: sem resposta (tempo esgotado)`);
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
  monitors: (c: Computer) => request<AgentMonitor[]>(c, '/monitors', {}, 15000),
  /**
   * `restoreDisplay`: se um modo desligou o monitor no Windows, o agente liga a tela para o DDC funcionar e,
   * com isto em true, desliga de novo depois. Ligar e esperar o DDC voltar pode levar ~15 s.
   */
  setInput: (c: Computer, monitorId: string, input: number, restoreDisplay = false) =>
    request<SwitchResult>(c, `/monitors/${encodeURIComponent(monitorId)}/input`, {
      method: 'POST',
      body: JSON.stringify({ input, restoreDisplay }),
    }, 30000),
  /** Reinício limpo do PC (shutdown /r /f em 5 s). */
  restart: (c: Computer) => request<{ ok: boolean; error: string | null }>(c, '/power/restart', { method: 'POST' }, 10000),
  displays: (c: Computer) => request<AgentDisplay[]>(c, '/displays', {}, 8000),
  audio: (c: Computer) => request<AgentAudioDevice[]>(c, '/audio', {}, 8000),
  /** Liga as telas pedidas, desliga as outras e define o áudio. Pode levar ~10 s (espera a saída HDMI aparecer). */
  /** Sem `displays`, só troca o áudio. `audioDeviceName` acha a saída se o id salvo mudou. */
  applyMode: (c: Computer, body: { displays?: string[]; primary?: string | null; audioDeviceId?: string | null; audioDeviceName?: string | null }) =>
    request<ModeResult>(c, '/mode', { method: 'POST', body: JSON.stringify(body) }, 25000),
  setup: (c: Computer) => request<SetupResponse>(c, '/setup', {}, 15000),
  putSetup: (c: Computer, setup: Setup) =>
    request<SetupResponse>(c, '/setup', { method: 'PUT', body: JSON.stringify(setup) }, 15000),
  importSetup: (c: Computer, body: LegacyImport) =>
    request<SetupResponse>(c, '/setup/import', { method: 'POST', body: JSON.stringify(body) }, 20000),
  status: (c: Computer) => request<AgentStatus>(c, '/status', {}, 15000),
  /** Aplica o modo inteiro no PC. Até ~25 s do modo, mais a fila de pedidos. */
  runMode: (c: Computer, modeId: string, origin = 'app') =>
    request<ModeRunResult>(
      c,
      `/modes/${encodeURIComponent(modeId)}/apply?origin=${encodeURIComponent(origin)}`,
      { method: 'POST' },
      60000,
    ),
  history: (c: Computer) => request<ModeRunResult[]>(c, '/history', {}, 8000),
  setAudio: (c: Computer, device: NamedRef) =>
    request<ModeResult>(
      c,
      '/mode',
      { method: 'POST', body: JSON.stringify({ audioDeviceId: device.id, audioDeviceName: device.name }) },
      25000,
    ),
};
