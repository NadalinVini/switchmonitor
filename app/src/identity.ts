import { newChallenge, prove } from './auth';
import { isDemo } from './demo/montar';
import { demoPc } from './demo/pc';
import type { AgentHealth, Computer } from './types';

/**
 * Quem está num endereço, em relação ao PC pareado:
 * - `ok`: é o PC, e ele provou que conhece o token;
 * - `refused`: diz ser o PC, mas não provou (o token mudou, ou é outro aparelho se passando por ele);
 * - `outdated`: agente anterior à v0.11.0, que não sabe provar;
 * - `other`: outro computador.
 */
export interface Identity {
  kind: 'ok' | 'refused' | 'outdated' | 'other';
  health: AgentHealth;
}

type Target = Pick<Computer, 'agentUrl' | 'token' | 'agentId'>;

/** O PC aceita um nonce por 60 s; a folga cobre um pedido que demora a sair. */
const NONCE_LIFE_MS = 20_000;
/** Nonces guardados por keepNonce, para o próximo pedido não precisar de outra pergunta. */
const nonces = new Map<string, { nonce: string; at: number }>();
const nonceKey = (t: Target) => `${t.agentUrl.trim().replace(/\/+$/, '')} ${t.token.trim()}`;

/** Guarda o nonce de uma conferência que deu certo para o próximo pedido àquele PC. */
export function keepNonce(target: Target, who: Identity | null): void {
  if (who?.kind === 'ok' && who.health.nonce) nonces.set(nonceKey(target), { nonce: who.health.nonce, at: Date.now() });
}

/** Tira o nonce guardado: cada um vale para um pedido. null = é preciso perguntar de novo. */
export function takeNonce(target: Target): string | null {
  const key = nonceKey(target);
  const saved = nonces.get(key);
  nonces.delete(key);
  return saved && Date.now() - saved.at < NONCE_LIFE_MS ? saved.nonce : null;
}

/**
 * Pergunta a um endereço se ele é o PC pareado (GET /health com um desafio). Não manda o token nem nada que ajude a
 * descobri-lo. `signal` cancela uma busca inteira; devolve null se ninguém respondeu direito.
 */
export async function identify(target: Target, timeoutMs: number, signal?: AbortSignal): Promise<Identity | null> {
  if (isDemo(target)) {
    const health = await demoPc()?.health();
    return health ? { kind: 'ok', health } : null;
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    const challenge = newChallenge();
    const res = await fetch(`${target.agentUrl.trim().replace(/\/+$/, '')}/health?c=${challenge}`, { signal: controller.signal });
    if (!res.ok) return null;
    const health = (await res.json()) as AgentHealth | null;
    if (!health || typeof health.id !== 'string') return null;
    if (target.agentId && health.id !== target.agentId) return { kind: 'other', health };
    if (!health.nonce || !health.proof) return { kind: 'outdated', health };
    if (health.proof !== prove(target.token.trim(), health.id, challenge, health.nonce)) return { kind: 'refused', health };
    return { kind: 'ok', health };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
