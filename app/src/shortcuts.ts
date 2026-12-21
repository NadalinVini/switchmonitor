import type { AgentHealth, Computer, Setup } from './types';

export interface ShortcutInfo {
  /** Nome do PC na rede, no formato `<hostname>.local`. */
  host: string;
  ip: string;
  port: number;
  mac: string | null;
  modes: { id: string; name: string; url: string }[];
  shutdownUrl: string;
}

/** Separa o IP e a porta de um endereço salvo, como `http://192.168.1.10:7480`. */
function splitUrl(agentUrl: string): { ip: string; port: number } {
  const m = /^https?:\/\/([^/:]+)(?::(\d+))?/i.exec(agentUrl.trim());
  return { ip: m?.[1] ?? '', port: m?.[2] ? Number(m[2]) : 7480 };
}

/**
 * O que os Atalhos do iPhone e a caixa da sala precisam do PC: endereço, MAC e as URLs prontas.
 * As URLs usam o nome `<hostname>.local`, que continua valendo se o IP mudar. O token não entra aqui.
 */
export function shortcutInfo(agent: Computer, setup: Setup | null, health: AgentHealth | null): ShortcutInfo {
  const saved = splitUrl(agent.agentUrl);
  const ip = health?.address || saved.ip;
  const name = health?.hostname || agent.hostname || '';
  const host = name ? `${name}.local` : ip;
  const base = `http://${host}:${saved.port}`;
  return {
    host,
    ip,
    port: saved.port,
    mac: health?.mac ?? null,
    modes: (setup?.modes ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      url: `${base}/modes/${encodeURIComponent(m.id)}/apply?origin=iphone`,
    })),
    shutdownUrl: `${base}/power/shutdown?origin=iphone`,
  };
}
