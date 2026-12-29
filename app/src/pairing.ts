import type { Computer, ComputerKind } from './types';

/** Dados que o launcher coloca no QR code (formato em docs/arquitetura.md). */
export interface PairingInfo {
  agentId: string;
  name: string;
  kind: ComputerKind;
  agentUrl: string;
  token: string;
  /** Nome do PC na rede (parâmetro `host`); o app tenta `<host>.local` se o IP mudar. */
  hostname?: string;
}

function parseQuery(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    const key = decodeURIComponent((eq < 0 ? part : part.slice(0, eq)).replace(/\+/g, ' '));
    const value = eq < 0 ? '' : decodeURIComponent(part.slice(eq + 1).replace(/\+/g, ' '));
    out[key] = value;
  }
  return out;
}

/**
 * O agente só existe na rede de casa: um link que aponta para fora dela não é do launcher.
 * A expressão exige o endereço inteiro (http, host e porta), sem usuário, caminho ou barra invertida.
 */
export function isLocalAddress(url: string): boolean {
  const host = /^https?:\/\/([a-z0-9.-]+)(?::\d{1,5})?$/i.exec(url)?.[1].toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || /^[a-z0-9-]+\.local$/.test(host)) return true;
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number);
  if (!ip || ip.some((n) => n > 255)) return false;
  const [a, b] = ip;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

/**
 * Aceita os dois formatos do launcher:
 *   switchmonitor://pair?v=1&id=...&name=...&os=windows&url=...&token=...&host=...
 *   exp://192.168.1.20:8081/--/pair?...   (Expo Go)
 * e também http://localhost:8081/pair?... (versão web, para testes).
 */
export function parsePairingLink(link: string | null | undefined): PairingInfo | null {
  if (!link) return null;
  const match = /(?:^|[/:])pair\?(.*)$/.exec(link.trim());
  if (!match) return null;
  const q = parseQuery(match[1].split('#')[0]);
  if (q.v !== '1' || !q.url || !q.token) return null;
  const agentUrl = q.url.replace(/\/+$/, '');
  if (!isLocalAddress(agentUrl)) return null;
  return {
    agentId: q.id ?? '',
    name: (q.name || 'Computador').slice(0, 40),
    kind: q.os === 'mac' ? 'mac' : 'windows',
    agentUrl,
    token: q.token,
    hostname: /^[A-Za-z0-9-]{1,63}$/.test(q.host ?? "") ? q.host : undefined,
  };
}

/**
 * O que um link muda no que já está pareado:
 * - `same`: nada;
 * - `moved`: o mesmo PC, com o mesmo token, em outro endereço;
 * - `replaces`: troca o acesso a um PC já pareado;
 * - `new`: outro PC.
 */
export function compareLink(info: PairingInfo, agents: Computer[]): 'same' | 'moved' | 'replaces' | 'new' {
  const urlOf = (c: Computer) => c.agentUrl.trim().replace(/\/+$/, '');
  const known = agents.find((a) => (!!info.agentId && a.agentId === info.agentId) || urlOf(a) === info.agentUrl);
  if (!known) return 'new';
  const otherPc = !!known.agentId && !!info.agentId && known.agentId !== info.agentId;
  if (otherPc || known.token !== info.token) return 'replaces';
  return urlOf(known) === info.agentUrl ? 'same' : 'moved';
}
