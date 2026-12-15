import type { ComputerKind } from './types';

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
 * Aceita os dois formatos do launcher:
 *   switchmonitor://pair?v=1&id=...&name=...&os=windows&url=...&token=...&host=...
 *   exp://192.168.1.27:8081/--/pair?...   (Expo Go)
 * e também http://localhost:8081/pair?... (versão web, para testes).
 */
export function parsePairingLink(link: string | null | undefined): PairingInfo | null {
  if (!link) return null;
  const match = /(?:^|[/:])pair\?(.*)$/.exec(link.trim());
  if (!match) return null;
  const q = parseQuery(match[1].split('#')[0]);
  if (q.v !== '1' || !q.url || !q.token) return null;
  if (!/^https?:\/\//.test(q.url)) return null;
  return {
    agentId: q.id ?? '',
    name: q.name || 'Computador',
    kind: q.os === 'mac' ? 'mac' : 'windows',
    agentUrl: q.url.replace(/\/+$/, ''),
    token: q.token,
    hostname: /^[A-Za-z0-9-]{1,63}$/.test(q.host ?? "") ? q.host : undefined,
  };
}
