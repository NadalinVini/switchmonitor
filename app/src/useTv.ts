import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { agent, AgentError } from './api';
import { useStore } from './store';
import type { TvStatus } from './types';

/** `unsupported`: agente anterior à 0.10.0, que não conhece a TV. */
export type TvState = { kind: 'loading' } | { kind: 'unsupported' } | { kind: 'error'; message: string } | { kind: 'ready'; tv: TvStatus };

/** Nome da TV sem a marca que ela põe na frente: "[LG] webOS TV" -> "webOS TV". */
export const tvName = (tv: Pick<TvStatus, 'name'>): string => tv.name?.replace(/^\[LG\]\s*/i, '') || 'TV LG';

/** A TV conectada a um PC, relida a cada vez que a tela aparece. `agentLocalId` null = sem PC. */
export function useTv(agentLocalId: string | null): { state: TvState; set: (tv: TvStatus) => void; reload: () => Promise<void> } {
  const { callTv } = useStore();
  const [state, setState] = useState<TvState>({ kind: 'loading' });
  // Uma leitura começada antes de uma mudança não pode passar por cima dela.
  const turn = useRef(0);

  const set = useCallback((tv: TvStatus) => {
    turn.current++;
    setState({ kind: 'ready', tv });
  }, []);

  const reload = useCallback(async () => {
    if (!agentLocalId) return;
    const mine = ++turn.current;
    let next: TvState;
    try {
      next = { kind: 'ready', tv: await callTv(agentLocalId, agent.tv) };
    } catch (e) {
      next = e instanceof AgentError && e.status === 404 ? { kind: 'unsupported' } : { kind: 'error', message: (e as Error).message };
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
