import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { agent } from './api';
import type { PairingInfo } from './pairing';
import { defaultState, loadState, newId, saveState } from './storage';
import type { AgentMonitor, Computer, ComputerKind, HistoryEntry, LiveView, PersistedState } from './types';

export type MonitorSwitchOutcome = HistoryEntry['outcomes'][number] & { verified?: boolean | null };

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
  switching: string | null;
  /** Só as falhas da última troca, para avisar na tela principal. O detalhe completo fica no histórico. */
  lastFailure: { computerName: string; messages: string[] } | null;
  refreshLive: () => Promise<void>;
  switchTo: (computerId: string) => Promise<void>;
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

const otherKind = (k: ComputerKind): ComputerKind => (k === 'mac' ? 'windows' : 'mac');
const kindName = (k: ComputerKind) => (k === 'mac' ? 'Mac' : 'Windows');

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<PersistedState>(defaultState());
  const [live, setLive] = useState<LiveView>({});
  const [agentErrors, setAgentErrors] = useState<Record<string, string | null>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [lastFailure, setLastFailure] = useState<Store['lastFailure']>(null);
  const stateRef = useRef(state);
  const liveRef = useRef(live);
  liveRef.current = live;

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

  const refreshLive = useCallback(
    async (expected?: Record<string, number>) => {
      const { computers } = stateRef.current;
      const withAgent = computers.filter((c) => c.agentUrl.trim());
      setRefreshing(true);
      try {
        const results = await Promise.all(
          withAgent.map(async (c) => {
            try {
              return { c, monitors: await agent.monitors(c), error: null as string | null };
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
    [update],
  );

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
              const r = await agent.setInput(ex, m.id, input);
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
    [refreshLive, update],
  );

  const pairComputer = useCallback(
    async (info: PairingInfo): Promise<PairResult> => {
      const probe: Computer = { id: 'probe', name: info.name, kind: info.kind, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId };
      try {
        await agent.monitors(probe); // valida endereço e token antes de salvar
      } catch (e) {
        return { ok: false, message: `Não consegui falar com ${info.name}: ${(e as Error).message.replace(/^[^:]+: /, '')}` };
      }

      let isNew = false;
      update((s) => {
        const existing = s.computers.find(
          (c) => (info.agentId && c.agentId === info.agentId) || c.agentUrl.replace(/\/+$/, '') === info.agentUrl,
        );
        let computers: Computer[];
        if (existing) {
          computers = s.computers.map((c) =>
            c.id === existing.id ? { ...c, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId || c.agentId, kind: info.kind } : c,
          );
        } else {
          isNew = true;
          computers = [...s.computers, { id: newId(), name: info.name, kind: info.kind, agentUrl: info.agentUrl, token: info.token, agentId: info.agentId }];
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

  const store = useMemo<Store>(
    () => ({
      ready,
      state,
      live,
      agentErrors,
      refreshing,
      switching,
      lastFailure,
      // Embrulhado: usado direto em onPress, que passaria o evento como argumento.
      refreshLive: () => refreshLive(),
      switchTo,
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
      },
    }),
    [ready, state, live, agentErrors, refreshing, switching, lastFailure, refreshLive, switchTo, pairComputer, update],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
