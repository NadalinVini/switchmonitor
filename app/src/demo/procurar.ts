import { scanCandidates } from '../discovery';
import { isLocalAddress } from '../pairing';

/**
 * O que dá para achar na rede sem nenhum programa instalado: TVs LG e PCs que já têm o SwitchMonitor. Um computador sem ele não
 * se identifica, e um monitor só conversa pelo cabo de vídeo.
 */
export interface NetworkFound {
  pcs: number;
  tvs: number;
}

const TIMEOUT_MS = 1200;
const PARALLEL = 32;

async function read(url: string, signal?: AbortSignal): Promise<string | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** GET /health do agente: público, e diz só o id, o sistema e a versão. */
function isAgent(body: string | null): boolean {
  if (!body) return false;
  try {
    const h = JSON.parse(body) as { id?: unknown; os?: unknown; api?: unknown };
    return typeof h.id === 'string' && typeof h.os === 'string' && typeof h.api === 'number';
  } catch {
    return false;
  }
}

/** Pergunta aos aparelhos da mesma /24 do celular. Só lê, e nada do que acha é guardado. null = sem rede local. */
export async function scanNetwork(
  ownIp: string,
  { signal, onProgress, pcPort = 7480, tvPort = 3000 }: { signal?: AbortSignal; onProgress?: (done: number) => void; pcPort?: number; tvPort?: number },
): Promise<NetworkFound | null> {
  if (!isLocalAddress(`http://${ownIp}`)) return null;
  const scan = { signal, onProgress, pcPort, tvPort };
  const first = await scanOnce(ownIp, scan);
  // Na primeira vez, o iPhone pergunta sobre a rede local e barra os pedidos até a resposta: sem nada achado, tenta mais uma vez.
  return first.pcs + first.tvs > 0 || signal?.aborted ? first : scanOnce(ownIp, scan);
}

async function scanOnce(
  ownIp: string,
  { signal, onProgress, pcPort, tvPort }: { signal?: AbortSignal; onProgress?: (done: number) => void; pcPort: number; tvPort: number },
): Promise<NetworkFound> {
  const hosts = scanCandidates(ownIp);
  const found: NetworkFound = { pcs: 0, tvs: 0 };
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < hosts.length && !signal?.aborted) {
      const host = hosts[next++];
      const [pc, tv] = await Promise.all([read(`http://${host}:${pcPort}/health`, signal), read(`http://${host}:${tvPort}/`, signal)]);
      if (isAgent(pc)) found.pcs++;
      // O serviço de controle do webOS responde só isto a um pedido comum.
      if (tv?.trim() === 'Hello world') found.tvs++;
      onProgress?.(++done / hosts.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return found;
}
