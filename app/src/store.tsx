import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { agent, AgentError, probeHealth } from './api';
import { findAgent } from './discovery';
import type { PairingInfo } from './pairing';
import { defaultState, loadState, newId, saveState } from './storage';
import type { AgentAudioDevice, AgentMonitor, Computer, ComputerKind, DisplayMode, HistoryEntry, LiveView, ModeLive, PersistedState } from './types';

export type MonitorSwitchOutcome = HistoryEntry['outcomes'][number] & { verified?: boolean | null };

type RelocateResult = { kind: 'moved'; computer: Computer } | { kind: 'same' } | { kind: 'notFound' } | { kind: 'skipped' };

export interface PairResult {
  ok: boolean;
  message: string;
}

interface Store {
  ready: boolean;
  state: PersistedState;
  live: LiveView;
  agentErrors: Record<string, string | null>;
  refreshing: boolean;
  /** Computadores cujo agente está sendo procurado na rede (o endereço salvo parou de responder). */
  locating: Record<string, boolean>;
  switching: string | null;
  /** Só as falhas da última troca, para avisar na tela principal. O detalhe completo fica no histórico. */
  lastFailure: { computerName: string; messages: string[] } | null;
  refreshLive: () => Promise<void>;
  switchTo: (computerId: string) => Promise<void>;
  /** Telas e áudio de cada computador Windows com agente (null = sem resposta). */
  modeLive: Record<string, ModeLive | null>;
  applyingMode: string | null;
  /** Resultado do último modo aplicado, para mostrar na tela principal. */
  lastModeResult: { modeId: string; ok: boolean; messages: string[] } | null;
  refreshModes: () => Promise<void>;
  applyMode: (modeId: string) => Promise<void>;
  /**
   * O modo não conseguiu definir a saída de áudio (ex.: a saída salva sumiu do PC): a tela principal abre a
   * escolha de uma saída disponível. null = nada pendente.
   */
  audioPrompt: { modeId: string; computerId: string; error: string } | null;
  dismissAudioPrompt: () => void;
  /** Saídas de áudio que o PC tem agora (falha se o agente não responder). */
  listAudio: (computerId: string) => Promise<AgentAudioDevice[]>;
  /** Define a saída de áudio padrão do PC; com `modeId`, ela também passa a ser a saída daquele modo. */
  chooseAudio: (computerId: string, device: { id: string; name: string }, modeId?: string | null) => Promise<{ ok: boolean; message: string }>;
  saveMode: (mode: DisplayMode) => void;
  removeMode: (id: string) => void;
  /** Reinício limpo do PC (programas abertos são fechados sem salvar). Para quando o vídeo trava. */
  restartComputer: (computerId: string) => Promise<{ ok: boolean; message: string }>;
  pairComputer: (info: PairingInfo) => Promise<PairResult>;
  addDestination: (kind: ComputerKind) => void;
  renameComputer: (id: string, name: string) => void;
  removeComputer: (id: string) => void;
  setMonitorInput: (monitorId: string, computerId: string, input: number | null) => void;
  removeMonitor: (id: string) => void;
  clearHistory: () => void;
  resetAll: () => void;
}

const Ctx = createContext<Store | null>(null);

const HISTORY_LIMIT = 50;
/** Depois de uma busca sem sucesso, espera isto antes de varrer a rede de novo para o mesmo computador. */
const SEARCH_COOLDOWN_MS = 60_000;
/** Conferência rápida do endereço salvo antes de cada chamada (na LAN, o agente responde em milissegundos). */
const HEALTH_TIMEOUT_MS = 2500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}

/** Sugere o código de entrada de um computador para um monitor. */
function suggestInput(computer: Computer, seen: AgentMonitor | undefined, supported: number[], taken: number[]): number | undefined {
  if (seen?.currentInput != null) return seen.currentInput;
  const pool = supported.length ? supported : [0x0f, 0x11, 0x12];
  const preferred = computer.kind === 'mac' ? [0x11, 0x12, 0x1b] : [0x0f, 0x10];
  return preferred.find((p) => pool.includes(p) && !taken.includes(p));
}

/** Um modo está ativo quando exatamente as telas dele estão ligadas e (se definido) o áudio padrão é o dele. */
export function isModeActive(mode: DisplayMode, live: ModeLive | null | undefined): boolean {
  if (!live) return false;
  const active = live.displays.filter((d) => d.active).map((d) => d.id);
  const sameDisplays = active.length === mode.displays.length && mode.displays.every((d) => active.includes(d.id));
  const audioOk = !mode.audio || live.audio.some((a) => a.isDefault && a.id === mode.audio!.id);
  return sameDisplays && audioOk;
}

const otherKind = (k: ComputerKind): ComputerKind => (k === 'mac' ? 'windows' : 'mac');
const kindName = (k: ComputerKind) => (k === 'mac' ? 'Mac' : 'Windows');

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<PersistedState>(defaultState());
  const [live, setLive] = useState<LiveView>({});
  const [agentErrors, setAgentErrors] = useState<Record<string, string | null>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [locating, setLocating] = useState<Record<string, boolean>>({});
  const [switching, setSwitching] = useState<string | null>(null);
  const [lastFailure, setLastFailure] = useState<Store['lastFailure']>(null);
  const [modeLive, setModeLive] = useState<Record<string, ModeLive | null>>({});
  const [applyingMode, setApplyingMode] = useState<string | null>(null);
  const [lastModeResult, setLastModeResult] = useState<Store['lastModeResult']>(null);
  const [audioPrompt, setAudioPrompt] = useState<Store['audioPrompt']>(null);
  const stateRef = useRef(state);
  const liveRef = useRef(live);
  liveRef.current = live;
  const searches = useRef<Record<string, Promise<RelocateResult>>>({});
  const lastFailedSearch = useRef<Record<string, number>>({});
  const refreshAfterMove = useRef<() => void>(() => {});

  useEffect(() => {
    loadState().then((s) => {
      stateRef.current = s;
      setState(s);
      setReady(true);
    });
  }, []);

  /** Aplica uma mudança no cadastro, de forma síncrona para quem lê stateRef logo em seguida, e persiste. */
  const update = useCallback((fn: (s: PersistedState) => PersistedState) => {
    const next = fn(stateRef.current);
    stateRef.current = next;
    setState(next);
    saveState(next).catch(() => {});
  }, []);

  /**
   * O endereço salvo de um agente não respondeu: procura o agente na rede (discovery.ts) e, se ele mudou de IP,
   * atualiza o cadastro. Uma busca por computador de cada vez; depois de uma busca sem sucesso, espera um pouco.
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
          const current = stateRef.current.computers.find((x) => x.id === c.id);
          if (!current) return { kind: 'notFound' };
          const hostname = found.health.hostname || current.hostname;
          if (found.url === current.agentUrl.trim().replace(/\/+$/, '')) {
            if (hostname !== current.hostname) update((s) => ({ ...s, computers: s.computers.map((x) => (x.id === c.id ? { ...x, hostname } : x)) }));
            return { kind: 'same' };
          }
          const moved: Computer = { ...current, agentUrl: found.url, hostname };
          update((s) => ({ ...s, computers: s.computers.map((x) => (x.id === c.id ? moved : x)) }));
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
   * Chama o agente pelo endereço mais recente do cadastro. Antes, um GET /health rápido confere que quem está
   * naquele endereço é o mesmo agente (id); se não for ou não responder, procura na rede antes de chamar.
   * Sem isso, um IP morto só seria notado depois do tempo esgotado da chamada real (até 15 s em /monitors).
   * `background`: não espera a busca (leitura de estado); falha já e relê tudo quando o agente for achado.
   */
  const callAgent = useCallback(
    async function <T>(c: Computer, fn: (c: Computer) => Promise<T>, background = false): Promise<T> {
      let target = stateRef.current.computers.find((x) => x.id === c.id) ?? c;
      const health = await probeHealth(target.agentUrl, HEALTH_TIMEOUT_MS);
      const same = !!health && (!target.agentId || !health.id || health.id === target.agentId);
      if (!same && background) {
        const name = target.name;
        relocate(target).then((r) => {
          if (r.kind === 'moved' || r.kind === 'same') refreshAfterMove.current();
          else if (r.kind === 'notFound') setAgentErrors((e) => ({ ...e, [c.id]: `${name}: não respondeu e não foi achado na rede` }));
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
    [relocate],
  );

  const refreshLive = useCallback(
    async (expected?: Record<string, number>) => {
      const { computers } = stateRef.current;
      const withAgent = computers.filter((c) => c.agentUrl.trim());
      setRefreshing(true);
      try {
        const results = await Promise.all(
          withAgent.map(async (c) => {
            try {
              return { c, monitors: await callAgent(c, agent.monitors, true), error: null as string | null };
            } catch (e) {
              return { c, monitors: [] as AgentMonitor[], error: (e as Error).message };
            }
          }),
        );

        const view: LiveView = {};
        const errors: Record<string, string | null> = {};
        for (const r of results) {
          errors[r.c.id] = r.error;
          for (const m of r.monitors.filter((m) => m.ddc)) {
            (view[m.id] ??= []).push({ computerId: r.c.id, monitor: m });
          }
        }
        // Logo após uma troca o monitor ainda está mudando de entrada e a leitura DDC pode falhar.
        // Para os monitores recém-trocados, uma leitura vazia não apaga o valor que acabamos de gravar.
        for (const [id, input] of Object.entries(expected ?? {})) {
          if (view[id]?.some((s) => s.monitor.currentInput != null)) continue;
          const previous = liveRef.current[id];
          if (previous?.length) view[id] = previous.map((s) => ({ ...s, monitor: { ...s.monitor, currentInput: input } }));
        }
        setLive(view);
        setAgentErrors(errors);

        // Pareados antes de o QR levar o hostname: aprende pelo /health, para a busca por <hostname>.local.
        for (const r of results) {
          if (r.error || r.c.hostname) continue;
          agent
            .health(stateRef.current.computers.find((x) => x.id === r.c.id) ?? r.c)
            .then((h) => {
              if (!h.hostname || (r.c.agentId && h.id && h.id !== r.c.agentId)) return;
              update((s) => ({ ...s, computers: s.computers.map((x) => (x.id === r.c.id ? { ...x, hostname: h.hostname } : x)) }));
            })
            .catch(() => {});
        }

        // Incorpora monitores novos e preenche códigos que faltam (ex.: computador adicionado depois).
        update((s) => {
          const monitors = [...s.monitors];
          for (const [id, sightings] of Object.entries(view)) {
            const first = sightings[0].monitor;
            const supported = Array.from(new Set(sightings.flatMap((x) => x.monitor.supportedInputs)));
            const idx = monitors.findIndex((m) => m.id === id);
            const base =
              idx >= 0
                ? { ...monitors[idx], model: first.model || monitors[idx].model, supportedInputs: supported.length ? supported : monitors[idx].supportedInputs }
                : { id, model: first.model || id, supportedInputs: supported, inputs: {} };
            const inputs = { ...base.inputs };
            // Primeiro quem enxerga o monitor (sabemos a entrada real), depois os demais.
            const ordered = [...s.computers].sort(
              (a, b) => Number(!sightings.some((x) => x.computerId === a.id)) - Number(!sightings.some((x) => x.computerId === b.id)),
            );
            for (const c of ordered) {
              if (c.id in inputs) continue;
              const seen = sightings.find((x) => x.computerId === c.id)?.monitor;
              const taken = Object.values(inputs).filter((v): v is number => v != null);
              inputs[c.id] = suggestInput(c, seen, base.supportedInputs, taken) ?? null;
            }
            const merged = { ...base, inputs };
            if (idx >= 0) monitors[idx] = merged;
            else monitors.push(merged);
          }
          return { ...s, monitors };
        });
      } finally {
        setRefreshing(false);
      }
    },
    [callAgent, update],
  );
  refreshAfterMove.current = () => void refreshLive();

  const switchTo = useCallback(
    async (computerId: string) => {
      const { computers, monitors } = stateRef.current;
      const target = computers.find((c) => c.id === computerId);
      if (!target) return;
      setSwitching(computerId);
      setLastFailure(null);
      const outcomes: MonitorSwitchOutcome[] = [];
      const expected: Record<string, number> = {};
      try {
        for (const m of monitors) {
          const input = m.inputs[computerId];
          if (input == null) {
            outcomes.push({ monitorId: m.id, model: m.model, status: 'skip', message: `sem entrada definida para ${target.name}` });
            continue;
          }
          const sightings = liveRef.current[m.id] ?? [];
          // Executores: agentes que enxergam o monitor, na ordem do cadastro. Sem leitura recente, tenta todos.
          const executors = computers.filter(
            (c) => c.agentUrl.trim() && (sightings.length === 0 || sightings.some((x) => x.computerId === c.id)),
          );
          if (executors.length === 0) {
            outcomes.push({ monitorId: m.id, model: m.model, status: 'fail', message: 'nenhum computador pareado enxerga este monitor' });
            continue;
          }
          const errors: string[] = [];
          let done = false;
          for (const ex of executors) {
            try {
              // Se um modo desligou esse monitor no PC, o agente liga a tela para trocar a entrada. Indo para
              // outro computador, ele desliga de novo depois (senão o PC ganha uma área de trabalho invisível).
              const r = await callAgent(ex, (x) => agent.setInput(x, m.id, input, computerId !== ex.id));
              if (r.ok) {
                outcomes.push({ monitorId: m.id, model: m.model, status: 'ok', via: ex.name, verified: r.verified });
                expected[m.id] = input;
                done = true;
                break;
              }
              errors.push(`${ex.name}: ${r.error ?? 'falhou'}`);
            } catch (e) {
              errors.push((e as Error).message);
            }
          }
          if (!done) outcomes.push({ monitorId: m.id, model: m.model, status: 'fail', message: errors.join(' · ') });
        }

        const entry: HistoryEntry = {
          at: Date.now(),
          computerId,
          computerName: target.name,
          outcomes: outcomes.map(({ verified: _v, ...o }) => o),
        };
        update((s) => ({ ...s, history: [entry, ...(s.history ?? [])].slice(0, HISTORY_LIMIT) }));
        const failures = outcomes.filter((o) => o.status === 'fail');
        if (failures.length) setLastFailure({ computerName: target.name, messages: failures.map((f) => `${f.model}: ${f.message}`) });

        // Mostra já o resultado da troca e confirma lendo de novo depois.
        setLive((prev) => {
          const next = { ...prev };
          for (const [id, input] of Object.entries(expected)) {
            next[id] = (prev[id] ?? []).map((s) => ({ ...s, monitor: { ...s.monitor, currentInput: input } }));
          }
          return next;
        });
      } finally {
        setSwitching(null);
      }
      await sleep(2500);
      await refreshLive(expected);
      await sleep(4000);
      await refreshLive(expected);
    },
    [callAgent, refreshLive, update],
  );

  const pairComputer = useCallback(
    async (info: PairingInfo): Promise<PairResult> => {
      const probe: Computer = { id: 'probe', name: info.name, kind: info.kind, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId };
      try {
        await agent.monitors(probe); // valida endereço e token antes de salvar
      } catch (e) {
        return { ok: false, message: `Não consegui falar com ${info.name}: ${(e as Error).message.replace(/^[^:]+: /, '')}` };
      }
      // QR antigo (sem `host`): pega o nome na rede pelo /health, para reencontrar o PC se o IP mudar.
      const hostname = info.hostname || (await agent.health(probe).catch(() => null))?.hostname || undefined;

      let isNew = false;
      update((s) => {
        const existing = s.computers.find(
          (c) => (info.agentId && c.agentId === info.agentId) || c.agentUrl.replace(/\/+$/, '') === info.agentUrl,
        );
        let computers: Computer[];
        if (existing) {
          computers = s.computers.map((c) =>
            c.id === existing.id
              ? { ...c, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId || c.agentId, kind: info.kind, hostname: hostname ?? c.hostname }
              : c,
          );
        } else {
          isNew = true;
          computers = [
            ...s.computers,
            { id: newId(), name: info.name, kind: info.kind, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId, hostname },
          ];
        }
        // Sem nenhum destino ainda, cria o "outro computador" (o caso comum: PC + Mac), para a troca já funcionar.
        if (!computers.some((c) => !c.agentUrl.trim())) {
          const kind = otherKind(info.kind);
          computers.push({ id: newId(), name: kindName(kind), kind, agentUrl: '', token: '' });
        }
        return { ...s, computers };
      });

      await refreshLive();
      return { ok: true, message: isNew ? `${info.name} pareado.` : `${info.name} atualizado.` };
    },
    [refreshLive, update],
  );

  const refreshModes = useCallback(async () => {
    // Só agentes Windows sabem ligar/desligar telas e trocar o áudio (o do Mac ainda não existe).
    const pcs = stateRef.current.computers.filter((c) => c.agentUrl.trim() && c.kind === 'windows');
    const entries = await Promise.all(
      pcs.map(async (c) => {
        try {
          const [displays, audio] = await Promise.all([callAgent(c, agent.displays, true), callAgent(c, agent.audio, true)]);
          return [c.id, { displays, audio }] as const;
        } catch {
          return [c.id, null] as const;
        }
      }),
    );
    setModeLive(Object.fromEntries(entries));
  }, [callAgent]);

  const applyMode = useCallback(
    async (modeId: string) => {
      const { computers, modes } = stateRef.current;
      const mode = modes?.find((m) => m.id === modeId);
      const computer = computers.find((c) => c.id === mode?.computerId);
      if (!mode || !computer) return;
      setApplyingMode(modeId);
      setLastModeResult(null);
      setAudioPrompt(null);
      const messages: string[] = [];
      let ok = false;
      try {
        const r = await callAgent(computer, (x) => agent.applyMode(x, {
          displays: mode.displays.map((d) => d.id),
          primary: mode.primaryId ?? null,
          audioDeviceId: mode.audio?.id ?? null,
          audioDeviceName: mode.audio?.name ?? null,
        }));
        ok = r.ok;
        if (r.displays && !r.displays.ok) messages.push(`Telas: ${r.displays.error ?? 'falhou'}`);
        if (r.audio && !r.audio.ok) {
          messages.push(`Áudio: ${r.audio.error ?? 'falhou'}`);
          setAudioPrompt({ modeId, computerId: computer.id, error: r.audio.error ?? 'Não deu para definir a saída de áudio.' });
        }
        // O agente achou a saída pelo nome porque o id mudou (acontece com o HDMI da NVIDIA): guarda o id novo.
        if (r.audio?.ok && mode.audio && r.audio.deviceId && r.audio.deviceId !== mode.audio.id) {
          const fixed = { id: r.audio.deviceId, name: r.audio.name ?? mode.audio.name };
          update((s) => ({ ...s, modes: (s.modes ?? []).map((m) => (m.id === modeId ? { ...m, audio: fixed } : m)) }));
        }
      } catch (e) {
        messages.push((e as Error).message);
      } finally {
        setApplyingMode(null);
      }
      setLastModeResult({ modeId, ok, messages });
      // Telas ligadas/desligadas mudam o que o DDC enxerga. Uma tela que acabou de ligar leva alguns
      // segundos para responder DDC (medido no AW2518HF), então relê de novo depois.
      await Promise.all([refreshModes(), refreshLive()]);
      await sleep(4000);
      await refreshLive();
    },
    [callAgent, refreshLive, refreshModes, update],
  );

  const chooseAudio = useCallback<Store['chooseAudio']>(
    async (computerId, device, modeId) => {
      const computer = stateRef.current.computers.find((c) => c.id === computerId);
      if (!computer) return { ok: false, message: 'Computador não encontrado.' };
      try {
        // Sem `displays`: o agente só troca o áudio.
        const r = await callAgent(computer, (x) => agent.applyMode(x, { audioDeviceId: device.id, audioDeviceName: device.name }));
        if (!r.audio?.ok) return { ok: false, message: r.audio?.error ?? 'Não deu para definir a saída de áudio.' };
        const chosen = { id: r.audio.deviceId || device.id, name: r.audio.name ?? device.name };
        if (modeId) update((s) => ({ ...s, modes: (s.modes ?? []).map((m) => (m.id === modeId ? { ...m, audio: chosen } : m)) }));
        setAudioPrompt(null);
        setLastModeResult((prev) => {
          if (!prev || prev.modeId !== modeId) return prev;
          const messages = prev.messages.filter((m) => !m.startsWith('Áudio:'));
          return { ...prev, ok: messages.length === 0, messages };
        });
        refreshModes();
        return { ok: true, message: `Som saindo por ${chosen.name}.` };
      } catch (e) {
        return { ok: false, message: (e as Error).message };
      }
    },
    [callAgent, refreshModes, update],
  );

  // Voltar para o app (ex.: depois de o PC reiniciar e ganhar outro IP) relê os agentes, o que já dispara a busca.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && stateRef.current.computers.some((c) => c.agentUrl.trim())) refreshLive();
    });
    return () => sub.remove();
  }, [refreshLive]);

  const store = useMemo<Store>(
    () => ({
      ready,
      state,
      live,
      agentErrors,
      refreshing,
      locating,
      switching,
      lastFailure,
      // Embrulhado: usado direto em onPress, que passaria o evento como argumento.
      refreshLive: () => refreshLive(),
      switchTo,
      modeLive,
      applyingMode,
      lastModeResult,
      refreshModes,
      applyMode,
      audioPrompt,
      dismissAudioPrompt: () => setAudioPrompt(null),
      listAudio: async (computerId) => {
        const c = stateRef.current.computers.find((x) => x.id === computerId);
        if (!c) throw new AgentError('Computador não encontrado.');
        return callAgent(c, agent.audio, true);
      },
      chooseAudio,
      saveMode: (mode) =>
        update((s) => {
          const modes = s.modes ?? [];
          const idx = modes.findIndex((m) => m.id === mode.id);
          return { ...s, modes: idx >= 0 ? modes.map((m) => (m.id === mode.id ? mode : m)) : [...modes, mode] };
        }),
      removeMode: (id) => update((s) => ({ ...s, modes: (s.modes ?? []).filter((m) => m.id !== id) })),
      restartComputer: async (computerId) => {
        const c = stateRef.current.computers.find((x) => x.id === computerId);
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
      pairComputer,
      addDestination: (kind) =>
        update((s) => {
          const base = kindName(kind);
          const taken = new Set(s.computers.map((c) => c.name));
          let name = base;
          for (let i = 2; taken.has(name); i++) name = `${base} ${i}`;
          return { ...s, computers: [...s.computers, { id: newId(), name, kind, agentUrl: '', token: '' }] };
        }),
      renameComputer: (id, name) =>
        update((s) => ({ ...s, computers: s.computers.map((c) => (c.id === id ? { ...c, name: name.trim() || c.name } : c)) })),
      removeComputer: (id) =>
        update((s) => ({
          ...s,
          computers: s.computers.filter((c) => c.id !== id),
          modes: (s.modes ?? []).filter((m) => m.computerId !== id),
          monitors: s.monitors.map((m) => {
            const inputs = { ...m.inputs };
            delete inputs[id];
            return { ...m, inputs };
          }),
        })),
      setMonitorInput: (monitorId, computerId, input) =>
        update((s) => ({
          ...s,
          monitors: s.monitors.map((m) => (m.id === monitorId ? { ...m, inputs: { ...m.inputs, [computerId]: input } } : m)),
        })),
      removeMonitor: (id) => update((s) => ({ ...s, monitors: s.monitors.filter((m) => m.id !== id) })),
      clearHistory: () => update((s) => ({ ...s, history: [] })),
      resetAll: () => {
        update(() => defaultState());
        setLive({});
        setAgentErrors({});
        setModeLive({});
        setLastModeResult(null);
        setAudioPrompt(null);
      },
    }),
    [
      ready, state, live, agentErrors, refreshing, locating, switching, lastFailure, refreshLive, switchTo, pairComputer, update,
      modeLive, applyingMode, lastModeResult, refreshModes, applyMode, callAgent, audioPrompt, chooseAudio,
    ],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
