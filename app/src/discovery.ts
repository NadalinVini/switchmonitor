import { probeHealth } from './api';
import type { AgentHealth, Computer } from './types';

/**
 * Reencontra o agente de um computador quando o endereço salvo para de responder (o roteador trocou o IP do PC).
 *
 * Ordem (docs/arquitetura.md, "Endereço do agente muda"):
 *   1. o endereço salvo, de novo, rápido: se ele responde com o mesmo id, não houve mudança (foi só lentidão);
 *   2. `<hostname>.local` (mDNS): o Windows 11 e o iOS falam mDNS na rede de casa;
 *   3. varredura da mesma sub-rede /24 do IP antigo, porta do agente, começando pelos vizinhos do IP antigo.
 * Só aceita quem responde em GET /health com o mesmo `id` de agente do pareamento.
 * O token não é enviado durante a busca (GET /health é público); ele só segue depois, para o agente achado.
 */

const QUICK_TIMEOUT = 2500;
const SCAN_TIMEOUT = 1500;
const SCAN_PARALLEL = 32;

export interface Found {
  url: string;
  health: AgentHealth;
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
  const matches = (h: AgentHealth | null): h is AgentHealth => !!h && h.id === computer.agentId;
  const urlFor = (host: string) => `${saved.protocol}://${host}:${saved.port}`;

  // 1 e 2 em paralelo.
  const quick = [urlFor(saved.host)];
  const host = computer.hostname?.trim();
  if (host && `${host}.local`.toLowerCase() !== saved.host.toLowerCase()) quick.push(urlFor(`${host.toLowerCase()}.local`));
  // Segue com o primeiro que responder certo, sem esperar o outro esgotar o tempo.
  const quickHit = await new Promise<Found | null>((resolve) => {
    let pending = quick.length;
    for (const url of quick) {
      probeHealth(url, QUICK_TIMEOUT).then((health) => {
        if (matches(health)) resolve({ url, health });
        else if (--pending === 0) resolve(null);
      });
    }
  });
  if (quickHit) return preferIp(quickHit);

  // 3. Varredura. Para no primeiro que responder com o mesmo id e cancela o resto.
  const candidates = scanCandidates(saved.host);
  if (!candidates.length) return null;
  const stop = new AbortController();
  let found: Found | null = null;
  let next = 0;
  const worker = async () => {
    while (!found && next < candidates.length) {
      const url = urlFor(candidates[next++]);
      const health = await probeHealth(url, SCAN_TIMEOUT, stop.signal);
      if (!found && matches(health)) {
        found = { url, health };
        stop.abort();
      }
    }
  };
  await Promise.all(Array.from({ length: SCAN_PARALLEL }, worker));
  return found;

  /**
   * Achou por `<hostname>.local`: guarda o IP que o agente informa (se ele responder com o mesmo id), para a próxima
   * busca ainda ter uma sub-rede para varrer caso o mDNS falhe.
   */
  async function preferIp(hit: Found): Promise<Found> {
    const ip = hit.health.address;
    if (!ip || !isIPv4(ip) || ip === parseUrl(hit.url)?.host) return hit;
    const url = urlFor(ip);
    const health = await probeHealth(url, QUICK_TIMEOUT);
    return matches(health) ? { url, health } : hit;
  }
}
