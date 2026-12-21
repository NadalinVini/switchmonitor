import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Ponte no Mac (agent/mac-bridge): o Expo Go não manda UDP, então o app pede ao Mac mini, sempre ligado,
 * que mande o Wake-on-LAN. Endereço e token ficam só neste celular, no AsyncStorage (o app não usa
 * expo-secure-store). O último MAC do PC visto no /health também fica guardado: com o PC desligado não há /health.
 */
const KEY = 'switchmonitor/macBridge';
const MAC_KEY = 'switchmonitor/pcMac/';

export interface MacBridge {
  /** Como o usuário digitou, por exemplo `mac-mini.local:7482`. */
  address: string;
  token: string;
}

export interface BridgeHealth {
  name: string;
  version: string;
  hostname: string;
  pcMac?: string | null;
}

export async function loadBridge(): Promise<MacBridge> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<MacBridge>) : {};
    return { address: (v.address ?? '').trim(), token: (v.token ?? '').trim() };
  } catch {
    return { address: '', token: '' };
  }
}

export async function saveBridge(b: MacBridge): Promise<void> {
  const clean = { address: b.address.trim(), token: b.token.trim() };
  if (!clean.address && !clean.token) await AsyncStorage.removeItem(KEY);
  else await AsyncStorage.setItem(KEY, JSON.stringify(clean));
}

export function bridgeConfigured(b: MacBridge): boolean {
  return !!b.address && !!b.token;
}

/** `mac-mini.local:7482` vira `http://mac-mini.local:7482`; sem porta, usa a 7482. */
export function bridgeUrl(address: string): string {
  let a = address.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(a)) a = 'http://' + a;
  if (!/^https?:\/\/(\[[^\]]+\]|[^/:]+):\d+/i.test(a)) a = a.replace(/^(https?:\/\/(\[[^\]]+\]|[^/:]+))/i, '$1:7482');
  return a;
}

async function timed(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** GET /health da ponte (sem token). */
export async function bridgeHealth(address: string): Promise<{ ok: true; health: BridgeHealth } | { ok: false; error: string }> {
  try {
    const res = await timed(bridgeUrl(address) + '/health', {}, 4000);
    if (!res.ok) return { ok: false, error: `A ponte respondeu com erro (${res.status}).` };
    const body = (await res.json()) as BridgeHealth;
    if (body?.name !== 'ponte-mac') return { ok: false, error: 'Quem respondeu nesse endereço não é a ponte no Mac.' };
    return { ok: true, health: body };
  } catch {
    return { ok: false, error: 'A ponte no Mac não respondeu.' };
  }
}

/** POST /wol na ponte. Sem MAC, a ponte usa o último que guardou. */
export async function bridgeWake(b: MacBridge, mac: string | null): Promise<{ ok: boolean; error: string | null }> {
  let res: Response;
  try {
    res = await timed(
      bridgeUrl(b.address) + '/wol',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Switch-Token': b.token }, body: JSON.stringify(mac ? { mac } : {}) },
      6000,
    );
  } catch {
    return { ok: false, error: 'A ponte no Mac não respondeu.' };
  }
  if (res.status === 401) return { ok: false, error: 'A ponte no Mac recusou o token. Confira em Configurações > Atalhos.' };
  let body: { ok?: boolean; error?: string | null } = {};
  try {
    body = await res.json();
  } catch {
    // sem corpo
  }
  if (res.status === 400) return { ok: false, error: body.error === 'MAC inválido.' ? 'O MAC do PC é inválido.' : 'A ponte não sabe o MAC do PC. Abra o app com o PC ligado uma vez.' };
  if (!res.ok || !body.ok) return { ok: false, error: body.error || `A ponte no Mac falhou (${res.status}).` };
  return { ok: true, error: null };
}

/** Guarda o MAC do PC visto no /health, para ligá-lo quando estiver desligado. */
export async function rememberPcMac(computerId: string, mac: string | null | undefined): Promise<void> {
  if (!mac) return;
  try {
    await AsyncStorage.setItem(MAC_KEY + computerId, mac);
  } catch {
    // não é essencial
  }
}

export async function loadPcMac(computerId: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(MAC_KEY + computerId);
  } catch {
    return null;
  }
}
