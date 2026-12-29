import { sign } from './auth';
import { isDemo } from './demo/montar';
import { demoPc } from './demo/pc';
import { identify, takeNonce, type Identity } from './identity';
import type {
  AgentAudioDevice,
  AgentInfo,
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

  /** True quando o SwitchMonitor do PC é antigo demais para este app. */
  readonly outdated: boolean;

  constructor(message: string, status: number | null = null, timedOut = false, outdated = false) {
    super(message);
    this.name = 'AgentError';
    this.status = status;
    this.timedOut = timedOut;
    this.outdated = outdated;
  }
}

function baseUrl(computer: Computer): string {
  return computer.agentUrl.trim().replace(/\/+$/, '');
}

const HANDSHAKE_TIMEOUT_MS = 4000;

/** Confere que quem está no endereço é o PC pareado e devolve o nonce do próximo pedido. Senão, falha sem mandar nada. */
async function nonceFor(computer: Computer): Promise<string> {
  const saved = takeNonce(computer);
  if (saved) return saved;
  const who = await identify(computer, HANDSHAKE_TIMEOUT_MS);
  if (who?.kind === 'ok' && who.health.nonce) return who.health.nonce;
  throw identityError(computer, who);
}

/** As duas falhas mais comuns, com o que fazer. */
export const unreachable = (c: Pick<Computer, 'name'>) => `Não consegui falar com ${c.name}. Veja se ele está ligado e na mesma rede do celular.`;
const notRecognized = (c: Pick<Computer, 'name'>) => `${c.name} não reconhece este celular. Escaneie o QR code de novo em Ajustes → Computadores.`;

/** Por que o app não fala com quem respondeu naquele endereço. */
export function identityError(computer: Pick<Computer, 'name'>, who: Identity | null): AgentError {
  if (who?.kind === 'refused') return new AgentError(notRecognized(computer), 401);
  if (who?.kind === 'other') return new AgentError(`Outro aparelho respondeu no endereço de ${computer.name}. Escaneie o QR code dele de novo em Ajustes → Computadores.`);
  if (who?.kind === 'outdated')
    return new AgentError(`O SwitchMonitor do PC está desatualizado (v${who.health.version}). Baixe o novo: veja como em Ajustes → Perguntas frequentes.`, null, false, true);
  return new AgentError(unreachable(computer));
}

/** Na demonstração, quem responde é o PC de mentira (demo/pc.ts): nenhum pedido chega à rede. */
async function demoRequest<T>(computer: Computer, path: string, init: RequestInit): Promise<T> {
  const reply = await demoPc()?.handle(init.method ?? 'GET', path, typeof init.body === 'string' ? init.body : undefined);
  if (!reply) throw new AgentError(unreachable(computer));
  if (reply.status !== 200) throw new AgentError(`${computer.name}: ${(reply.body as { error: string }).error}`, reply.status);
  return reply.body as T;
}

async function request<T>(computer: Computer, path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<T> {
  if (!computer.agentUrl.trim()) throw new AgentError(`Falta parear ${computer.name}. Escaneie o QR code dele em Ajustes → Computadores.`);
  if (isDemo(computer)) return demoRequest<T>(computer, path, init);
  const nonce = await nonceFor(computer);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(baseUrl(computer) + path, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Switch-Auth': `${nonce} ${sign(computer.token.trim(), init.method ?? 'GET', path, nonce, typeof init.body === 'string' ? init.body : '')}`,
        ...(init.headers ?? {}),
      },
    });
    if (res.status === 401) throw new AgentError(notRecognized(computer), 401);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new AgentError(body?.error ? `${computer.name}: ${body.error}` : `${computer.name} teve um erro (código ${res.status}). Tente de novo ou fale com o suporte.`, res.status);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof AgentError) throw e;
    if (e instanceof Error && e.name === 'AbortError') throw new AgentError(`${computer.name} demorou para responder. Tente de novo.`, null, true);
    throw new AgentError(unreachable(computer));
  } finally {
    clearTimeout(timer);
  }
}

const tvPath = (id?: string | null) => (id ? `/tvs/${encodeURIComponent(id)}` : '/tv');

export const agent = {
  /** Nome, IP e MAC do PC. */
  info: (c: Computer) => request<AgentInfo>(c, '/info'),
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
  /** Todas as TVs conectadas (agente 0.12.0 em diante; antes, 404). */
  tvs: (c: Computer) => request<TvStatus[]>(c, '/tvs', {}, 15000),
  // Sem `id`, as rotas de uma TV só, que valem para a primeira e existem desde o agente 0.10.0.
  /** `input` null = volta à entrada que a TV informa. */
  tvInput: (c: Computer, input: number | null, id?: string | null) => request<TvStatus>(c, `${tvPath(id)}/input`, { method: 'PUT', body: JSON.stringify({ input }) }, 10000),
  tvPower: (c: Computer, action: TvAction, id?: string | null) =>
    request<TvPowerResult>(c, `${tvPath(id)}/power`, { method: 'POST', body: JSON.stringify({ action }) }, 40000),
  tvForget: (c: Computer, id?: string | null) => request<unknown>(c, tvPath(id), { method: 'DELETE' }),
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
