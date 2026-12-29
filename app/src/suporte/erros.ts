import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import { limpar } from './limpar';

const KEY = 'switchmonitor/erros/v1';
const CONSENT_KEY = 'switchmonitor/erros/autorizacao';
const MAX = 20;
const MAX_TEXT = 4000;

/** Um erro já limpo (limpar.ts): é o que fica no celular e o que pode ser enviado. */
export interface Registro {
  at: string;
  tipo: string;
  mensagem: string;
  pilha: string | null;
  etiquetas: Record<string, string>;
}

export interface Contexto {
  segredos: string[];
  /** DSN do serviço de erros; vazio = nada sai do celular. */
  destino: string;
  app?: string;
  etiquetas?: Record<string, string>;
}

/** true = autorizou; false = recusou ou retirou; null = ninguém perguntou ainda. */
export async function lerConsentimento(): Promise<boolean | null> {
  try {
    const v = await AsyncStorage.getItem(CONSENT_KEY);
    return v === null ? null : v === 'sim';
  } catch {
    return false;
  }
}

export const consentir = (sim: boolean): Promise<void> => AsyncStorage.setItem(CONSENT_KEY, sim ? 'sim' : 'nao');

export async function listarErros(): Promise<Registro[]> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Registro[]) : [];
  } catch {
    return [];
  }
}

export const apagarErros = (): Promise<void> => AsyncStorage.removeItem(KEY);

/** Um servidor da rede de casa: nome `.local` ou IP privado. É só para ele que o iPhone deixa o app usar HTTP. */
const NA_REDE_DE_CASA = /^(?:[\w-]+\.local|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?::\d+)?$/i;

/** O endereço de envio de um DSN (https://chave@host/projeto). null = vazio, malformado, ou sem HTTPS fora da rede de casa. */
export function sentryUrl(dsn: string): string | null {
  const m = /^(https?):\/\/([\w-]+)@([\w.-]+(?::\d+)?)\/(\d+)$/.exec(dsn.trim());
  if (!m || (m[1] === 'http' && !NA_REDE_DE_CASA.test(m[3]))) return null;
  return `${m[1]}://${m[3]}/api/${m[4]}/envelope/?sentry_key=${m[2]}&sentry_version=7`;
}

/** Um evento no formato do Sentry, sem nada sobre quem usa: nem id de instalação, nem nome do aparelho. */
function envelope(r: Registro, app: string): string {
  const id = Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  const event = {
    event_id: id,
    timestamp: r.at,
    platform: 'javascript',
    level: 'error',
    release: `switchmonitor@${app}`,
    sdk: { name: 'switchmonitor', version: app, settings: { infer_ip: 'never' } },
    tags: r.etiquetas,
    exception: { values: [{ type: r.tipo, value: r.mensagem }] },
    extra: r.pilha ? { pilha: r.pilha } : undefined,
  };
  return [{ event_id: id, sent_at: new Date().toISOString() }, { type: 'event' }, event].map((x) => JSON.stringify(x)).join('\n');
}

let fila: Promise<void> = Promise.resolve();

/** Guarda o erro no celular, já limpo, e o envia só se a pessoa autorizou e há destino. Nunca falha. */
export function registrar(erro: unknown, { segredos, destino, app = '', etiquetas = {} }: Contexto): Promise<void> {
  const e = erro instanceof Error ? erro : new Error(String(erro));
  // Corta antes de limpar: as regras ficam lentas num texto enorme, e isto roda na mesma linha de execução das telas.
  const clean = (t: string) => limpar(t.slice(0, 2 * MAX_TEXT), segredos).slice(0, MAX_TEXT);
  const registro: Registro = {
    at: new Date().toISOString(),
    tipo: clean(e.name || 'Error'),
    mensagem: clean(e.message),
    pilha: e.stack ? clean(e.stack) : null,
    etiquetas: Object.fromEntries(Object.entries(etiquetas).map(([k, v]) => [k, clean(v)])),
  };
  fila = fila.then(async () => {
    try {
      await AsyncStorage.setItem(KEY, JSON.stringify([registro, ...(await listarErros())].slice(0, MAX)));
      const url = sentryUrl(destino);
      if (!url || (await lerConsentimento()) !== true) return;
      await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-sentry-envelope' }, body: envelope(registro, app) });
    } catch {
      // Sem internet, ou armazenamento cheio: um relatório de erro não pode virar outro erro.
    }
  });
  return fila;
}
