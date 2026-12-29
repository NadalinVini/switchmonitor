import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { agent, AgentError, identityError } from './api';
import { demoComputer } from './demo/montar';
import { findAgent } from './discovery';
import { identify, keepNonce } from './identity';
import { rememberPcMac } from './macBridge';
import { audioShort, parseAt, statusAfterMode } from './modes';
import type { PairingInfo } from './pairing';
import { putAudioFirst } from './setupEdits';
import { defaultState, loadState, newId, saveState, type PersistedState } from './storage';
import type { AgentAudioDevice, AgentInfo, AgentStatus, Computer, LegacyImport, ModeRunResult, NamedRef, Setup, SetupResponse } from './types';

type RelocateResult = { kind: 'moved'; computer: Computer } | { kind: 'same' } | { kind: 'notFound' } | { kind: 'skipped' };

export interface PairResult {
  ok: boolean;
  message: string;
  /** Id local do PC quando ele acabou de entrar neste celular. */
  newAgentId?: string;
}

/** Conexão com o agente. `outdated`: agente que não prova quem é (anterior à v0.11.0). */
export type AgentLink = 'checking' | 'online' | 'searching' | 'offline' | 'outdated';

/** Um PC pareado, do jeito que as telas mostram. */
export interface AgentView {
  agent: Computer; // pareamento: id local, endereço, token, agentId
  link: AgentLink;
  error: string | null; // pt-BR, pronto para mostrar
  /** Status HTTP do erro (401, 500…): o PC respondeu, com erro. null: o PC não respondeu (ou não há erro). */
  errorStatus: number | null;
  setup: Setup | null; // último cadastro lido; fica na tela se o PC sumir
  status: AgentStatus | null;
}

/** Modo pedido pelo app que ficou sem resposta do PC, e que o histórico do PC ainda não mostra. */
export interface NoAnswer {
  agentLocalId: string;
  modeId: string;
  modeName: string;
}

interface Store {
  ready: boolean;
  views: AgentView[];
  refreshing: boolean;
  /** Carrega de novo todos os agentes: /info, cadastro (com a migração, uma vez) e estado. */
  refresh: () => Promise<void>;
  applying: { agentLocalId: string; modeId: string } | null;
  lastResult: { agentLocalId: string; result: ModeRunResult } | null;
  /** O último modo pedido ficou sem resposta do PC e sem resultado no histórico: aviso neutro, não falha. */
  noAnswer: NoAnswer | null;
  /** Aplica um modo pelo PC. Um de cada vez: um segundo pedido enquanto o primeiro aplica é ignorado. */
  applyMode: (agentLocalId: string, modeId: string) => Promise<void>;
  /** Grava no PC o cadastro mudado por `change`; se o cadastro mudou no PC (409), refaz a mudança sobre o atual uma vez. */
  editSetup: (agentLocalId: string, change: (s: Setup) => Setup) => Promise<{ ok: boolean; message: string | null }>;
  loadHistory: (agentLocalId: string) => Promise<ModeRunResult[]>;
  /** Chama uma rota da TV no PC (agent.tv…). Falha com AgentError; 404 = agente sem suporte à TV. */
  callTv: <T>(agentLocalId: string, fn: (c: Computer) => Promise<T>) => Promise<T>;
  /** O modo não conseguiu definir o som (a saída sumiu ou está desconectada): a tela abre a escolha de outra saída. */
  audioPrompt: { agentLocalId: string; modeId: string; error: string } | null;
  dismissAudioPrompt: () => void;
  /** Saídas de som que o PC tem agora (falha se o agente não responder). */
  listAudio: (agentLocalId: string) => Promise<AgentAudioDevice[]>;
  /** Define a saída de som padrão do PC; com `modeId`, ela também vira a primeira da lista daquele modo. */
  chooseAudio: (agentLocalId: string, device: NamedRef, modeId: string | null) => Promise<{ ok: boolean; message: string }>;
  /** Reinício limpo do PC (programas abertos são fechados sem salvar). Para quando o vídeo trava. */
  restartComputer: (agentLocalId: string) => Promise<{ ok: boolean; message: string }>;
  /** Desliga o PC pelo agente (origem `app`); o PC passa a mesa para o Mac antes, se a regra estiver ligada. */
  shutdownComputer: (agentLocalId: string) => Promise<{ ok: boolean; message: string }>;
  pairComputer: (info: PairingInfo) => Promise<PairResult>;
  /** Tira só o pareamento deste celular. O cadastro continua no PC. */
  /** Mesa: manda todos os monitores do cadastro que têm entrada para `computerId` para esse computador (códigos explícitos). */
  switchDesk: (agentLocalId: string, computerId: string) => Promise<{ ok: boolean; message: string | null }>;
  /** Um monitor só para `computerId`. */
  switchMonitor: (agentLocalId: string, monitorId: string, computerId: string) => Promise<{ ok: boolean; message: string | null }>;
  forgetAgent: (agentLocalId: string) => void;
  resetAll: () => void;
}

const Ctx = createContext<Store | null>(null);

/** Depois de uma busca sem sucesso, espera isto antes de varrer a rede de novo para o mesmo computador. */
const SEARCH_COOLDOWN_MS = 60_000;
/** Conferência rápida do endereço salvo antes de cada chamada (na LAN, o agente responde em milissegundos). */
const HEALTH_TIMEOUT_MS = 2500;
/** Leitura periódica do estado (modos ativos, telas, entradas) com o app aberto. */
const STATUS_POLL_MS = 15000;
/** Na demonstração não há rede nem DDC para poupar: desligar o PC aparece logo. */
const DEMO_POLL_MS = 2000;
/** Depois de aplicar um modo, relê o estado mais uma vez: a leitura DDC de uma tela que acabou de ligar demora. */
const STATUS_REREAD_MS = 4000;
/**
 * Modo sem resposta do PC: uma aplicação do mesmo modo no histórico do PC, terminada até esta folga antes do toque,
 * vale como o resultado do toque (a folga cobre a diferença entre os relógios do celular e do PC).
 */
const HISTORY_MATCH_MS = 30_000;

/** O que o app sabe de um agente agora (não é persistido). */
interface AgentRuntime {
  /** Alguma leitura já terminou, com ou sem erro: o agente sai de "conectando…". */
  checked: boolean;
  outdated: boolean;
  error: string | null;
  /** AgentError.status do último erro: o status HTTP se o PC respondeu com erro; null se não respondeu. */
  errorStatus: number | null;
  setup: Setup | null;
  status: AgentStatus | null;
}

const EMPTY_RUNTIME: AgentRuntime = { checked: false, outdated: false, error: null, errorStatus: null, setup: null, status: null };

/** Status HTTP de um erro do agente; null em tempo esgotado, falha de conexão ou erro que não é do agente. */
const httpStatus = (e: unknown): number | null => (e instanceof AgentError ? e.status : null);

function linkOf(r: AgentRuntime, searching: boolean): AgentLink {
  if (r.outdated) return 'outdated';
  if (r.error) return searching ? 'searching' : 'offline';
  return r.checked ? 'online' : 'checking';
}

/** Numera os pedidos de uma leitura (`setup:<id>`, `status:<id>`): só a resposta do pedido mais recente é guardada. */
function nextTicket(tickets: Record<string, number>, key: string): number {
  tickets[key] = (tickets[key] ?? 0) + 1;
  return tickets[key];
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}

/** `demo`: usa só o PC de mentira e não grava nada nos pareamentos. Muda junto com a `key`, então vale por toda a vida do provider. */
export function StoreProvider({ demo = false, children }: { demo?: boolean; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [persisted, setPersisted] = useState<PersistedState>(defaultState());
  const [runtime, setRuntime] = useState<Record<string, AgentRuntime>>({});
  /** Agentes sendo procurados na rede (o endereço salvo parou de responder). */
  const [locating, setLocating] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [applying, setApplying] = useState<Store['applying']>(null);
  const [lastResult, setLastResult] = useState<Store['lastResult']>(null);
  const [noAnswer, setNoAnswer] = useState<NoAnswer | null>(null);
  const [audioPrompt, setAudioPrompt] = useState<Store['audioPrompt']>(null);

  const persistedRef = useRef(persisted);
  const runtimeRef = useRef(runtime);
  const applyingRef = useRef<Store['applying']>(null);
  const noAnswerRef = useRef<NoAnswer | null>(null);
  const searches = useRef<Record<string, Promise<RelocateResult>>>({});
  const lastFailedSearch = useRef<Record<string, number>>({});
  const refreshAfterMove = useRef<() => void>(() => {});
  /** Carga completa em andamento por agente, com o pareamento (endereço e token) que ela usa. */
  const loads = useRef<Record<string, { agent: Computer; promise: Promise<void> }>>({});
  /** Leituras de /status em andamento por agente. */
  const reads = useRef<Record<string, number>>({});
  const tickets = useRef<Record<string, number>>({});
  const refreshCount = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    let cancelled = false;
    const load = demo ? Promise.resolve<PersistedState>({ version: 2, agents: [demoComputer], legacy: null }) : loadState();
    load.then((s) => {
      if (cancelled) return;
      persistedRef.current = s;
      setPersisted(s);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [demo]);

  // Esperas pendentes (a releitura depois de um modo) não disparam depois que o provider sai da tela.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const t of pending) clearTimeout(t);
      pending.clear();
    };
  }, []);

  const later = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          timers.current.delete(t);
          resolve();
        }, ms);
        timers.current.add(t);
      }),
    [],
  );

  /** Muda o que fica no celular, de forma síncrona para quem lê persistedRef logo em seguida, e salva. */
  const update = useCallback((fn: (s: PersistedState) => PersistedState) => {
    const next = fn(persistedRef.current);
    persistedRef.current = next;
    setPersisted(next);
    if (!demo) saveState(next).catch(() => {});
  }, [demo]);

  /** Muda o que se sabe de um agente ainda pareado, de forma síncrona para quem lê runtimeRef logo em seguida. */
  const patchRuntime = useCallback((id: string, patch: Partial<AgentRuntime>) => {
    if (!persistedRef.current.agents.some((a) => a.id === id)) return;
    const next = { ...runtimeRef.current, [id]: { ...(runtimeRef.current[id] ?? EMPTY_RUNTIME), ...patch } };
    runtimeRef.current = next;
    setRuntime(next);
  }, []);

  /** Mostra ou tira o aviso de "sem resposta", de forma síncrona para quem confere noAnswerRef depois de uma espera. */
  const showNoAnswer = useCallback((next: NoAnswer | null) => {
    noAnswerRef.current = next;
    setNoAnswer(next);
  }, []);

  const dropRuntime = useCallback((ids: string[] | 'all') => {
    const next = ids === 'all' ? {} : Object.fromEntries(Object.entries(runtimeRef.current).filter(([id]) => !ids.includes(id)));
    runtimeRef.current = next;
    setRuntime(next);
  }, []);

  /**
   * O endereço salvo de um agente não respondeu: procura o agente na rede (discovery.ts) e, se ele mudou de IP,
   * atualiza o pareamento. Uma busca por agente de cada vez; depois de uma busca sem sucesso, espera um pouco.
   */
  const relocate = useCallback(
    (c: Computer): Promise<RelocateResult> => {
      const running = searches.current[c.id];
      if (running) return running;
      if (Date.now() - (lastFailedSearch.current[c.id] ?? 0) < SEARCH_COOLDOWN_MS) return Promise.resolve({ kind: 'skipped' });
      const search = (async (): Promise<RelocateResult> => {
        setLocating((l) => ({ ...l, [c.id]: true }));
        try {
          const found = await findAgent(c);
          if (!found) {
            lastFailedSearch.current[c.id] = Date.now();
            return { kind: 'notFound' };
          }
          delete lastFailedSearch.current[c.id];
          const current = persistedRef.current.agents.find((x) => x.id === c.id);
          if (!current) return { kind: 'notFound' };
          const hostname = found.info?.hostname || current.hostname;
          if (found.url === current.agentUrl.trim().replace(/\/+$/, '')) {
            if (hostname !== current.hostname) update((s) => ({ ...s, agents: s.agents.map((x) => (x.id === c.id ? { ...x, hostname } : x)) }));
            return { kind: 'same' };
          }
          const moved: Computer = { ...current, agentUrl: found.url, hostname };
          update((s) => ({ ...s, agents: s.agents.map((x) => (x.id === c.id ? moved : x)) }));
          return { kind: 'moved', computer: moved };
        } finally {
          delete searches.current[c.id];
          setLocating((l) => {
            const next = { ...l };
            delete next[c.id];
            return next;
          });
        }
      })();
      searches.current[c.id] = search;
      return search;
    },
    [update],
  );

  /**
   * Chama o agente pelo endereço mais recente do pareamento. Antes, uma pergunta rápida confere que quem está naquele
   * endereço é mesmo o PC (identity.ts); se for outro ou ninguém responder, procura na rede antes de chamar.
   * Sem isso, um IP morto só seria notado depois do tempo esgotado da chamada real.
   * Quem diz ser o PC e não prova não recebe nada: o token mudou, e só o QR code resolve.
   * `background`: não espera a busca (leitura de estado); falha já e relê tudo quando o agente for achado.
   */
  const callAgent = useCallback(
    async function <T>(c: Computer, fn: (c: Computer) => Promise<T>, background = false): Promise<T> {
      let target = persistedRef.current.agents.find((x) => x.id === c.id) ?? c;
      const who = await identify(target, HEALTH_TIMEOUT_MS);
      if (who?.kind === 'refused' || who?.kind === 'outdated') throw identityError(target, who);
      const same = who?.kind === 'ok';
      keepNonce(target, who);
      if (!same && background) {
        const name = target.name;
        relocate(target).then((r) => {
          if (r.kind === 'moved' || r.kind === 'same') refreshAfterMove.current();
          // Só se o agente ainda está com erro: uma leitura que deu certo durante a busca vale mais.
          else if (r.kind === 'notFound' && runtimeRef.current[c.id]?.error) {
            patchRuntime(c.id, { error: `${name}: não respondeu e não foi achado na rede`, errorStatus: null });
          }
        });
        const searching = !!searches.current[target.id];
        throw new AgentError(`${name}: sem resposta no endereço salvo${searching ? '; procurando na rede…' : ''}`);
      }
      if (!same) {
        const r = await relocate(target);
        if (r.kind === 'moved') target = r.computer;
        else if (r.kind === 'notFound') throw new AgentError(`${target.name}: não respondeu e não foi achado na rede`);
        else if (r.kind === 'skipped') throw new AgentError(`${target.name}: não foi possível conectar`);
        // 'same': respondeu na segunda tentativa, segue no mesmo endereço.
      }
      return fn(target);
    },
    [relocate, patchRuntime],
  );

  /** Pareado sem `agentId` ou `hostname` (QR antigo): aprende pelo /info, para reconhecer o PC e achá-lo por <hostname>.local. */
  const learnFromInfo = useCallback(
    (id: string, h: AgentInfo) => {
      const current = persistedRef.current.agents.find((a) => a.id === id);
      if (!current || (current.agentId && h.id && h.id !== current.agentId)) return;
      const agentId = current.agentId || h.id || undefined;
      const hostname = current.hostname || h.hostname || undefined;
      if (agentId === current.agentId && hostname === current.hostname) return;
      update((s) => ({ ...s, agents: s.agents.map((a) => (a.id === id ? { ...a, agentId, hostname } : a)) }));
    },
    [update],
  );

  /**
   * GET /setup. Se o PC ainda não tem cadastro, manda o do celular (POST /setup/import, vazio se não houver).
   * Um 409 quer dizer que o cadastro chegou antes por outro caminho (outro celular, ou este app reaberto antes da
   * resposta): fica com o do PC. Com o cadastro lido ou importado, o celular esquece o cadastro antigo.
   */
  const readOrImportSetup = useCallback(
    async (c: Computer): Promise<Setup> => {
      const read = await callAgent(c, agent.setup, true);
      let setup = read.setup;
      if (!read.initialized) {
        const legacy = persistedRef.current.legacy;
        const body: LegacyImport = {
          selfLocalId: c.id,
          computers: (legacy?.computers ?? []).map(({ id, name, kind }) => ({ id, name, kind })),
          monitors: legacy?.monitors ?? [],
          modes: legacy?.modes ?? [],
        };
        try {
          setup = (await callAgent(c, (x) => agent.importSetup(x, body), true)).setup;
        } catch (e) {
          if (!(e instanceof AgentError) || e.status !== 409) throw e;
          const again = await callAgent(c, agent.setup, true);
          if (!again.initialized) throw e;
          setup = again.setup;
        }
      }
      if (persistedRef.current.legacy) update((s) => ({ ...s, legacy: null }));
      return setup;
    },
    [callAgent, update],
  );

  /** GET /status de um agente. */
  const readStatus = useCallback(
    async (id: string): Promise<void> => {
      const c = persistedRef.current.agents.find((a) => a.id === id);
      if (!c) return;
      const key = `status:${id}`;
      const ticket = nextTicket(tickets.current, key);
      reads.current[id] = (reads.current[id] ?? 0) + 1;
      try {
        const status = await callAgent(c, agent.status, true);
        if (tickets.current[key] === ticket) patchRuntime(id, { checked: true, outdated: false, error: null, errorStatus: null, status });
      } catch (e) {
        if (tickets.current[key] === ticket) {
          patchRuntime(id, { checked: true, error: (e as Error).message, errorStatus: httpStatus(e), status: null });
        }
      } finally {
        reads.current[id] -= 1;
      }
    },
    [callAgent, patchRuntime],
  );

  /**
   * Carrega um agente, nesta ordem: /info, cadastro e estado. Um segundo pedido para o mesmo
   * pareamento enquanto o primeiro corre espera o mesmo resultado.
   */
  const loadAgent = useCallback(
    (id: string): Promise<void> => {
      const c = persistedRef.current.agents.find((a) => a.id === id);
      if (!c) return Promise.resolve();
      const running = loads.current[id];
      if (running && running.agent.agentUrl === c.agentUrl && running.agent.token === c.token) return running.promise;

      const loadKey = `load:${id}`;
      const loadTicket = nextTicket(tickets.current, loadKey);
      /** O resultado desta carga só vale se nenhuma carga mais nova começou (ex.: pareado de novo no meio). */
      const settle = (patch: Partial<AgentRuntime>) => {
        if (tickets.current[loadKey] === loadTicket) patchRuntime(id, patch);
      };

      const promise = (async () => {
        try {
          const info = await callAgent(c, agent.info, true);
          learnFromInfo(id, info);
          void rememberPcMac(id, info.mac);

          const setupKey = `setup:${id}`;
          const setupTicket = nextTicket(tickets.current, setupKey);
          const setup = await readOrImportSetup(c);
          if (tickets.current[setupKey] === setupTicket) patchRuntime(id, { setup });

          const statusKey = `status:${id}`;
          const statusTicket = nextTicket(tickets.current, statusKey);
          const status = await callAgent(c, agent.status, true);
          if (tickets.current[statusKey] === statusTicket) patchRuntime(id, { status });
          settle({ checked: true, outdated: false, error: null, errorStatus: null });
        } catch (e) {
          settle({ checked: true, outdated: e instanceof AgentError && e.outdated, error: (e as Error).message, errorStatus: httpStatus(e), status: null });
        }
      })();
      const entry = { agent: c, promise };
      loads.current[id] = entry;
      promise.finally(() => {
        if (loads.current[id] === entry) delete loads.current[id];
      });
      return promise;
    },
    [callAgent, learnFromInfo, patchRuntime, readOrImportSetup],
  );

  const refresh = useCallback(async () => {
    refreshCount.current += 1;
    setRefreshing(true);
    try {
      await Promise.all(persistedRef.current.agents.map((a) => loadAgent(a.id)));
    } finally {
      refreshCount.current -= 1;
      if (refreshCount.current === 0) setRefreshing(false);
    }
  }, [loadAgent]);
  refreshAfterMove.current = () => void refresh();

  useEffect(() => {
    if (ready) void refresh();
  }, [ready, refresh]);

  // Voltar para o app (ex.: depois de o PC reiniciar e ganhar outro IP) relê os agentes, o que já dispara a busca.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && persistedRef.current.agents.length) void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Com o app aberto e nenhum modo aplicando, relê o estado de tempos em tempos.
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || applyingRef.current) return;
      for (const a of persistedRef.current.agents) {
        if (loads.current[a.id] || reads.current[a.id]) continue;
        const r = runtimeRef.current[a.id];
        // Agente já carregado: só o /status. Sem cadastro lido, desatualizado ou sem resposta: carrega tudo de novo.
        if (r?.setup && !r.outdated && !r.error) void readStatus(a.id);
        else void loadAgent(a.id);
      }
    }, demo ? DEMO_POLL_MS : STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [ready, loadAgent, readStatus, demo]);

  const loadHistory = useCallback(
    (agentLocalId: string) => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      if (!c) return Promise.reject(new AgentError('Computador não encontrado.'));
      return callAgent(c, agent.history, true);
    },
    [callAgent],
  );

  const callTv = useCallback<Store['callTv']>(
    (agentLocalId, fn) => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      if (!c) return Promise.reject(new AgentError('Computador não encontrado.'));
      return callAgent(c, fn);
    },
    [callAgent],
  );

  /**
   * A aplicação do modo que o PC gravou no histórico para um toque: a mais recente desse modo terminada a partir de
   * HISTORY_MATCH_MS antes do toque. null se não há nenhuma, ou se o histórico não respondeu.
   */
  const findRun = useCallback(
    async (agentLocalId: string, modeId: string, tapAt: number): Promise<ModeRunResult | null> => {
      try {
        const list = await loadHistory(agentLocalId); // da mais nova para a mais antiga
        return list.find((r) => r.modeId === modeId && parseAt(r.at) >= tapAt - HISTORY_MATCH_MS) ?? null;
      } catch {
        return null;
      }
    },
    [loadHistory],
  );

  const applyMode = useCallback(
    async (agentLocalId: string, modeId: string) => {
      if (applyingRef.current) return;
      const c = persistedRef.current.agents.find((a) => a.id === agentLocalId);
      if (!c) return;
      const now = { agentLocalId, modeId };
      applyingRef.current = now;
      setApplying(now);
      setLastResult(null);
      showNoAnswer(null);
      setAudioPrompt(null);
      const tapAt = Date.now();
      const modeName = () => runtimeRef.current[agentLocalId]?.setup?.modes.find((m) => m.id === modeId)?.name ?? modeId;
      const paired = () => persistedRef.current.agents.some((a) => a.id === agentLocalId);
      /** Como a resposta do PC: falha no cartão vermelho e, se o som falhou, a escolha de outra saída. */
      const showResult = (result: ModeRunResult) => {
        setLastResult({ agentLocalId, result });
        const audio = result.steps.find((s) => s.kind === 'audio' && s.status === 'fail');
        if (audio) {
          setAudioPrompt({ agentLocalId, modeId: result.modeId || modeId, error: audio.message ?? 'Não deu para definir a saída de áudio.' });
        }
      };

      let result: ModeRunResult | null;
      /** O PC respondeu com erro HTTP: ele recusou o pedido. */
      let refused = false;
      try {
        result = await callAgent(c, (x) => agent.runMode(x, modeId, 'app'));
      } catch (e) {
        if (e instanceof AgentError && e.status == null) {
          // Sem resposta (tempo esgotado, celular bloqueado ou app em segundo plano no meio do pedido): se o pedido
          // chegou, o PC termina o modo e o grava no histórico. Achado lá, ele é o resultado; senão, aviso neutro.
          result = await findRun(agentLocalId, modeId, tapAt);
        } else {
          // O PC respondeu com erro (400, 401, 404, 409, 500…): a falha é de verdade.
          refused = e instanceof AgentError;
          result = { at: new Date().toISOString(), origin: 'app', modeId, modeName: modeName(), ok: false, locked: false, error: (e as Error).message, steps: [] };
        }
      } finally {
        applyingRef.current = null;
        setApplying(null);
      }

      let pending: NoAnswer | null = null;
      if (paired()) {
        if (result) {
          showResult(result);
          // O modo novo acende e o anterior apaga juntos; a leitura logo abaixo confirma.
          const { setup, status } = runtimeRef.current[agentLocalId] ?? EMPTY_RUNTIME;
          if (setup && status) patchRuntime(agentLocalId, { status: statusAfterMode(status, setup, result, c.agentId) });
        } else {
          pending = { agentLocalId, modeId, modeName: modeName() };
          showNoAnswer(pending);
        }
      }
      if (refused) {
        // O modo pode ter sumido do cadastro do PC, ou o token mudou: relê o agente inteiro (cadastro e estado).
        await loadAgent(agentLocalId);
        return;
      }
      // A leitura DDC de uma tela que acabou de ligar demora: relê agora e de novo daqui a pouco.
      await readStatus(agentLocalId);
      await later(STATUS_REREAD_MS);
      await readStatus(agentLocalId);
      // Ainda o aviso deste toque: o PC pode ter terminado o modo depois da primeira consulta ao histórico.
      if (pending && noAnswerRef.current === pending) {
        const late = await findRun(agentLocalId, modeId, tapAt);
        if (late && noAnswerRef.current === pending && paired()) {
          showNoAnswer(null);
          showResult(late);
        }
      }
    },
    [callAgent, findRun, later, loadAgent, patchRuntime, readStatus, showNoAnswer],
  );

  const editSetup = useCallback<Store['editSetup']>(
    async (agentLocalId, change) => {
      const c = persistedRef.current.agents.find((a) => a.id === agentLocalId);
      if (!c) return { ok: false, message: 'Computador não encontrado.' };
      const base = runtimeRef.current[agentLocalId]?.setup;
      if (!base) return { ok: false, message: `${c.name}: o cadastro do PC ainda não foi lido. Atualize e tente de novo.` };
      const key = `setup:${agentLocalId}`;
      try {
        let ticket = nextTicket(tickets.current, key);
        let saved: SetupResponse;
        try {
          saved = await callAgent(c, (x) => agent.putSetup(x, change(base)));
        } catch (e) {
          if (!(e instanceof AgentError) || e.status !== 409) throw e;
          // O cadastro mudou no PC depois da última leitura: refaz a mudança sobre o atual, uma vez.
          ticket = nextTicket(tickets.current, key);
          const fresh = await callAgent(c, agent.setup);
          if (fresh.initialized && tickets.current[key] === ticket) patchRuntime(agentLocalId, { setup: fresh.setup });
          ticket = nextTicket(tickets.current, key);
          saved = await callAgent(c, (x) => agent.putSetup(x, change(fresh.setup)));
        }
        if (tickets.current[key] === ticket) patchRuntime(agentLocalId, { setup: saved.setup });
        void readStatus(agentLocalId);
        return { ok: true, message: null };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },
    [callAgent, patchRuntime, readStatus],
  );

  const chooseAudio = useCallback<Store['chooseAudio']>(
    async (agentLocalId, device, modeId) => {
      const c = persistedRef.current.agents.find((a) => a.id === agentLocalId);
      if (!c) return { ok: false, message: 'Computador não encontrado.' };
      let chosen: NamedRef;
      try {
        const r = await callAgent(c, (x) => agent.setAudio(x, device));
        if (!r.audio?.ok) return { ok: false, message: r.audio?.error ?? 'Não deu para definir a saída de áudio.' };
        // O PC acha a saída pelo nome quando o id muda (acontece com o HDMI da NVIDIA): guarda a que ele usou.
        chosen = { id: r.audio.deviceId || device.id, name: r.audio.name ?? device.name };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
      if (modeId) {
        const saved = await editSetup(agentLocalId, (s) => putAudioFirst(s, modeId, chosen));
        if (!saved.ok) return { ok: false, message: saved.message ?? 'Não deu para guardar a saída no modo.' };
      } else {
        void readStatus(agentLocalId);
      }
      setLastResult((prev) => {
        if (!prev || prev.agentLocalId !== agentLocalId || (modeId && prev.result.modeId !== modeId)) return prev;
        const steps = prev.result.steps.map((s) =>
          s.kind === 'audio' && s.status === 'fail' ? { ...s, status: 'ok' as const, message: chosen.name, reason: null } : s,
        );
        const ok = !prev.result.locked && prev.result.error === null && steps.every((s) => s.status !== 'fail');
        return { agentLocalId, result: { ...prev.result, ok, steps } };
      });
      setAudioPrompt(null);
      return { ok: true, message: `Som saindo por ${audioShort(chosen.name)}.` };
    },
    [callAgent, editSetup, readStatus],
  );

  const pairComputer = useCallback(
    async (info: PairingInfo): Promise<PairResult> => {
      const probe: Computer = { id: 'probe', name: info.name, kind: info.kind, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId };
      try {
        await agent.audio(probe); // valida endereço e token antes de salvar (rota v1 autenticada e rápida)
      } catch (e) {
        return { ok: false, message: `Não consegui falar com ${info.name}: ${(e as Error).message.replace(/^[^:]+: /, '')}` };
      }

      let newAgentId: string | undefined;
      update((s) => {
        const existing = s.agents.find(
          (c) => (info.agentId && c.agentId === info.agentId) || c.agentUrl.replace(/\/+$/, '') === info.agentUrl,
        );
        if (existing) {
          return {
            ...s,
            agents: s.agents.map((c) =>
              c.id === existing.id
                ? { ...c, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId || c.agentId, kind: info.kind, hostname: info.hostname ?? c.hostname }
                : c,
            ),
          };
        }
        newAgentId = newId();
        const paired: Computer = {
          id: newAgentId,
          name: info.name,
          kind: info.kind,
          agentUrl: info.agentUrl,
          token: info.token,
          agentId: info.agentId || undefined,
          hostname: info.hostname,
        };
        return { ...s, agents: [...s.agents, paired] };
      });

      await refresh();
      return { ok: true, message: newAgentId ? `${info.name} pareado.` : `${info.name} atualizado.`, newAgentId };
    },
    [refresh, update],
  );

  const restartComputer = useCallback<Store['restartComputer']>(
    async (agentLocalId) => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      if (!c) return { ok: false, message: 'Computador não encontrado.' };
      try {
        const r = await callAgent(c, agent.restart);
        return r.ok
          ? { ok: true, message: `${c.name} vai reiniciar em alguns segundos.` }
          : { ok: false, message: `${c.name}: ${r.error ?? 'não foi possível reiniciar'}` };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },
    [callAgent],
  );

  const shutdownComputer = useCallback<Store['shutdownComputer']>(
    async (agentLocalId) => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      if (!c) return { ok: false, message: 'Computador não encontrado.' };
      try {
        const r = await callAgent(c, (x) => agent.shutdown(x, 'app'));
        // O PC responde antes de desligar; ele some da rede em uns 5 s e a leitura periódica o mostra como sem resposta.
        return r.error ? { ok: false, message: `${c.name}: ${r.error}` } : { ok: true, message: 'O PC está desligando.' };
      } catch (e) {
        // Sem resposta a tempo: o pedido pode ter chegado e o PC já estar desligando.
        if (e instanceof AgentError && e.timedOut) return { ok: true, message: 'O pedido foi enviado; o PC pode desligar em instantes.' };
        return { ok: false, message: (e as Error).message };
      }
    },
    [callAgent],
  );

  /** Troca as entradas pedidas, uma por vez, e relê o estado. Nunca lê-e-alterna: cada monitor recebe o código do destino. */
  const sendInputs = useCallback(
    async (agentLocalId: string, monitorIds: string[] | null, computerId: string): Promise<{ ok: boolean; message: string | null }> => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      const setup = runtimeRef.current[agentLocalId]?.setup;
      if (!c || !setup) return { ok: false, message: 'Computador não encontrado.' };
      const targets = setup.monitors.filter((m) => m.inputs[computerId] != null && (monitorIds === null || monitorIds.includes(m.id)));
      if (targets.length === 0) return { ok: false, message: 'Nenhum monitor tem entrada para esse computador.' };
      // Entrada que leva a outro computador: o PC volta a desligar a tela se um modo a tinha desligado.
      const restoreDisplay = computerId !== c.agentId;
      const errors: string[] = [];
      for (const m of targets) {
        try {
          const r = await callAgent(c, (x) => agent.monitorInput(x, m.id, m.inputs[computerId]!, restoreDisplay));
          if (!r.ok) errors.push(`${m.model}: ${r.error ?? 'não trocou'}`);
        } catch (e) {
          errors.push(e instanceof AgentError && e.status === 404 ? `${m.model}: não está conectado ao PC` : (e as Error).message);
        }
      }
      await readStatus(agentLocalId);
      return errors.length === 0 ? { ok: true, message: null } : { ok: false, message: errors.join('\n') };
    },
    [callAgent, readStatus],
  );

  const switchDesk = useCallback<Store['switchDesk']>((id, computerId) => sendInputs(id, null, computerId), [sendInputs]);
  const switchMonitor = useCallback<Store['switchMonitor']>((id, monitorId, computerId) => sendInputs(id, [monitorId], computerId), [sendInputs]);

  const listAudio = useCallback(
    (agentLocalId: string) => {
      const c = persistedRef.current.agents.find((x) => x.id === agentLocalId);
      if (!c) return Promise.reject(new AgentError('Computador não encontrado.'));
      return callAgent(c, agent.audio, true);
    },
    [callAgent],
  );

  const dismissAudioPrompt = useCallback(() => setAudioPrompt(null), []);

  const forgetAgent = useCallback(
    (agentLocalId: string) => {
      update((s) => ({ ...s, agents: s.agents.filter((a) => a.id !== agentLocalId) }));
      dropRuntime([agentLocalId]);
      setLastResult((r) => (r?.agentLocalId === agentLocalId ? null : r));
      if (noAnswerRef.current?.agentLocalId === agentLocalId) showNoAnswer(null);
      setAudioPrompt((p) => (p?.agentLocalId === agentLocalId ? null : p));
    },
    [dropRuntime, showNoAnswer, update],
  );

  const resetAll = useCallback(() => {
    update(() => defaultState());
    dropRuntime('all');
    setLastResult(null);
    showNoAnswer(null);
    setAudioPrompt(null);
  }, [dropRuntime, showNoAnswer, update]);

  const views = useMemo<AgentView[]>(
    () =>
      persisted.agents.map((a) => {
        const r = runtime[a.id] ?? EMPTY_RUNTIME;
        return { agent: a, link: linkOf(r, !!locating[a.id]), error: r.error, errorStatus: r.errorStatus, setup: r.setup, status: r.status };
      }),
    [persisted.agents, runtime, locating],
  );

  const store = useMemo<Store>(
    () => ({
      ready,
      views,
      refreshing,
      refresh,
      applying,
      lastResult,
      noAnswer,
      applyMode,
      editSetup,
      loadHistory,
      callTv,
      audioPrompt,
      dismissAudioPrompt,
      listAudio,
      chooseAudio,
      restartComputer,
      shutdownComputer,
      pairComputer,
      switchDesk,
      switchMonitor,
      forgetAgent,
      resetAll,
    }),
    [
      ready, views, refreshing, refresh, applying, lastResult, noAnswer, applyMode, editSetup, loadHistory, audioPrompt,
      dismissAudioPrompt, listAudio, chooseAudio, restartComputer, shutdownComputer, pairComputer, switchDesk, switchMonitor, forgetAgent, resetAll,
    ],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
