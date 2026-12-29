import { agent } from './api';
import { identify } from './identity';
import type { AgentInfo, Computer } from './types';

/**
 * Reencontra o agente de um computador quando o endereço salvo para de responder (o roteador trocou o IP do PC).
 *
 * Ordem (docs/arquitetura.md, "Endereço do agente muda"):
 *   1. o endereço salvo, de novo, rápido: se ele responde com o mesmo id, não houve mudança (foi só lentidão);
 *   2. `<hostname>.local` (mDNS): o Windows 11 e o iOS falam mDNS na rede de casa;
 *   3. varredura da mesma sub-rede /24 do IP antigo, porta do agente, começando pelos vizinhos do IP antigo.
 * Só aceita quem prova que conhece o token do pareamento (identity.ts): copiar o `id`, que é público, não basta.
 */

const QUICK_TIMEOUT = 2500;
const SCAN_TIMEOUT = 1500;
const SCAN_PARALLEL = 32;

export interface Found {
  url: string;
  /** null se o PC não respondeu ao pedido seguinte. */
  info: AgentInfo | null;
}

function parseUrl(url: string): { protocol: string; host: string; port: string } | null {
  const m = /^(https?):\/\/([^/:]+)(?::(\d+))?/i.exec(url.trim());
  return m ? { protocol: m[1].toLowerCase(), host: m[2], port: m[3] ?? (m[1].toLowerCase() === 'https' ? '443' : '80') } : null;
}

const isIPv4 = (h: string) => /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(h);

/** Endereços candidatos da varredura: a /24 do IP antigo, do mais perto ao mais longe dele. */
export function scanCandidates(oldHost: string): string[] {
  if (!isIPv4(oldHost)) return [];
  const parts = oldHost.split('.').map(Number);
  const prefix = parts.slice(0, 3).join('.');
  const last = parts[3];
  const hosts: number[] = [];
  for (let i = 1; i <= 254; i++) if (i !== last) hosts.push(i);
  hosts.sort((a, b) => Math.abs(a - last) - Math.abs(b - last) || a - b);
  return hosts.map((i) => `${prefix}.${i}`);
}

/**
 * Procura o agente. Devolve o endereço em que ele está (pode ser o mesmo de antes) ou null se não achou.
 * Sem `agentId` não há como reconhecer o agente certo: não procura.
 */
export async function findAgent(computer: Computer): Promise<Found | null> {
  const saved = parseUrl(computer.agentUrl);
  if (!saved || !computer.agentId) return null;
  const isThePc = async (url: string, timeoutMs: number, signal?: AbortSignal) =>
    (await identify({ ...computer, agentUrl: url }, timeoutMs, signal))?.kind === 'ok';
  const urlFor = (host: string) => `${saved.protocol}://${host}:${saved.port}`;

  // 1 e 2 em paralelo.
  const quick = [urlFor(saved.host)];
  const host = computer.hostname?.trim();
  if (host && `${host}.local`.toLowerCase() !== saved.host.toLowerCase()) quick.push(urlFor(`${host.toLowerCase()}.local`));
  // Segue com o primeiro que responder certo, sem esperar o outro esgotar o tempo.
  const quickHit = await new Promise<string | null>((resolve) => {
    let pending = quick.length;
    for (const url of quick) {
      isThePc(url, QUICK_TIMEOUT).then((ok) => {
        if (ok) resolve(url);
        else if (--pending === 0) resolve(null);
      });
    }
  });
  if (quickHit) return preferIp(quickHit);

  // 3. Varredura. Para no primeiro que responder com o mesmo id e cancela o resto.
  const candidates = scanCandidates(saved.host);
  if (!candidates.length) return null;
  const stop = new AbortController();
  let found: string | null = null;
  let next = 0;
  const worker = async () => {
    while (!found && next < candidates.length) {
      const url = urlFor(candidates[next++]);
      const ok = await isThePc(url, SCAN_TIMEOUT, stop.signal);
      if (!found && ok) {
        found = url;
        stop.abort();
      }
    }
  };
  await Promise.all(Array.from({ length: SCAN_PARALLEL }, worker));
  return found ? { url: found, info: await readInfo(found) } : null;

  function readInfo(url: string): Promise<AgentInfo | null> {
    return agent.info({ ...computer, agentUrl: url }).catch(() => null);
  }

  /**
   * Achou por `<hostname>.local`: guarda o IP que o agente informa (se for ele que responde lá), para a próxima
   * busca ainda ter uma sub-rede para varrer caso o mDNS falhe.
   */
  async function preferIp(url: string): Promise<Found> {
    const info = await readInfo(url);
    const ip = info?.address;
    if (!ip || !isIPv4(ip) || ip === parseUrl(url)?.host) return { url, info };
    const byIp = urlFor(ip);
    return { url: (await isThePc(byIp, QUICK_TIMEOUT)) ? byIp : url, info };
  }
}
