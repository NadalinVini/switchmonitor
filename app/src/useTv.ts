import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { agent, AgentError } from './api';
import { useStore } from './store';
import type { TvStatus } from './types';

/**
 * As TVs conectadas a um PC. `several`: o agente aceita mais de uma (0.12.0 em diante); antes disso, a lista tem no máximo uma.
 * `unsupported`: agente anterior à 0.10.0, que não conhece a TV.
 */
export type TvState = { kind: 'loading' } | { kind: 'unsupported' } | { kind: 'error'; message: string } | { kind: 'ready'; tvs: TvStatus[]; several: boolean };

/** Nome da TV sem a marca que ela põe na frente: "[LG] webOS TV" -> "webOS TV". */
export const tvName = (tv: Pick<TvStatus, 'name'>): string => tv.name?.replace(/^\[LG\]\s*/i, '') || 'TV LG';

/** Relida a cada vez que a tela aparece. `agentLocalId` null = sem PC. */
export function useTv(agentLocalId: string | null): { state: TvState; set: (tv: TvStatus) => void; reload: () => Promise<void> } {
  const { callTv } = useStore();
  const [state, setState] = useState<TvState>({ kind: 'loading' });
  // Uma leitura começada antes de uma mudança não pode passar por cima dela.
  const turn = useRef(0);

  /** Troca o que se sabe de uma TV (a de mesmo id; sem id, a única). */
  const set = useCallback((tv: TvStatus) => {
    turn.current++;
    setState((s) => {
      if (s.kind !== 'ready' || !tv.paired) return s;
      const known = s.tvs.some((x) => x.id === tv.id);
      return { ...s, tvs: known ? s.tvs.map((x) => (x.id === tv.id ? tv : x)) : [...s.tvs, tv] };
    });
  }, []);

  const reload = useCallback(async () => {
    if (!agentLocalId) return;
    const mine = ++turn.current;
    const missing = (e: unknown) => e instanceof AgentError && e.status === 404;
    let next: TvState;
    try {
      next = { kind: 'ready', tvs: await callTv(agentLocalId, agent.tvs), several: true };
    } catch (e) {
      if (!missing(e)) next = { kind: 'error', message: (e as Error).message };
      else {
        try {
          const tv = await callTv(agentLocalId, agent.tv);
          next = { kind: 'ready', tvs: tv.paired ? [tv] : [], several: false };
        } catch (old) {
          next = missing(old) ? { kind: 'unsupported' } : { kind: 'error', message: (old as Error).message };
        }
      }
    }
    if (mine === turn.current) setState(next);
  }, [agentLocalId, callTv]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        turn.current++;
      };
    }, [reload]),
  );

  return { state, set, reload };
}
