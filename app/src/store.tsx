import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { agent } from './api';
import { defaultState, loadState, newId, saveState } from './storage';
import type { AgentMonitor, Computer, ComputerKind, LiveView, MonitorConfig, PersistedState } from './types';

export interface MonitorSwitchOutcome {
  monitorId: string;
  model: string;
  status: 'ok' | 'fail' | 'skip';
  via?: string;
  verified?: boolean | null;
  message?: string;
}

interface Store {
  ready: boolean;
  state: PersistedState;
  live: LiveView;
  agentErrors: Record<string, string | null>;
  refreshing: boolean;
  switching: string | null;
  lastSwitch: { computerId: string; outcomes: MonitorSwitchOutcome[]; at: number } | null;
  refreshLive: () => Promise<void>;
  switchTo: (computerId: string) => Promise<void>;
  upsertComputer: (c: Computer) => void;
  addComputer: (kind: ComputerKind) => void;
  removeComputer: (id: string) => void;
  setMonitorInput: (monitorId: string, computerId: string, input: number | undefined) => void;
  removeMonitor: (id: string) => void;
  resetAll: () => void;
}

const Ctx = createContext<Store | null>(null);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fora do StoreProvider');
  return s;
}

/** Sugere o código de entrada de um computador para um monitor recém-descoberto. */
function suggestInput(computer: Computer, seen: AgentMonitor | undefined, supported: number[], taken: number[]): number | undefined {
  if (seen?.currentInput != null) return seen.currentInput;
  const pool = supported.length ? supported : [0x0f, 0x11, 0x12];
  const preferred = computer.kind === 'mac' ? [0x11, 0x12, 0x1b] : [0x0f, 0x10];
  return preferred.find((p) => pool.includes(p) && !taken.includes(p));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<PersistedState>({ version: 1, computers: [], monitors: [] });
  const [live, setLive] = useState<LiveView>({});
  const [agentErrors, setAgentErrors] = useState<Record<string, string | null>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [lastSwitch, setLastSwitch] = useState<Store['lastSwitch']>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const liveRef = useRef(live);
  liveRef.current = live;

  useEffect(() => {
    loadState().then((s) => {
      setState(s);
      setReady(true);
    });
  }, []);

  const update = useCallback((fn: (s: PersistedState) => PersistedState) => {
    setState((prev) => {
      const next = fn(prev);
      saveState(next).catch(() => {});
      return next;
    });
  }, []);

  const refreshLive = useCallback(async (expected?: Record<string, number>) => {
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
        const fresh = view[id];
        if (fresh?.some((s) => s.monitor.currentInput != null)) continue;
        const previous = liveRef.current[id];
        if (previous?.length) view[id] = previous.map((s) => ({ ...s, monitor: { ...s.monitor, currentInput: input } }));
      }
      setLive(view);
      setAgentErrors(errors);

      // Incorpora monitores novos ao cadastro, com códigos sugeridos.
      update((s) => {
        const monitors = [...s.monitors];
        for (const [id, sightings] of Object.entries(view)) {
          const first = sightings[0].monitor;
          const supported = Array.from(new Set(sightings.flatMap((x) => x.monitor.supportedInputs)));
          const idx = monitors.findIndex((m) => m.id === id);
          if (idx >= 0) {
            const existing = monitors[idx];
            monitors[idx] = {
              ...existing,
              model: first.model || existing.model,
              supportedInputs: supported.length ? supported : existing.supportedInputs,
            };
            continue;
          }
          const inputs: Record<string, number | undefined> = {};
          // Primeiro quem enxerga o monitor (sabemos a entrada real), depois os demais.
          const ordered = [...s.computers].sort(
            (a, b) => Number(!sightings.some((x) => x.computerId === a.id)) - Number(!sightings.some((x) => x.computerId === b.id)),
          );
          for (const c of ordered) {
            const seen = sightings.find((x) => x.computerId === c.id)?.monitor;
            inputs[c.id] = suggestInput(c, seen, supported, Object.values(inputs).filter((v): v is number => v != null));
          }
          monitors.push({ id, model: first.model || id, supportedInputs: supported, inputs });
        }
        return { ...s, monitors };
      });
    } finally {
      setRefreshing(false);
    }
  }, [update]);

  const switchTo = useCallback(
    async (computerId: string) => {
      const { computers, monitors } = stateRef.current;
      const target = computers.find((c) => c.id === computerId);
      if (!target) return;
      setSwitching(computerId);
      const outcomes: MonitorSwitchOutcome[] = [];
      const expected: Record<string, number> = {};
      try {
        for (const m of monitors) {
          const input = m.inputs[computerId];
          if (input == null) {
            outcomes.push({ monitorId: m.id, model: m.model, status: 'skip', message: `sem código de entrada para ${target.name}` });
            continue;
          }
          const sightings = liveRef.current[m.id] ?? [];
          // Executores: agentes que enxergam o monitor, na ordem do cadastro. Sem leitura recente, tenta todos.
          const executors = computers.filter(
            (c) => c.agentUrl.trim() && (sightings.length === 0 || sightings.some((x) => x.computerId === c.id)),
          );
          if (executors.length === 0) {
            outcomes.push({ monitorId: m.id, model: m.model, status: 'fail', message: 'nenhum agente enxerga este monitor' });
            continue;
          }
          const errors: string[] = [];
          let done = false;
          for (const ex of executors) {
            try {
              const r = await agent.setInput(ex, m.id, input);
              if (r.ok) {
                outcomes.push({ monitorId: m.id, model: m.model, status: 'ok', via: ex.name, verified: r.verified });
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
        setLastSwitch({ computerId, outcomes, at: Date.now() });

        // Mostra já o resultado da troca (o agente aceitou o comando) e confirma lendo de novo depois:
        // logo após mudar de entrada, o monitor pode responder a leitura DDC com falha ou valor antigo.
        for (const o of outcomes) if (o.status === 'ok') expected[o.monitorId] = monitors.find((m) => m.id === o.monitorId)!.inputs[computerId]!;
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
    [refreshLive],
  );

  const store = useMemo<Store>(
    () => ({
      ready,
      state,
      live,
      agentErrors,
      refreshing,
      switching,
      lastSwitch,
      // Embrulhado: usado direto em onPress, que passaria o evento como argumento.
      refreshLive: () => refreshLive(),
      switchTo,
      upsertComputer: (c) => update((s) => ({ ...s, computers: s.computers.map((x) => (x.id === c.id ? c : x)) })),
      addComputer: (kind) =>
        update((s) => ({
          ...s,
          computers: [...s.computers, { id: newId(), name: kind === 'mac' ? 'Mac' : 'PC', kind, agentUrl: '', token: '' }],
        })),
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
          monitors: s.monitors.map((m) =>
            m.id === monitorId ? ({ ...m, inputs: { ...m.inputs, [computerId]: input } } satisfies MonitorConfig) : m,
          ),
        })),
      removeMonitor: (id) => update((s) => ({ ...s, monitors: s.monitors.filter((m) => m.id !== id) })),
      resetAll: () => {
        update(() => defaultState());
        setLive({});
      },
    }),
    [ready, state, live, agentErrors, refreshing, switching, lastSwitch, refreshLive, switchTo, update],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
